import { AsyncLocalStorage } from 'node:async_hooks'

import logger from '@adonisjs/core/services/logger'
import { Agent } from '@earendil-works/pi-agent-core'
import {
  type AssistantMessage,
  type AssistantMessageEventStream,
  EventStream,
  type Usage,
} from '@earendil-works/pi-ai'
import {
  type AgentSessionEvent,
  convertToLlm,
  estimateTokens,
  type ToolDefinition,
} from '@earendil-works/pi-coding-agent'
import {
  InMemoryTelemetryContext,
  NOOP_TELEMETRY_CONTEXT,
  type TelemetrySpan,
} from '@earendil-works/pi-telemetry'
import { Type } from 'typebox'

import { redactAiAgentSensitiveText } from '#ai/core/ai_agent_sensitive_data'
import { isAiAgentTerminalToolResult } from '#ai/core/ai_agent_tool_errors'
import { isRecord } from '#support/is_record'

import type {
  AgentAssistantMessage,
  AgentEvent,
  AgentRunOptions,
  AgentSession,
  AgentSessionMessage,
  AgentTool,
  AgentToolResult,
} from '../agent.js'
import { restoreAgentSessionState } from '../session_state.js'
import { createAiPrivacySession } from './privacy_boundary.js'
import { createPiModels } from './provider.js'
import { createPiSdkSession } from './session.js'
import { toAgentTrace } from './trace.js'
import type { PiAgentMessage } from './types.js'

// Pi expands queued input asynchronously and may deliver steering before earlier follow-ups.
const queuedSourceId = new AsyncLocalStorage<number>()

class ChatAgent extends Agent {
  override steer(message: PiAgentMessage) {
    if (message.role === 'user') message.sourceMessageId = queuedSourceId.getStore()
    super.steer(message)
  }

  override followUp(message: PiAgentMessage) {
    if (message.role === 'user') message.sourceMessageId = queuedSourceId.getStore()
    super.followUp(message)
  }
}

const EMPTY_USAGE: Usage = {
  input: 0,
  output: 0,
  cacheRead: 0,
  cacheWrite: 0,
  totalTokens: 0,
  cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 },
}

function toPiMessages(
  messages: AgentRunOptions['messages'],
  providerId: string,
  api: string
): PiAgentMessage[] {
  return messages.flatMap((message): PiAgentMessage[] => {
    if (message.role === 'system') return []
    if (message.role === 'user') {
      return [
        {
          role: 'user',
          content: message.image
            ? [
                { type: 'text', text: message.content },
                { type: 'image', data: message.image.data, mimeType: message.image.mimeType },
              ]
            : message.content,
          timestamp: Date.now(),
          ...(message.id !== undefined ? { sourceMessageId: message.id } : {}),
        },
      ]
    }
    return [
      {
        role: 'assistant',
        content: [{ type: 'text', text: message.content }],
        api,
        provider: providerId,
        model: 'history',
        usage: EMPTY_USAGE,
        stopReason: 'stop',
        timestamp: Date.now(),
        ...(message.id !== undefined ? { sourceMessageId: message.id } : {}),
      },
    ]
  }) as PiAgentMessage[]
}

