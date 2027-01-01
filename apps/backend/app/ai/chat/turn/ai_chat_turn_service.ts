import crypto from 'node:crypto'

import type { HttpContext } from '@adonisjs/core/http'
import logger from '@adonisjs/core/services/logger'
import db from '@adonisjs/lucid/services/db'
import type { AiChatRunUsage } from '@api-starter-kit/ai-chat-contract'
import { hasAiChatAttachmentImage } from '@api-starter-kit/ai-chat-contract/attachment-image'

import { createFinalResponseState, snapshotAgentSessionState } from '#ai/agent'
import { type AiAgentPageContext, createAiAgentStream } from '#ai/chat/ai_agent_service'
import type { AiChatResolvedRegeneration } from '#ai/chat/ai_chat_regeneration'
import {
  type AiAgentTurnEvent,
  startAiChatSseKeepalive,
  streamAiAgentTurnEvents,
  writeAiChatSse,
} from '#ai/chat/ai_chat_sse_adapter'
import { resetAiConversationState } from '#ai/chat/ai_conversation_state'
import { buildAiChatTurnContext } from '#ai/chat/turn/ai_chat_turn_context'
import type { AiChatTurnEvent, AiChatTurnEventMap } from '#ai/chat/turn/ai_chat_turn_events'
import {
  failUnattachedConfirmationsWithRetry,
  getSafeAiErrorMessage,
  shouldPreserveInterruptedRun,
} from '#ai/chat/turn/ai_chat_turn_recovery'
import { attachAgentRunConfirmations } from '#ai/core/ai_agent_confirmation'
import { isAiAgentReadTool, isAiAgentTerminalToolResult } from '#ai/core/ai_agent_tool_errors'
import { releaseAiAgentRun } from '#ai/runtime/ai_agent_run_registry'
import type AiChatConversation from '#models/ai_chat_conversation'
import AiChatMessage, {
  type AiChatCitation,
  type AiChatRuntimeDetail,
} from '#models/ai_chat_message'
import { attachAiChatMessageImage } from '#services/ai_chat_image_service'
import { recordAiUsageEvent } from '#services/ai_usage_service'
import {
  serializeAiChatConversation,
  serializeAiChatMessage,
} from '#transformers/ai_chat_transformer'

export function getTerminalToolAssistantContent(output: unknown, toolName: string) {
  if (!output || typeof output !== 'object' || !('kind' in output)) return null
  if (!isAiAgentTerminalToolResult(toolName, output)) return null
  const payload = output as { kind?: unknown; message?: unknown }
  if (payload.kind === 'action_error' || payload.kind === 'query_error') {
    const label = isAiAgentReadTool(toolName) ? '读取未完成' : '操作未完成'
    return typeof payload.message === 'string' ? `${label}：${payload.message}` : `${label}。`
  }
  return null
}

export function ensureTerminalAssistantContent(content: string, pendingConfirmation: boolean) {
  if (content.trim() || pendingConfirmation) return content
  return '本次回复未能完成，请稍后重试。'
}