function instrumentTool(
  tool: AgentTool,
  options: {
    getTelemetrySpan: () => TelemetrySpan | undefined
    emit: (event: AgentEvent) => void
  }
): ToolDefinition {
  const { getTelemetrySpan, emit } = options
  return {
    ...tool,
    label: tool.label ?? tool.name,
    parameters: Type.Unsafe(tool.parameters),
    execute: async (toolCallId, params, signal, onUpdate) => {
      if (!params || typeof params !== 'object' || Array.isArray(params)) {
        throw new Error('工具参数必须是对象')
      }
      if (tool.prepareConfirmation) {
        let confirmation: unknown
        try {
          confirmation = await tool.prepareConfirmation(params)
        } catch (error) {
          throw new Error(error instanceof Error ? error.message : '无法准备确认提案')
        }
        emit({ type: 'confirmation_requested', toolCallId, confirmation })
        return {
          content: [{ type: 'text', text: '等待用户确认后执行' }],
          details: { kind: 'confirmation_required', confirmation },
          terminate: true,
        }
      }
      const runExecute = async () => {
        const result = await tool.execute(toolCallId, params, signal, onUpdate)
        if (isAiAgentTerminalToolResult(tool.name, result.details))
          return { ...result, terminate: true }
        return result
      }
      const span = getTelemetrySpan()
      const result = span
        ? await span.startSpan(
            {
              name: 'api-starter.ai.tool',
              attributes: {
                'app.ai.tool.name': tool.name,
                'app.ai.tool.call_id': toolCallId,
              },
            },
            async (toolSpan) => {
              const executed = await runExecute()
              if (executed.terminate) toolSpan.setStatus({ status: 'error' })
              return executed
            }
          )
        : await runExecute()
      const details = isRecord(result.details) ? result.details : undefined
      if (details?.kind === 'confirmation_required' && details.confirmation) {
        emit({
          type: 'confirmation_requested',
          toolCallId,
          confirmation: details.confirmation,
        })
      }
      return result
    },
  }
}

function messageText(content: unknown) {
  if (!Array.isArray(content)) return typeof content === 'string' ? content : ''
  return content
    .filter(
      (part): part is { type: 'text'; text: string } =>
        isRecord(part) && part.type === 'text' && typeof part.text === 'string'
    )
    .map((part) => part.text)
    .join('')
}

function normalizeAssistantMessage(message: AssistantMessage): AgentAssistantMessage {
  return {
    providerId: message.provider,
    modelId: message.model,
    text: messageText(message.content),
    hasToolCall: message.content.some((part) => part.type === 'toolCall'),
    usage: message.usage,
    stopReason: message.stopReason,
    ...(message.errorMessage ? { errorMessage: message.errorMessage } : {}),
  }
}

function toolResult(value: unknown): AgentToolResult {
  if (!isRecord(value)) {
    return { content: [{ type: 'text', text: String(value ?? '') }], details: undefined }
  }
  return {
    content: Array.isArray(value.content) ? (value.content as AgentToolResult['content']) : [],
    details: value.details,
    ...(typeof value.terminate === 'boolean' ? { terminate: value.terminate } : {}),
  }
}

function emitPiEvent(event: AgentSessionEvent, emit: (event: AgentEvent) => void) {
  switch (event.type) {
    case 'auto_retry_start':
      emit({
        type: 'retry',
        attempt: event.attempt,
        maxAttempts: event.maxAttempts,
        delayMs: event.delayMs,
      })
      return
    case 'agent_settled':
    case 'tool_execution_start':
    case 'tool_execution_update':
      emit(event)
      return
    case 'message_start':
      if (event.message.role === 'user' || event.message.role === 'assistant') {
        emit({ type: 'message_start', role: event.message.role })
      }
      return
    case 'message_update': {
      const update = event.assistantMessageEvent
      if (update.type === 'text_delta' || update.type === 'thinking_delta') {
        emit({ type: update.type, delta: update.delta })
      } else if (update.type === 'toolcall_start') {
        emit({ type: update.type })
      }
      return
    }
    case 'message_end':
      if (event.message.role === 'assistant') {
        emit({ type: 'message_end', message: normalizeAssistantMessage(event.message) })
      }
      return
    case 'tool_execution_end':
      emit({ ...event, result: toolResult(event.result) })
      return
  }
}

function estimateSystemPromptTokens(messages: PiAgentMessage[], fallbackSystemPrompt?: string) {
  const systemMessages = messages.filter((message) => message.role === 'system')
  if (systemMessages.length > 0) {
    return systemMessages.reduce((sum, message) => sum + estimateTokens(message), 0)
  }
  return fallbackSystemPrompt
    ? estimateTokens({ role: 'user', content: fallbackSystemPrompt, timestamp: 0 })
    : 0
}

// Keep whole user turns so a fallback cannot detach tool results from their calls.
function recentRequestMessages(messages: PiAgentMessage[], budget: number, systemPromptTokens = 0) {
  let start = messages.findLastIndex((message) => message.role === 'user')
  if (start < 0) return messages
  let remaining = Math.max(0, budget - systemPromptTokens)
  for (let i = messages.length - 1; i >= 0; i--) {
    const message = messages[i]!
    if (message.role === 'system') continue
    remaining -= estimateTokens(message)
    if (remaining < 0) break
    if (message.role === 'user') start = i
    if (message.role === 'compactionSummary' && i + 1 === start) start = i
  }
  return messages.filter((message, index) => message.role === 'system' || index >= start)
}

export async function createPiAgentSession(input: AgentRunOptions): Promise<AgentSession> {
  input.signal?.throwIfAborted()
  const privacy = createAiPrivacySession(input.sessionId)
  const models = await createPiModels(input.model, privacy)
  const model = models.getModel(input.model.providerId, input.model.modelId)
  if (!model) throw new Error(`Configured Pi model was not found: ${input.model.modelId}`)

  const initialPrompt = input.initialPrompt
  const events = new EventStream<AgentEvent, null>(
    (event) => !!initialPrompt && event.type === 'agent_settled',
    () => null
  )
  const telemetryStore = input.telemetry?.enabled ? new InMemoryTelemetryContext() : undefined
  const telemetry = telemetryStore ?? NOOP_TELEMETRY_CONTEXT
  let activeSpan: TelemetrySpan | undefined
  const getTelemetrySpan = () => activeSpan
  const emit = (event: AgentEvent) => events.push(event)
  const tools = typeof input.tools === 'function' ? await input.tools(emit) : input.tools
  const sessionState = restoreAgentSessionState(input.sessionState)
  // Seed known values before context compaction can remove their structured source.
  privacy.prepareContext({ messages: [...input.messages, ...sessionState.messages] })
  const historicalMessages = new Map<number, AgentRunOptions['messages'][number]>()
  for (const message of input.messages) {
    if (message.id !== undefined) historicalMessages.set(message.id, message)
  }
  const priorMessages =
    sessionState.messages.length > 0
      ? (sessionState.messages
          .filter((message) => message.role !== 'system')
          .map((message) => {
            if (message.role !== 'user' || message.sourceMessageId === undefined) return message
            const historyMessage = historicalMessages.get(message.sourceMessageId)
            if (!historyMessage?.image) return message
            return {
              ...message,
              content: [
                { type: 'text', text: messageText(message.content) || historyMessage.content },
                {
                  type: 'image',
                  data: historyMessage.image.data,
                  mimeType: historyMessage.image.mimeType,
                },
              ],
            }
          }) as PiAgentMessage[])
      : toPiMessages(input.messages, input.model.providerId, input.model.api)
  let summary = sessionState.summary ?? input.summary?.text ?? undefined
  // Pi 1.11 reserves 4096 tokens in streamSimple even when the requested output is smaller.
  const reserveTokens = Math.min(
    Math.max(4096, model.maxTokens),
    Math.floor(model.contextWindow / 2)
  )
  const keepRecentTokens = Math.min(
    input.summary?.keepRecentTokens ?? 6000,
    Math.floor((model.contextWindow - reserveTokens) / 2)
  )
  let compactionFailed = false
  const initialMessages: PiAgentMessage[] = [
    {
      role: 'system',
      content: input.systemPrompt,
      sections: { runtime_context: input.runtimeContext?.initialValue ?? '' },
      timestamp: Date.now(),
    } as PiAgentMessage,
    ...priorMessages,
  ]
  const agent = new ChatAgent({
    initialState: {
      systemPrompt: input.systemPrompt,
      model,
      messages: initialMessages,
      thinkingLevel: input.model.reasoningLevel,
    },
    streamFn: (requestModel, context, options) => {
      const spanParent = getTelemetrySpan()
      if (!spanParent) return models.streamSimple(requestModel, context, options)
      return new Promise<AssistantMessageEventStream>((resolve, reject) => {
        let resolved = false
        void spanParent
          .startSpan(
            {
              name: 'api-starter.ai.model_call',
              attributes: { model: requestModel.id },
            },
            async (span) => {
              const stream = models.streamSimple(requestModel, context, {
                ...options,
                telemetry: span,
              })
              resolved = true
              resolve(stream)
              try {
                const response = await stream.result()
                span.setAttributes({
                  'usage.input': response.usage.input,
                  'usage.output': response.usage.output,
                  'usage.cache_read': response.usage.cacheRead,
                  'usage.cache_write': response.usage.cacheWrite,
                  'cost.total': response.usage.cost.total,
                  'app.ai.stop_reason': response.stopReason,
                })
                if (response.stopReason === 'error') {
                  span.setStatus({
                    status: 'error',
                    error: {
                      name: 'ProviderError',
                      message: 'AI provider error',
                    },
                  })
                }
              } catch (streamError) {
                span.setStatus({
                  status: 'error',
                  error: {
                    name: streamError instanceof Error ? streamError.name : 'StreamError',
                    message: 'AI stream error',
                  },
                })
                logger.warn(
                  { err: streamError, model: requestModel.id },
                  'AI model stream result rejected while recording telemetry'
                )
              }
            }
          )
          .catch((error) => {
            if (!resolved) {
              reject(error)
              return
            }
            logger.warn(
              { err: error, model: requestModel.id },
              'AI model telemetry span failed after stream started'
            )
          })
      })
    },
    toolExecution: 'parallel',
    steeringMode: 'one-at-a-time',
    followUpMode: 'one-at-a-time',
    sessionId: input.sessionId,
    transformContext: input.summary?.enabled
      ? async (messages) => {
          // Pi can skip compaction if the oldest turn is the only possible cut point.
          const systemTokens = estimateSystemPromptTokens(messages, input.systemPrompt)
          const messageTokens = messages.reduce(
            (sum, message) => (message.role === 'system' ? sum : sum + estimateTokens(message)),
            0
          )
          const overBudget = systemTokens + messageTokens > model.contextWindow - reserveTokens
          return compactionFailed || overBudget
            ? recentRequestMessages(messages, keepRecentTokens, systemTokens)
            : messages
        }
      : undefined,
    convertToLlm: (messages) =>
      convertToLlm(
        messages.map((message) => {
          const copy = { ...message } as PiAgentMessage
          delete copy.sourceMessageId
          return copy
        })
      ),
    prepareRequest: input.runtimeContext?.refresh
      ? createRequestContextSectionPreparer(input.runtimeContext)
      : undefined,
  })
  const piSession = await createPiSdkSession({
    summary,
    compaction: {
      enabled: input.summary?.enabled ?? false,
      reserveTokens,
      keepRecentTokens,
    },
    enableNativeSkills: input.enableNativeSkills,
    enabledSkillNames: input.enabledSkillNames,
    sandboxWorkspace: input.sandboxWorkspace,
    cwd: input.sandboxWorkspace?.cwd ?? process.cwd(),
    systemPrompt: input.systemPrompt,
    agent,
    modelRuntime: models,
    tools: tools.map((tool) => instrumentTool(tool, { getTelemetrySpan, emit })),
    messages: agent.state.messages,
  })
  const abort = () => {
    void piSession.abort()
  }
  input.signal?.addEventListener('abort', abort, { once: true })
  let disposed = false
  const dispose = () => {
    if (disposed) return
    disposed = true
    input.signal?.removeEventListener('abort', abort)
    piSession.dispose()
    events.end(null)
  }
  let pendingSourceMessageId: number | undefined
  let pendingFailure: AssistantMessage | undefined
  const usageWrites: Promise<void>[] = []
  piSession.subscribe((event) => {
    if (event.type === 'compaction_end' && !event.aborted) {
      compactionFailed = !event.result
    }
    if (event.type === 'compaction_end' && event.result) {
      summary = redactAiAgentSensitiveText(event.result.summary)
      if (event.result.usage && input.summary?.onUsage) {
        usageWrites.push(
          Promise.resolve(
            input.summary.onUsage({
              providerId: model.provider,
              modelId: model.id,
              baseUrl: model.baseUrl,
              status: 'completed',
              usage: event.result.usage,
            })
          )
        )
      }
    }
    // Pi can recover a failed attempt before the session settles.
    if (event.type === 'message_end' && event.message.role === 'assistant') {
      if (event.message.stopReason === 'error') {
        pendingFailure = event.message
        return
      }
      pendingFailure = undefined
    }
    if (pendingFailure && event.type === 'message_start' && event.message.role === 'assistant') {
      emit({
        type: 'message_end',
        message: normalizeAssistantMessage(pendingFailure),
        retrying: true,
      })
      pendingFailure = undefined
    }
    if (event.type === 'agent_settled' && pendingFailure) {
      emit({ type: 'message_end', message: normalizeAssistantMessage(pendingFailure) })
      pendingFailure = undefined
    }
    if (event.type === 'message_start' && event.message.role === 'user') {
      if (pendingSourceMessageId !== undefined) {
        ;(event.message as PiAgentMessage).sourceMessageId = pendingSourceMessageId
        pendingSourceMessageId = undefined
      }
    }
    emitPiEvent(event, emit)
  })

  const session: AgentSession = {
    events,
    control: {
      async steer(content, id) {
        await queuedSourceId.run(id, () => piSession.steer(content))
      },
      async followUp(content, id) {
        await queuedSourceId.run(id, () => piSession.followUp(content))
      },
      abort,
    },
    model: {
      providerId: model.provider,
      modelId: model.id,
      baseUrl: model.baseUrl,
      contextWindow: model.contextWindow,
      maxTokens: model.maxTokens,
    },
    prompt: async (content, sourceMessageId, image) => {
      input.signal?.throwIfAborted()
      await telemetry.startSpan(
        {
          name: 'api-starter.ai.agent_run',
          attributes: { 'app.ai.agent_run_id': input.telemetry?.agentRunId ?? input.sessionId },
        },
        async (span) => {
          activeSpan = span
          pendingSourceMessageId = sourceMessageId
          try {
            await piSession.prompt(content, {
              source: 'rpc',
              expandPromptTemplates: input.expandPromptTemplates === true,
              ...(image
                ? {
                    images: [
                      { type: 'image' as const, data: image.data, mimeType: image.mimeType },
                    ],
                  }
                : {}),
            })
            const response = piSession.messages.findLast((message) => message.role === 'assistant')
            if (response?.role === 'assistant')
              span.setAttributes({
                'app.ai.response_character_count': messageText(response.content).length,
              })
          } finally {
            activeSpan = undefined
            pendingSourceMessageId = undefined
            await Promise.all(usageWrites.splice(0))
          }
        }
      )
    },
    getSessionState: () => ({
      version: 1,
      ...(summary ? { summary } : {}),
      messages: piSession.messages.filter(
        (message) => message.role !== 'system' && message.role !== 'compactionSummary'
      ) as AgentSessionMessage[],
    }),
    dispose,
    ...(telemetryStore
      ? {
          traceStore: {
            async findTraces(traceQuery: { limit: number }) {
              const result = await telemetryStore.findTraces(traceQuery)
              return { traces: result.traces.map(toAgentTrace) }
            },
          },
        }
      : {}),
    completion: events.result().then(() => undefined),
  }
  if (initialPrompt) {
    session.completion = session.prompt(
      initialPrompt,
      input.initialPromptMessageId,
      input.initialImage
    )
    void session.completion.then(dispose, dispose)
  }
  return session
}

export function createRequestContextSectionPreparer(
  input: NonNullable<AgentRunOptions['runtimeContext']>
) {
  let initialValuePending = input.initialValue !== undefined
  return async ({ context }: { context: { messages: PiAgentMessage[] } }, signal?: AbortSignal) => {
    if (signal?.aborted) return undefined
    const value = initialValuePending ? input.initialValue : await input.refresh?.()
    initialValuePending = false
    if (signal?.aborted || value === undefined) return undefined
    const messages = context.messages.slice()
    const systemMessageIndex = messages.findIndex((message) => message.role === 'system')
    const systemMessage = messages[systemMessageIndex]
    if (systemMessage?.role !== 'system') return undefined
    messages[systemMessageIndex] = {
      ...systemMessage,
      sections: {
        ...('sections' in systemMessage && isRecord(systemMessage.sections)
          ? systemMessage.sections
          : {}),
        runtime_context: value,
      },
    }
    return { context: { ...context, messages } }
  }
}