export async function runAiChatAssistantTurn(input: {
  conversation: AiChatConversation
  userId: number
  userMessage: AiChatMessage
  assistantMessage?: AiChatMessage
  regeneration: AiChatResolvedRegeneration<AiChatMessage> | null
  capabilityMode?: import('#ai/core/ai_agent_tool_context').AiAgentCapabilityMode
  enabledToolNames?: string[]
  hasPriorToolExecution?: boolean
  emitUserMessage?: boolean
  context?: AiAgentPageContext
  timeZone?: string
  signal: AbortSignal
  response?: HttpContext['response']
  ctx?: HttpContext
  onEvent?: (event: AiChatTurnEvent) => void | Promise<void>
}) {
  const { conversation, userId, userMessage, regeneration, response } = input
  const runtimePhaseId = crypto.randomBytes(6).toString('hex')
  const emit = async <Event extends keyof AiChatTurnEventMap>(
    event: Event,
    data: AiChatTurnEventMap[Event]
  ) => {
    if (response) writeAiChatSse(response, event, data)
    return input.onEvent?.({ event, data } as AiChatTurnEvent)
  }
  let assistantContent = input.assistantMessage?.content ?? ''
  let mcpImageReserved = Boolean(input.assistantMessage?.imageMimeType)
  let agentRunId: string | null = null
  let persistedAssistantMessage = input.assistantMessage ?? null
  let lastPersistedContentLength = assistantContent.length
  const knowledgeCitations = new Map<string, AiChatCitation>()
  for (const citation of input.assistantMessage?.citations ?? []) {
    knowledgeCitations.set(`${citation.documentId}:${citation.chunkId}`, citation)
  }
  const runtimeDetails: AiChatRuntimeDetail[] = [...(input.assistantMessage?.runtimeDetails ?? [])]
  const runtimeTurn =
    runtimeDetails.filter((item) => item.kind === 'phase' && item.name === 'preparing_agent')
      .length + 1
  let toolActivity = false
  const isChannelTurn =
    input.capabilityMode === 'channel' || input.capabilityMode === 'knowledge-only'
  const captureModelText = input.enabledToolNames?.length !== 0
  let pendingConfirmation = false
  let queuedUserMessage = false
  let firstTokenMs: number | undefined
  const onFirstToken = () => {
    if (activeModelResponse) firstTokenMs = Date.now() - activeModelResponse.startedAt
  }
  let modelResponseIndex = 0
  let activeModelResponse: { callId: string; startedAt: number } | undefined
  const pendingModelText = new Map<string, string>()
  const pendingModelTextTimings = new Map<string, { startedAt: number; lastAt: number }>()
  const attachedConfirmations: Array<
    Awaited<ReturnType<typeof attachAgentRunConfirmations>>[number] & { messageId: number }
  > = []
  let aiFailureStage = 'initialization'

  const streamStartedAt = Date.now()
  const usage = {
    inputTokens: 0,
    outputTokens: 0,
    cacheReadTokens: 0,
    cacheWriteTokens: 0,
    totalTokens: 0,
    modelCalls: 0,
    compactionCalls: 0,
  }
  let runSummary: Extract<AiChatRuntimeDetail, { kind: 'run' }> | undefined

  const recordRunSummary = (
    state: 'done' | 'error'
  ): Extract<AiChatRuntimeDetail, { kind: 'run' }> => {
    if (runSummary) {
      runSummary.state = state
      return runSummary
    }
    const runUsage: AiChatRunUsage = { ...usage }
    let durationMs = Date.now() - streamStartedAt
    for (const detail of runtimeDetails) {
      if (detail.kind !== 'run') continue
      durationMs += detail.durationMs
      for (const [key, value] of Object.entries(detail.usage)) {
        if (typeof value !== 'number') continue
        const previous = runUsage[key]
        runUsage[key] = (previous ?? 0) + value
      }
    }
    const summary = { kind: 'run' as const, state, durationMs, usage: runUsage }
    runSummary = summary
    runtimeDetails.splice(
      0,
      runtimeDetails.length,
      ...runtimeDetails.filter((detail) => detail.kind !== 'run'),
      summary
    )
    return summary
  }

  const logAgentPhase = (
    phase: 'preparing_agent' | 'model_response',
    state: 'running' | 'done' | 'error',
    durationMs?: number,
    outcome?: 'tool_call' | 'final_response'
  ) => {
    logger.info(
      {
        conversationId: conversation.id,
        ...(agentRunId ? { agentRunId } : {}),
        phase,
        ...(phase === 'model_response' ? { modelCall: modelResponseIndex, firstTokenMs } : {}),
        state,
        ...(durationMs !== undefined ? { durationMs } : {}),
        ...(outcome ? { outcome } : {}),
      },
      'AI agent phase'
    )
  }

  const upsertRuntimeDetail = (
    detail: AiChatRuntimeDetail,
    match: (item: AiChatRuntimeDetail) => boolean
  ) => {
    const existingIndex = runtimeDetails.findIndex(match)
    if (existingIndex >= 0) runtimeDetails[existingIndex] = detail
    else runtimeDetails.push(detail)
  }

  const emitRuntimePhase = async (phase: {
    name: 'preparing_agent' | 'model_response'
    state: 'running' | 'done' | 'error'
    callId: string
    startedAt: number
    durationMs?: number
    outcome?: 'tool_call' | 'final_response'
  }) => {
    logAgentPhase(phase.name, phase.state, phase.durationMs, phase.outcome)
  }

  let retryPending = false
  const startModelResponse = async () => {
    if (retryPending) {
      await emit('agent_status', {
        name: 'model_retry',
        callId: runtimePhaseId,
        state: 'done',
        displayName: '模型重试',
      })
      retryPending = false
    }
    firstTokenMs = undefined
    modelResponseIndex += 1
    usage.modelCalls += 1
    activeModelResponse = {
      callId: `${runtimePhaseId}:r${modelResponseIndex}`,
      startedAt: Date.now(),
    }
    await emitRuntimePhase({ name: 'model_response', ...activeModelResponse, state: 'running' })
  }

  const finishModelResponse = async (
    state: 'done' | 'error',
    outcome?: 'tool_call' | 'final_response'
  ) => {
    if (!activeModelResponse) return
    const finishedAt = Date.now()
    const phase = {
      name: 'model_response',
      ...activeModelResponse,
      state,
      durationMs: finishedAt - activeModelResponse.startedAt,
      ...(outcome ? { outcome } : {}),
    } as const
    await emitRuntimePhase(phase)
    activeModelResponse = undefined
  }

  const touchModelTextTiming = (callId: string) => {
    const now = Date.now()
    const timing = pendingModelTextTimings.get(callId)
    if (timing) timing.lastAt = now
    else pendingModelTextTimings.set(callId, { startedAt: now, lastAt: now })
  }

  const updateModelTextDetail = async (
    callId: string,
    text: string,
    streaming: boolean,
    append = false
  ) => {
    if (!append && !text.trim()) return
    const existingIndex = runtimeDetails.findIndex(
      (item) => item.kind === 'model_text' && item.callId === callId
    )
    const previousDetail =
      existingIndex >= 0 && runtimeDetails[existingIndex]?.kind === 'model_text'
        ? runtimeDetails[existingIndex]
        : undefined
    const previousText = previousDetail?.text ?? ''
    const timing = pendingModelTextTimings.get(callId)
    const startedAt = timing?.startedAt ?? previousDetail?.startedAt
    const durationMs =
      !streaming && timing
        ? Math.max(0, timing.lastAt - timing.startedAt)
        : previousDetail?.durationMs
    const detail: AiChatRuntimeDetail = {
      kind: 'model_text',
      callId,
      text: append ? previousText + text : text,
      ...(startedAt !== undefined ? { startedAt } : {}),
      ...(durationMs !== undefined ? { durationMs } : {}),
    }
    if (existingIndex >= 0) runtimeDetails[existingIndex] = detail
    else runtimeDetails.push(detail)
    await emit('agent_model_text', {
      callId,
      text,
      streaming,
      append,
      ...(startedAt !== undefined ? { startedAt } : {}),
      ...(durationMs !== undefined ? { durationMs } : {}),
    })
  }

  const removeModelTextDetail = async (callId: string) => {
    pendingModelTextTimings.delete(callId)
    const existingIndex = runtimeDetails.findIndex(
      (item) => item.kind === 'model_text' && item.callId === callId
    )
    if (existingIndex >= 0) {
      runtimeDetails.splice(existingIndex, 1)
      await emit('agent_model_text_clear', { callId })
    }
  }

  const flushModelTextToDetails = async () => {
    for (const [callId, text] of pendingModelText) {
      if (!text.trim()) continue
      await updateModelTextDetail(callId, text, false)
    }
    if (pendingModelText.size) await persistAssistantMessage(true)
    pendingModelText.clear()
    pendingModelTextTimings.clear()
  }

  const persistAssistantMessage = async (allowEmpty = false) => {
    if (!assistantContent.trim() && !persistedAssistantMessage && !allowEmpty) return null

    const attributes = {
      content: assistantContent,
      citations: [...knowledgeCitations.values()],
      runtimeDetails,
    }
    if (persistedAssistantMessage) {
      persistedAssistantMessage.merge(attributes)
      await persistedAssistantMessage.save()
      lastPersistedContentLength = assistantContent.length
      return persistedAssistantMessage
    }

    persistedAssistantMessage = await AiChatMessage.create({
      conversationId: conversation.id,
      role: 'assistant',
      ...attributes,
    })
    lastPersistedContentLength = assistantContent.length
    return persistedAssistantMessage
  }

  const appendAssistantDelta = async (content: string) => {
    assistantContent += content
    if (!persistedAssistantMessage || assistantContent.length - lastPersistedContentLength >= 500) {
      await persistAssistantMessage()
    }
    await emit('delta', { content })
  }

  const appendMissingImageMarkdown = async () => {
    if (
      persistedAssistantMessage?.imageMimeType &&
      !(await hasAiChatAttachmentImage(assistantContent))
    ) {
      await appendAssistantDelta('\n\n![Chart](attachment:image)')
    }
  }

  let stopKeepalive: (() => void) | undefined

  try {
    if (response) stopKeepalive = startAiChatSseKeepalive(response)
    if (input.emitUserMessage !== false) {
      emit('user', {
        conversation: serializeAiChatConversation(conversation),
        message: serializeAiChatMessage(userMessage),
      })
    }

    const { history, agentContext } = await buildAiChatTurnContext({
      conversation,
      userMessage,
      regeneration,
    })
    aiFailureStage = 'agent_stream'
    const preparationStartedAt = Date.now()
    await emitRuntimePhase({
      name: 'preparing_agent',
      callId: `${runtimePhaseId}:p`,
      state: 'running',
      startedAt: preparationStartedAt,
    })
    let run: Awaited<ReturnType<typeof createAiAgentStream>>
    try {
      run = await createAiAgentStream({
        contextSummary: conversation.contextSummary,
        conversationId: conversation.id,
        userId,
        auditContext: input.ctx,
        messages: history,
        agentContext,
        capabilityMode: input.capabilityMode,
        enabledToolNames: input.enabledToolNames,
        context: input.context,
        timeZone: input.timeZone,
        signal: input.signal,
        onKnowledgeSources: (sources) => {
          for (const source of sources) {
            knowledgeCitations.set(`${source.documentId}:${source.chunkId}`, source)
          }
          void emit('agent_citations', {
            citations: [...knowledgeCitations.values()],
          })
        },
        onCredentialDisclosure: (credential) => emit('credential_disclosure', { credential }),
        onMcpImage: async ({ data, mimeType }) => {
          if (input.signal.aborted || mcpImageReserved) return false
          mcpImageReserved = true
          try {
            const message = await persistAssistantMessage(true)
            if (!message) return false
            const attached = await attachAiChatMessageImage(
              { messageId: message.id, conversationId: conversation.id, userId },
              data
            )
            if (attached) {
              message.imageMimeType = mimeType
              message.$original.imageMimeType = mimeType
            }
            return attached
          } catch (error) {
            mcpImageReserved = false
            throw error
          }
        },
        onCompactionUsage: ({ usage: compactionUsage }) => {
          usage.compactionCalls += 1
          usage.modelCalls += 1
          usage.inputTokens += compactionUsage.input
          usage.outputTokens += compactionUsage.output
          usage.cacheReadTokens += compactionUsage.cacheRead
          usage.cacheWriteTokens += compactionUsage.cacheWrite
          usage.totalTokens += compactionUsage.totalTokens
        },
      })
    } catch (error) {
      await emitRuntimePhase({
        name: 'preparing_agent',
        callId: `${runtimePhaseId}:p`,
        state: 'error',
        startedAt: preparationStartedAt,
        durationMs: Date.now() - preparationStartedAt,
      })
      throw error
    }
    agentRunId = run.agentRunId
    await emitRuntimePhase({
      name: 'preparing_agent',
      callId: `${runtimePhaseId}:p`,
      state: 'done',
      startedAt: preparationStartedAt,
      durationMs: Date.now() - preparationStartedAt,
    })
    let sessionRun = run
    const recordModelResponse = async (
      value: Extract<AiAgentTurnEvent, { source: 'message_end' }>['value'],
      modelRun: typeof run,
      outcome: 'tool_call' | 'final_response'
    ) => {
      await finishModelResponse(value.error ? 'error' : 'done', value.error ? undefined : outcome)
      usage.inputTokens += value.inputTokens
      usage.outputTokens += value.outputTokens
      usage.cacheReadTokens += value.cacheReadTokens
      usage.cacheWriteTokens += value.cacheWriteTokens
      usage.totalTokens += value.totalTokens
      try {
        await recordAiUsageEvent({
          userId,
          conversationId: conversation.id,
          agentRunId: modelRun.agentRunId,
          callSequence: modelRun.nextModelCallSequence(),
          providerId: value.providerId,
          modelId: value.modelId,
          baseUrl: value.baseUrl,
          usage: {
            input: value.inputTokens,
            output: value.outputTokens,
            cacheRead: value.cacheReadTokens,
            cacheWrite: value.cacheWriteTokens,
            totalTokens: value.totalTokens,
          },
          status: value.error ? 'failed' : 'completed',
        })
      } catch (error) {
        logger.warn(
          { err: error, conversationId: conversation.id, agentRunId: modelRun.agentRunId },
          'AI usage event could not be recorded'
        )
      }
    }
    const showRetry = async (event: Extract<AiAgentTurnEvent, { source: 'retry' }>) => {
      retryPending = true
      logger.warn(
        {
          conversationId: conversation.id,
          agentRunId,
          attempt: event.attempt,
          maxAttempts: event.maxAttempts,
          delayMs: event.delayMs,
        },
        'AI model retry scheduled'
      )
      const message = `模型暂时不可用，${Math.ceil(event.delayMs / 1000)} 秒后重试（${event.attempt}/${event.maxAttempts}）`
      if (isChannelTurn) await emit('channel_progress', { content: message })
      await emit('agent_status', {
        name: 'model_retry',
        callId: runtimePhaseId,
        state: 'running',
        displayName: '模型重试',
        message,
      })
    }
    aiFailureStage = 'message_stream'
    for await (const event of streamAiAgentTurnEvents(
      run.session,
      input.signal,
      input.enabledToolNames?.length === 0
        ? { onFirstToken, streamText: true, turn: runtimeTurn }
        : {
            onFirstToken,
            captureModelText: true,
            streamTextAfterToolExecution: true,
            hasPriorToolExecution: input.hasPriorToolExecution,
            turn: runtimeTurn,
          }
    )) {
      if (input.signal.aborted) {
        throw new DOMException('AI request was cancelled', 'AbortError')
      }
      if (event.source === 'frame') {
        if (event.value.event === 'agent_status') {
          const status = event.value.data
          logger.info(
            {
              conversationId: conversation.id,
              ...(agentRunId ? { agentRunId } : {}),
              toolName: status.name.slice(0, 120),
              state: status.state,
              ...(status.durationMs !== undefined ? { durationMs: status.durationMs } : {}),
            },
            'AI agent tool status'
          )
          if (status.state === 'running') {
            toolActivity = true
            if (isChannelTurn) {
              await emit('channel_progress', { content: '正在执行工具…' })
            }
          } else if (isChannelTurn) {
            await emit('channel_progress', { content: '正在整理结果…' })
          }
          const detail: AiChatRuntimeDetail = {
            kind: 'tool',
            name: status.name,
            state: status.state,
            ...(status.callId ? { callId: status.callId } : {}),
            ...(status.startedAt !== undefined ? { startedAt: status.startedAt } : {}),
            ...(status.displayName ? { displayName: status.displayName } : {}),
            ...(status.durationMs !== undefined ? { durationMs: status.durationMs } : {}),
            ...(status.message ? { message: status.message } : {}),
            ...(status.phase ? { phase: status.phase } : {}),
            ...(status.errorCode ? { errorCode: status.errorCode } : {}),
            ...(status.detail ? { detail: status.detail } : {}),
          }
          upsertRuntimeDetail(
            detail,
            (item) => item.kind === 'tool' && item.callId === detail.callId
          )
        }
        if (event.value.event === 'agent_plan') {
          const planType = event.value.data.planType ?? 'confirmation'
          const turn = event.value.data.turn ?? runtimeTurn
          const planDetail: AiChatRuntimeDetail = {
            kind: 'plan',
            turn,
            planType,
            steps: event.value.data.steps.map((step) => ({ ...step })),
          }
          upsertRuntimeDetail(
            planDetail,
            (item) =>
              item.kind === 'plan' &&
              (item.planType ?? 'confirmation') === planType &&
              (item.turn === turn || (turn === 1 && item.turn === undefined))
          )
        }
        if (event.value.event === 'tool_completed') {
          const { name, output } = event.value.data
          const terminalContent = getTerminalToolAssistantContent(output, name)
          if (terminalContent) {
            if (
              output &&
              typeof output === 'object' &&
              'kind' in output &&
              output.kind === 'action_error'
            ) {
              if (assistantContent.trim() !== terminalContent) {
                assistantContent = terminalContent
                await persistAssistantMessage()
              }
              continue
            }
            const visibleContent = assistantContent.trim()
              ? `\n\n${terminalContent}`
              : terminalContent
            assistantContent += visibleContent
            await emit('delta', { content: visibleContent })
            await persistAssistantMessage()
          }
          continue
        }
        if (event.value.event === 'agent_confirmation') {
          pendingConfirmation = true
          await flushModelTextToDetails()
          if (isChannelTurn) {
            await emit('channel_progress', { content: '等待确认操作…' })
          }
          await persistAssistantMessage(true)
        }
        await emit(event.value.event, event.value.data)
        continue
      }
      if (event.source === 'queued_user_message') {
        queuedUserMessage = true
        if (toolActivity && !pendingConfirmation) {
          await flushModelTextToDetails()
        }
        await appendMissingImageMarkdown()
        const completedSegment = await persistAssistantMessage()
        if (completedSegment && agentRunId) {
          try {
            const confirmations = await attachAgentRunConfirmations({
              conversationId: conversation.id,
              userId,
              agentRunId,
              assistantMessageId: completedSegment.id,
            })
            attachedConfirmations.push(
              ...confirmations.map((confirmation) => ({
                ...confirmation,
                messageId: completedSegment.id,
              }))
            )
          } catch (error) {
            logger.error(
              { err: error, conversationId: conversation.id, agentRunId },
              'AI confirmation segment attachment failed'
            )
          }
        }
        assistantContent = ''
        mcpImageReserved = false
        persistedAssistantMessage = null
        lastPersistedContentLength = 0
        knowledgeCitations.clear()
        runtimeDetails.splice(0)
        pendingModelText.clear()
        toolActivity = false
        pendingConfirmation = false
        await emit('assistant_segment_start', {})
        continue
      }
      if (event.source === 'retry') {
        await showRetry(event)
        continue
      }
      if (event.source === 'message_start') {
        await startModelResponse()
        continue
      }
      if (event.source === 'thinking_delta') {
        if (!event.value || !activeModelResponse || isChannelTurn) continue
        const thinkingCallId = `${activeModelResponse.callId}:thinking`
        const previousText = pendingModelText.get(thinkingCallId) ?? ''
        const text = `${previousText}${event.value}`
        pendingModelText.set(thinkingCallId, text)
        touchModelTextTiming(thinkingCallId)
        if (text.trim()) {
          const append = Boolean(previousText.trim())
          await updateModelTextDetail(thinkingCallId, append ? event.value : text, true, append)
        }
        continue
      }
      if (event.source === 'model_text_delta') {
        if (!event.value || !activeModelResponse) continue
        const previousText = pendingModelText.get(activeModelResponse.callId) ?? ''
        const text = `${previousText}${event.value}`
        pendingModelText.set(activeModelResponse.callId, text)
        touchModelTextTiming(activeModelResponse.callId)
        if (isChannelTurn) {
          await emit('channel_preview', { callId: activeModelResponse.callId, text })
        } else if (text.trim()) {
          const append = Boolean(previousText.trim())
          await updateModelTextDetail(
            activeModelResponse.callId,
            append ? event.value : text,
            true,
            append
          )
        }
        continue
      }
      if (event.source === 'message_delta') {
        if (!event.value) continue
        if (captureModelText && isChannelTurn) continue
        if (!captureModelText && toolActivity) continue
        if (activeModelResponse) pendingModelText.delete(activeModelResponse.callId)
        await appendAssistantDelta(event.value)
        continue
      }
      if (event.source === 'message_end') {
        const modelCallId = activeModelResponse?.callId
        const streamedModelText = modelCallId ? pendingModelText.get(modelCallId) : undefined
        const responseText = event.value.text || streamedModelText || ''
        if (isChannelTurn && event.value.hasToolCall) {
          await emit('channel_progress', { content: '正在执行工具…' })
        }
        await recordModelResponse(
          event.value,
          run,
          event.value.hasToolCall ? 'tool_call' : 'final_response'
        )
        if (event.value.retrying) {
          if (modelCallId) pendingModelText.delete(modelCallId)
          continue
        }
        if (event.value.error) {
          if (captureModelText && modelCallId) {
            const partialText = pendingModelText.get(modelCallId)
            pendingModelText.delete(modelCallId)
            if (partialText) await updateModelTextDetail(modelCallId, partialText, false)
          }
          throw event.value.error
        }
        if (captureModelText && modelCallId && responseText.trim() && !pendingConfirmation) {
          pendingModelText.delete(modelCallId)
          if (event.value.hasToolCall) {
            await updateModelTextDetail(modelCallId, responseText, false)
            await persistAssistantMessage(true)
          } else if (isChannelTurn) {
            await removeModelTextDetail(modelCallId)
            const separator = assistantContent.trim()
              ? assistantContent.endsWith('\n\n')
                ? ''
                : assistantContent.endsWith('\n')
                  ? '\n'
                  : '\n\n'
              : ''
            const committedText = `${separator}${responseText}`
            assistantContent += committedText
            await emit('delta', { content: committedText })
          }
        }
        if (captureModelText && modelCallId && !event.value.hasToolCall) {
          pendingModelText.delete(modelCallId)
          await removeModelTextDetail(modelCallId)
        }
        if (modelCallId) {
          const thinkingCallId = `${modelCallId}:thinking`
          const thinkingText = pendingModelText.get(thinkingCallId)
          if (thinkingText !== undefined) {
            pendingModelText.delete(thinkingCallId)
            if (thinkingText.trim())
              await updateModelTextDetail(thinkingCallId, thinkingText, false)
          }
        }
        await persistAssistantMessage()
      }
    }
    if (toolActivity && !pendingConfirmation && !queuedUserMessage) {
      await flushModelTextToDetails()
    }
    if (toolActivity && !pendingConfirmation && !queuedUserMessage && !assistantContent.trim()) {
      aiFailureStage = 'final_response_agent'
      const finalizer = await createAiAgentStream({
        contextSummary: conversation.contextSummary,
        conversationId: conversation.id,
        userId,
        auditContext: input.ctx,
        messages: history,
        agentContext: createFinalResponseState(run.session.getSessionState(), userMessage.id),
        capabilityMode: input.capabilityMode,
        enabledToolNames: [],
        context: input.context,
        timeZone: input.timeZone,
        signal: input.signal,
        agentRunId: run.agentRunId,
        modelCallSequenceStart: run.getNextModelCallSequence(),
        finalResponseOnly: true,
      })
      sessionRun = finalizer
      aiFailureStage = 'final_response_stream'
      for await (const event of streamAiAgentTurnEvents(finalizer.session, input.signal, {
        onFirstToken,
        streamText: true,
      })) {
        if (input.signal.aborted) {
          throw new DOMException('AI request was cancelled', 'AbortError')
        }
        if (event.source === 'retry') {
          await showRetry(event)
          continue
        }
        if (event.source === 'message_start') {
          await startModelResponse()
          continue
        }
        if (event.source === 'message_delta') {
          await appendAssistantDelta(event.value)
          continue
        }
        if (event.source === 'message_end') {
          await recordModelResponse(event.value, finalizer, 'final_response')
          if (event.value.retrying) continue
          if (event.value.error) throw event.value.error
          await persistAssistantMessage()
          continue
        }
        if (event.source === 'frame') {
          throw new Error('Tool-free final response unexpectedly emitted a tool event')
        }
      }
    }
    aiFailureStage = 'assistant_message_persistence'
    await appendMissingImageMarkdown()
    const terminalContent = ensureTerminalAssistantContent(assistantContent, pendingConfirmation)
    if (terminalContent !== assistantContent) {
      assistantContent = terminalContent
      await emit('delta', { content: terminalContent })
    }
    const assistantMessage = await persistAssistantMessage()
    if (!assistantMessage) {
      throw new Error('AI response did not contain assistant content')
    }
    aiFailureStage = 'confirmation_attachment'
    let confirmations: Awaited<ReturnType<typeof attachAgentRunConfirmations>> = []
    try {
      confirmations = await attachAgentRunConfirmations({
        conversationId: conversation.id,
        userId,
        agentRunId: run.agentRunId,
        assistantMessageId: assistantMessage.id,
      })
      attachedConfirmations.push(
        ...confirmations.map((confirmation) => ({
          ...confirmation,
          messageId: assistantMessage.id,
        }))
      )
    } catch (error) {
      logger.error(
        { err: error, conversationId: conversation.id },
        'AI confirmation attachment failed'
      )
    }

    try {
      const snapshot = snapshotAgentSessionState(
        sessionRun.session.getSessionState(),
        assistantMessage.id
      )
      const { summary, ...messagesOnlySnapshot } = snapshot
      assistantMessage.agentContext = messagesOnlySnapshot
      if (summary) {
        // The retained Pi messages are authoritative even when a tool turn is split.
        const firstId = snapshot.messages.reduce(
          (id, message) => Math.min(id, message.sourceMessageId ?? id),
          assistantMessage.id
        )
        await db.transaction(async (trx) => {
          await assistantMessage.useTransaction(trx).save()
          const previous = await AiChatMessage.query({ client: trx })
            .where('conversation_id', conversation.id)
            .where('id', '<', firstId)
            .orderBy('id', 'desc')
            .first()
          await conversation
            .useTransaction(trx)
            .merge({
              contextSummary: summary,
              contextSummaryMessageId: previous?.id ?? null,
            })
            .save()
        })
      } else {
        await assistantMessage.save()
      }
    } catch (error) {
      logger.warn(
        { err: error, conversationId: conversation.id, agentRunId: run.agentRunId },
        'AI agent session context could not be persisted'
      )
    }
    aiFailureStage = 'done_event_serialization'
    const runDetail = recordRunSummary('done')
    logger.info(
      {
        conversationId: conversation.id,
        ...(agentRunId ? { agentRunId } : {}),
        durationMs: runDetail.durationMs,
        modelCalls: usage.modelCalls,
      },
      'AI agent turn completed'
    )
    await emit('run', {
      agentRunId,
      usage: runDetail.usage,
      durationMs: runDetail.durationMs,
    })
    await persistAssistantMessage()
    await emit('done', {
      conversation: serializeAiChatConversation(conversation),
      message: serializeAiChatMessage(assistantMessage),
      confirmations: attachedConfirmations,
    })
    return assistantMessage
  } catch (error) {
    if (retryPending)
      await emit('agent_status', {
        name: 'model_retry',
        callId: runtimePhaseId,
        state: 'error',
        displayName: '模型重试',
      })
    await finishModelResponse('error')
    for (const [callId, text] of pendingModelText) {
      if (text.trim()) await updateModelTextDetail(callId, text, false)
    }
    pendingModelText.clear()
    logger.error(
      { err: error, conversationId: conversation.id, agentRunId, aiFailureStage },
      'AI chat stream failed'
    )
    const message = getSafeAiErrorMessage(error)
    const hasPartialAssistantContent = Boolean(assistantContent.trim())
    // Preserve a useful partial response (for example, a confirmation
    // proposal) when a parallel stream fails during finalization. The SSE
    // error event still terminates the request, but the persisted message
    // must not duplicate it with a generic failure sentence.
    assistantContent = assistantContent.trim() ? assistantContent : message
    await appendMissingImageMarkdown()
    recordRunSummary('error')
    const failedAssistantMessage = await persistAssistantMessage()
    if (!failedAssistantMessage) {
      throw error
    }
    if (hasPartialAssistantContent) {
      let confirmations: Awaited<ReturnType<typeof attachAgentRunConfirmations>> = []
      if (agentRunId) {
        try {
          confirmations = await attachAgentRunConfirmations({
            conversationId: conversation.id,
            userId,
            agentRunId,
            assistantMessageId: failedAssistantMessage.id,
          })
          attachedConfirmations.push(
            ...confirmations.map((confirmation) => ({
              ...confirmation,
              messageId: failedAssistantMessage.id,
            }))
          )
        } catch (attachmentError) {
          logger.error(
            { err: attachmentError, conversationId: conversation.id, agentRunId },
            'AI recovered confirmation attachment failed'
          )
        }
      }
      await emit('done', {
        conversation: serializeAiChatConversation(conversation),
        message: serializeAiChatMessage(failedAssistantMessage),
        confirmations: attachedConfirmations,
      })
      if (!shouldPreserveInterruptedRun(error)) {
        try {
          await resetAiConversationState({ conversationId: conversation.id, userId })
        } catch (stateError) {
          logger.error(
            { err: stateError, conversationId: conversation.id, agentRunId },
            'AI interrupted-run cleanup failed'
          )
        }
      }
      return failedAssistantMessage
    }
    if (agentRunId && input.ctx) {
      // Confirmation cleanup must not prevent the streamed assistant text
      // from being retained in the conversation history. Retry transient
      // failures inline so unattached proposals do not linger indefinitely.
      await failUnattachedConfirmationsWithRetry({
        conversationId: conversation.id,
        userId,
        agentRunId,
        ctx: input.ctx,
      })
    }
    if (!shouldPreserveInterruptedRun(error)) {
      await resetAiConversationState({ conversationId: conversation.id, userId })
    }
    await emit('error', {
      message,
      assistantMessage: serializeAiChatMessage(failedAssistantMessage),
    })
    return failedAssistantMessage
  } finally {
    if (agentRunId) {
      releaseAiAgentRun(conversation.id, userId, agentRunId)
    }
    stopKeepalive?.()
  }
}
