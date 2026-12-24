import type { HttpContext } from '@adonisjs/core/http'
import type { AiChatPlanStep, AiChatStreamEventMap } from '@api-starter-kit/ai-chat-contract'

import type { createAiAgentStream } from '#ai/chat/ai_agent_service'
import type { AiAgentConfirmationSummary } from '#ai/core/ai_agent_confirmation'
import {
  redactAiAgentSensitiveText,
  redactAiAgentSensitiveValue,
} from '#ai/core/ai_agent_sensitive_data'
import { sanitizeAiAgentToolErrorMessage } from '#ai/core/ai_agent_tool_errors'
import { summarizeAiAgentToolParameters } from '#ai/core/ai_agent_tool_summary'
import {
  getOpenApiAgentOperation,
  isOpenApiAgentToolName,
} from '#ai/registry/ai_agent_openapi_tool_registry'
import { isRecord as isJsonRecord } from '#support/is_record'

async function resolveToolDisplayName(toolName: string): Promise<string | undefined> {
  if (!isOpenApiAgentToolName(toolName)) return undefined
  try {
    const operation = await getOpenApiAgentOperation(toolName)
    return operation?.summary?.trim() || undefined
  } catch {
    return undefined
  }
}

type AiAgentPlanStep = AiChatPlanStep

export type AiAgentToolFrame =
  | {
      event: 'agent_plan'
      data: AiChatStreamEventMap['agent_plan']
    }
  | {
      event: 'agent_status'
      data: AiChatStreamEventMap['agent_status']
    }
  | { event: 'tool_completed'; data: { name: string; output: unknown } }
  | { event: 'agent_confirmation'; data: AiChatStreamEventMap['agent_confirmation'] }
  | { event: 'agent_extension_ui'; data: AiChatStreamEventMap['agent_extension_ui'] }

export type AiAgentTurnEvent =
  | { source: 'queued_user_message' }
  | { source: 'message_start' }
  | { source: 'model_text_delta'; value: string }
  | { source: 'thinking_delta'; value: string }
  | { source: 'message_delta'; value: string }
  | {
      source: 'message_end'
      value: {
        providerId: string
        modelId: string
        baseUrl: string
        hasToolCall: boolean
        text: string
        inputTokens: number
        outputTokens: number
        cacheReadTokens: number
        cacheWriteTokens: number
        totalTokens: number
        error?: Error
      }
    }
  | { source: 'frame'; value: AiAgentToolFrame }

export function writeAiChatSse(response: HttpContext['response'], event: string, data: unknown) {
  if (response.response.writableEnded || response.response.destroyed) return
  response.response.write(`event: ${event}\n`)
  response.response.write(`data: ${JSON.stringify(data)}\n\n`)
}

const KEEPALIVE_INTERVAL_MS = 15_000

export function startAiChatSseKeepalive(response: HttpContext['response']) {
  const handle = setInterval(() => {
    if (response.response.writableEnded || response.response.destroyed) {
      clearInterval(handle)
      return
    }
    response.response.write(': keepalive\n\n')
  }, KEEPALIVE_INTERVAL_MS)
  return () => clearInterval(handle)
}

const MANAGED_ACTION_TOOL_ACTIONS: Record<string, string> = {
  create_api_key: 'create_api_key',
  revoke_api_key: 'revoke_api_key',
  delete_api_key: 'delete_api_key',
}

function isManagedActionTool(name: string) {
  return (
    name === 'system_management_change' ||
    name === 'create_api_key' ||
    name === 'revoke_api_key' ||
    name === 'delete_api_key'
  )
}

function getManagedAction(name: string, input: unknown) {
  if (name === 'system_management_change') {
    if (isJsonRecord(input) && typeof input.action === 'string') return input.action
    return null
  }
  return MANAGED_ACTION_TOOL_ACTIONS[name] ?? null
}

function resolveTargetLabel(summary: Record<string, unknown> | null) {
  if (!summary) return undefined
  for (const key of ['name', 'fullName', 'email', 'code', 'toolName'] as const) {
    if (typeof summary[key] === 'string' && summary[key]) return summary[key]
  }
  return undefined
}

function getAgentStatusDetail(
  name: string,
  input: unknown,
  output?: unknown,
  confirmation?: AiAgentConfirmationSummary
) {
  if (!isJsonRecord(input)) return undefined
  const values = input
  const outputRecord = isJsonRecord(output) ? output : null
  const parameterSummary = summarizeAiAgentToolParameters(values)
  const action = getManagedAction(name, values)
  if (confirmation || (isManagedActionTool(name) && action)) {
    const targetSummary =
      confirmation && isJsonRecord(confirmation.targetSummary) ? confirmation.targetSummary : null
    const targetLabel = resolveTargetLabel(targetSummary)
    return {
      action: confirmation?.action ?? action!,
      parameterSummary,
      ...(confirmation ? { confirmationId: confirmation.id } : {}),
      ...(confirmation?.targetType ? { targetType: confirmation.targetType } : {}),
      ...(confirmation?.targetId ? { targetId: confirmation.targetId } : {}),
      ...(name === 'run_registered_query' && typeof values.templateCode === 'string'
        ? { templateCode: values.templateCode }
        : {}),
      ...(targetLabel ? { targetLabel } : {}),
      ...(typeof targetSummary?.toolName === 'string' ? { toolName: targetSummary.toolName } : {}),
    }
  }
  if (name === 'run_registered_query' && typeof values.templateCode === 'string') {
    return {
      templateCode: values.templateCode,
      parameterSummary,
      ...(outputRecord?.kind === 'query_result' && Array.isArray(outputRecord.rows)
        ? { resultCount: outputRecord.rows.length }
        : {}),
    }
  }
  if (typeof outputRecord?.toolName === 'string') {
    return {
      toolName: outputRecord.toolName,
      parameterSummary,
      ...(isJsonRecord(outputRecord.resultSummary)
        ? { resultSummary: outputRecord.resultSummary }
        : {}),
    }
  }
  if (name === 'diagnose_my_access' && typeof values.permissionCode === 'string') {
    return { permissionCode: values.permissionCode, parameterSummary }
  }
  return parameterSummary.length ? { parameterSummary } : undefined
}

function formatBoundedJsonPreview(value: unknown, maxChars: number): string | undefined {
  if (value === undefined || value === null) return undefined
  if (typeof value === 'string') {
    const safe = redactAiAgentSensitiveText(value)
    return safe.length > maxChars ? `${safe.slice(0, maxChars)}…[已截断]` : safe
  }
  if (!isJsonRecord(value) && !Array.isArray(value)) return undefined
  if (isJsonRecord(value) && Object.keys(value).length === 0) return undefined
  try {
    const safe = redactAiAgentSensitiveValue(value)
    const text = JSON.stringify(safe, null, 2)
    return text.length > maxChars ? `${text.slice(0, maxChars)}…[已截断]` : text
  } catch {
    return undefined
  }
}

function extractResultCount(output: unknown): number | undefined {
  if (!isJsonRecord(output)) return undefined
  if (Array.isArray(output.items)) return output.items.length
  if (Array.isArray(output.rows)) return output.rows.length
  const data = isJsonRecord(output.data) ? output.data : undefined
  if (data) {
    if (Array.isArray(data.items)) return data.items.length
    if (Array.isArray(data.rows)) return data.rows.length
    const nested = isJsonRecord(data.data) ? data.data : undefined
    if (nested && Array.isArray(nested.items)) return nested.items.length
    if (nested && Array.isArray(nested.rows)) return nested.rows.length
  }
  return undefined
}

function getGenericToolOutputPreview(output: unknown): string | undefined {
  if (!isJsonRecord(output)) return undefined
  if (output.credential !== undefined || output.credentialCreated !== undefined) return undefined
  if (output.kind === 'action_error') return undefined
  if (output.kind === 'api_result') {
    const status = typeof output.status === 'number' ? `HTTP ${output.status}` : undefined
    const bodyPreview = formatBoundedJsonPreview(output.data, 3_600)
    const header = [status, output.truncated === true ? '已截断' : undefined]
      .filter(Boolean)
      .join(' · ')
    return [header, bodyPreview].filter(Boolean).join('\n') || undefined
  }
  return formatBoundedJsonPreview(output, 3_600)
}

function getSkillToolInputPreview(name: string, input: unknown) {
  if (!input || typeof input !== 'object') return undefined
  const values = input as Record<string, unknown>
  if (name === 'load_agent_skill' && typeof values.code === 'string') {
    return `技能：${values.code}\n资源：${typeof values.resourcePath === 'string' ? values.resourcePath : 'SKILL.md'}`
  }
  if (name === 'bash' && typeof values.code === 'string') {
    return `技能：${values.code}\n脚本：${typeof values.scriptPath === 'string' ? values.scriptPath : '未知'}\n参数数：${Array.isArray(values.args) ? values.args.length : 0}`
  }
  return undefined
}

function getSkillToolOutputPreview(output: unknown) {
  if (!isJsonRecord(output)) return undefined
  if (output.kind === 'agent_skill') {
    const code = typeof output.code === 'string' ? output.code : '技能'
    const path = typeof output.resourcePath === 'string' ? output.resourcePath : 'SKILL.md'
    const characters = typeof output.content === 'string' ? output.content.length : 0
    return `已载入 ${code}/${path}（${characters} 字）`
  }
  if (output.kind !== 'skill_script_result' && output.kind !== 'skill_script_error') {
    return undefined
  }
  const text = [output.stdout, output.stderr]
    .filter((value): value is string => typeof value === 'string' && value.trim().length > 0)
    .join('\n')
    .trim()
  if (!text) return `脚本退出码：${String(output.exitCode ?? '未知')}`
  let preview = text
  try {
    const parsed: unknown = JSON.parse(text)
    if (isJsonRecord(parsed)) {
      const safe = redactAiAgentSensitiveValue(parsed)
      if (output.code === 'system-info' && isJsonRecord(safe)) delete safe.path
      preview = JSON.stringify(safe, null, 2)
    }
  } catch {
    preview = redactAiAgentSensitiveText(preview)
  }
  return preview
}

function getAgentStatusPhase(
  name: string,
  state: 'running' | 'done' | 'error',
  awaitingConfirmation = false
) {
  if (awaitingConfirmation) return 'awaiting_confirmation'
  if (isManagedActionTool(name)) {
    if (state === 'running') return 'preparing_action'
    return undefined
  }
  if (name === 'search_knowledge_catalog') {
    return state === 'running' ? 'retrieving_knowledge_catalog' : 'knowledge_catalog_retrieved'
  }
  if (name === 'search_knowledge') {
    return state === 'running' ? 'retrieving_knowledge' : 'knowledge_retrieved'
  }
  if (name === 'diagnose_my_access') {
    return state === 'running' ? 'checking_access' : 'access_checked'
  }
  return undefined
}

function getToolProgressDetail(partialResult: unknown) {
  if (!partialResult || typeof partialResult !== 'object') return undefined
  const value = partialResult as Record<string, unknown>
  const detail: Record<string, unknown> = {}
  if (typeof value.message === 'string') detail.message = value.message
  if (typeof value.progress === 'number' && Number.isFinite(value.progress)) {
    detail.progress = Math.max(0, Math.min(100, value.progress))
  }
  if (typeof value.completed === 'number' && Number.isFinite(value.completed)) {
    detail.completed = Math.max(0, value.completed)
  }
  if (typeof value.total === 'number' && Number.isFinite(value.total)) {
    detail.total = Math.max(0, value.total)
  }
  return Object.keys(detail).length > 0 ? detail : undefined
}

function readAgentToolArtifact(output: unknown) {
  if (
    output &&
    typeof output === 'object' &&
    'kind' in output &&
    (output.kind === 'action_error' || output.kind === 'query_error')
  ) {
    return output as { kind: 'action_error' | 'query_error'; code?: string; message?: string }
  }
  return null
}

function getToolErrorMessage(result: unknown, output: unknown) {
  const artifact = readAgentToolArtifact(output)
  const resultContent =
    result && typeof result === 'object' && 'content' in result && Array.isArray(result.content)
      ? result.content
          .filter(
            (item): item is { type: 'text'; text: string } =>
              item !== null &&
              typeof item === 'object' &&
              'type' in item &&
              item.type === 'text' &&
              'text' in item &&
              typeof item.text === 'string'
          )
          .map((item) => item.text)
          .join('\n')
      : undefined
  return sanitizeAiAgentToolErrorMessage(artifact?.message || resultContent)
}

function getAssistantTextDeltas(finalText: string, streamedText: string, deltas: string[]) {
  if (deltas.length === 0) return finalText ? [finalText] : []
  if (!finalText.startsWith(streamedText)) return [finalText || streamedText]
  const suffix = finalText.slice(streamedText.length)
  return suffix ? [...deltas, suffix] : deltas
}

export async function* streamAiAgentTurnEvents(
  run: Awaited<ReturnType<typeof createAiAgentStream>>,
  signal: AbortSignal,
  options: {
    streamText?: boolean
    captureModelText?: boolean
    streamTextAfterToolExecution?: boolean
    hasPriorToolExecution?: boolean
    turn?: number
    resolveDisplayName?: (toolName: string) => Promise<string | undefined>
  } = {}
): AsyncGenerator<AiAgentTurnEvent> {
  const toolStartedAt = new Map<string, number>()
  const toolDisplayNames = new Map<string, string>()
  const toolInputs = new Map<string, unknown>()
  const pendingConfirmations = new Map<string, AiAgentConfirmationSummary>()
  let assistantTextBuffer = ''
  let assistantTextDeltas: string[] = []
  let toolCallStarted = false
  let emittedModelTextDeltas = 0
  let userMessagesSeen = 0
  for await (const event of run.session.events) {
    if (signal.aborted) throw new DOMException('AI request was cancelled', 'AbortError')
    if (event.type === 'confirmation_requested') {
      const confirmation = event.confirmation as AiAgentConfirmationSummary
      pendingConfirmations.set(event.toolCallId, confirmation)
      yield {
        source: 'frame',
        value: { event: 'agent_confirmation', data: confirmation },
      }
      continue
    }
    if (event.type === 'extension_ui_requested') {
      yield {
        source: 'frame',
        value: { event: 'agent_extension_ui', data: event.request },
      }
      continue
    }
    if (event.type === 'task_plan_updated') {
      yield {
        source: 'frame',
        value: {
          event: 'agent_plan',
          data: {
            ...(options.turn === undefined ? {} : { turn: options.turn }),
            planType: 'task',
            steps: event.steps as unknown as AiAgentPlanStep[],
          },
        },
      }
      continue
    }
    if (event.type === 'message_start' && event.role === 'user') {
      userMessagesSeen += 1
      if (userMessagesSeen > 1) {
        yield { source: 'queued_user_message' }
      }
      continue
    }
    if (event.type === 'message_start' && event.role === 'assistant') {
      assistantTextBuffer = ''
      assistantTextDeltas = []
      toolCallStarted = false
      emittedModelTextDeltas = 0
      yield { source: 'message_start' }
      continue
    }
    if (event.type === 'tool_call_start' && options.captureModelText && !toolCallStarted) {
      toolCallStarted = true
      while (emittedModelTextDeltas < assistantTextDeltas.length) {
        const delta = assistantTextDeltas[emittedModelTextDeltas++]
        if (delta) yield { source: 'model_text_delta', value: delta }
      }
      continue
    }
    if (event.type === 'thinking_delta') {
      if (event.delta) {
        yield { source: 'thinking_delta', value: redactAiAgentSensitiveText(event.delta) }
      }
      continue
    }
    if (event.type === 'text_delta') {
      assistantTextBuffer += event.delta
      assistantTextDeltas.push(event.delta)
      if (options.streamText) {
        yield { source: 'message_delta', value: event.delta }
      } else if (options.captureModelText && toolCallStarted) {
        emittedModelTextDeltas = assistantTextDeltas.length
        yield { source: 'model_text_delta', value: event.delta }
      }
      continue
    }
    if (event.type === 'message_end') {
      const { hasToolCall, text: rawText } = event.message
      const finalText = rawText || assistantTextBuffer
      if (!hasToolCall && !options.streamText) {
        for (const delta of getAssistantTextDeltas(
          finalText,
          assistantTextBuffer,
          assistantTextDeltas
        )) {
          yield { source: 'message_delta', value: delta }
        }
      } else if (!hasToolCall && options.streamText) {
        const finalTextSuffix = finalText.startsWith(assistantTextBuffer)
          ? finalText.slice(assistantTextBuffer.length)
          : assistantTextBuffer
            ? ''
            : finalText
        if (finalTextSuffix) yield { source: 'message_delta', value: finalTextSuffix }
      } else if (options.captureModelText) {
        while (emittedModelTextDeltas < assistantTextDeltas.length) {
          const delta = assistantTextDeltas[emittedModelTextDeltas++]
          if (delta) yield { source: 'model_text_delta', value: delta }
        }
        const finalTextSuffix = finalText.startsWith(assistantTextBuffer)
          ? finalText.slice(assistantTextBuffer.length)
          : ''
        if (finalTextSuffix) yield { source: 'model_text_delta', value: finalTextSuffix }
      }
      yield {
        source: 'message_end',
        value: {
          providerId: event.message.providerId,
          modelId: event.message.modelId,
          baseUrl: run.model.baseUrl,
          hasToolCall,
          text: rawText,
          inputTokens: event.message.usage.input,
          outputTokens: event.message.usage.output,
          cacheReadTokens: event.message.usage.cacheRead,
          cacheWriteTokens: event.message.usage.cacheWrite,
          totalTokens: event.message.usage.totalTokens,
          ...(event.message.stopReason === 'error' || event.message.stopReason === 'aborted'
            ? {
                error: new Error(
                  event.message.errorMessage ?? `AI provider ${event.message.stopReason}`
                ),
              }
            : {}),
        },
      }
      continue
    }
    if (event.type === 'tool_start') {
      if (event.toolName === 'update_task_plan') continue
      const startedAt = Date.now()
      toolStartedAt.set(event.toolCallId, startedAt)
      toolInputs.set(event.toolCallId, event.args)
      const runningDetail = getAgentStatusDetail(event.toolName, event.args)
      const runningPhase = getAgentStatusPhase(event.toolName, 'running')
      const displayName = await (options.resolveDisplayName ?? resolveToolDisplayName)(
        event.toolName
      )
      if (displayName) toolDisplayNames.set(event.toolCallId, displayName)
      yield {
        source: 'frame',
        value: {
          event: 'agent_status',
          data: {
            name: event.toolName,
            callId: event.toolCallId,
            state: 'running',
            startedAt,
            ...(displayName ? { displayName } : {}),
            ...(runningDetail ? { detail: runningDetail } : {}),
            ...(runningPhase ? { phase: runningPhase } : {}),
          },
        },
      }
      continue
    }
    if (event.type === 'tool_update') {
      if (event.toolName === 'update_task_plan') continue
      const progressDetail = getToolProgressDetail(event.partialResult)
      const runningDetail = getAgentStatusDetail(event.toolName, event.args)
      const displayName = toolDisplayNames.get(event.toolCallId)
      yield {
        source: 'frame',
        value: {
          event: 'agent_status',
          data: {
            name: event.toolName,
            callId: event.toolCallId,
            state: 'running',
            startedAt: toolStartedAt.get(event.toolCallId),
            ...(displayName ? { displayName } : {}),
            ...(runningDetail || progressDetail
              ? { detail: { ...runningDetail, ...progressDetail } }
              : {}),
            phase: getAgentStatusPhase(event.toolName, 'running') ?? 'executing',
          },
        },
      }
      continue
    }
    if (event.type === 'tool_end') {
      if (event.toolName === 'update_task_plan') continue
      const output = event.result?.details ?? event.result
      const confirmation = pendingConfirmations.get(event.toolCallId)
      const toolArtifact = readAgentToolArtifact(output)
      const toolErrorCode = toolArtifact?.kind === 'action_error' ? toolArtifact.code : undefined
      const visibleToolError = getToolErrorMessage(event.result, output)
      const completedDetail = getAgentStatusDetail(
        event.toolName,
        toolInputs.get(event.toolCallId),
        output,
        confirmation
      )
      const inputPreview =
        getSkillToolInputPreview(event.toolName, toolInputs.get(event.toolCallId)) ??
        formatBoundedJsonPreview(toolInputs.get(event.toolCallId), 2_000)
      const outputPreview =
        getSkillToolOutputPreview(output) ??
        (confirmation ? undefined : getGenericToolOutputPreview(output))
      const resultCount =
        typeof (completedDetail as { resultCount?: unknown } | undefined)?.resultCount === 'number'
          ? undefined
          : extractResultCount(output)
      const visibleCompletedDetail =
        inputPreview || outputPreview || resultCount !== undefined
          ? {
              ...completedDetail,
              ...(inputPreview ? { inputPreview } : {}),
              ...(outputPreview ? { outputPreview } : {}),
              ...(resultCount !== undefined ? { resultCount } : {}),
            }
          : completedDetail
      const completedState =
        confirmation || toolErrorCode === 'permission_denied' || (!event.isError && !toolArtifact)
          ? 'done'
          : 'error'
      const displayName = toolDisplayNames.get(event.toolCallId)
      yield {
        source: 'frame',
        value: {
          event: 'agent_status',
          data: {
            name: event.toolName,
            callId: event.toolCallId,
            state: completedState,
            startedAt: toolStartedAt.get(event.toolCallId),
            durationMs: Date.now() - (toolStartedAt.get(event.toolCallId) ?? Date.now()),
            ...(displayName ? { displayName } : {}),
            ...(visibleCompletedDetail ? { detail: visibleCompletedDetail } : {}),
            ...(getAgentStatusPhase(event.toolName, completedState, Boolean(confirmation))
              ? {
                  phase: getAgentStatusPhase(event.toolName, completedState, Boolean(confirmation)),
                }
              : {}),
            ...(visibleToolError ? { message: visibleToolError } : {}),
            ...(toolErrorCode ? { errorCode: toolErrorCode } : {}),
          },
        },
      }
      if (!confirmation && !event.isError) {
        yield {
          source: 'frame',
          value: { event: 'tool_completed', data: { name: event.toolName, output } },
        }
      }
      toolStartedAt.delete(event.toolCallId)
      toolDisplayNames.delete(event.toolCallId)
      toolInputs.delete(event.toolCallId)
      pendingConfirmations.delete(event.toolCallId)
    }
  }
}

export async function streamAiAgentToolStatuses(
  run: Awaited<ReturnType<typeof createAiAgentStream>>,
  response: HttpContext['response'],
  signal: AbortSignal,
  onToolCompleted?: (name: string, output: unknown) => void | Promise<void>
) {
  const completedToolNames = new Set<string>()
  for await (const event of streamAiAgentTurnEvents(run, signal)) {
    if (event.source !== 'frame') continue
    const frame = event.value
    if (frame.event === 'tool_completed') {
      completedToolNames.add(frame.data.name)
      await onToolCompleted?.(frame.data.name, frame.data.output)
      continue
    }
    writeAiChatSse(response, frame.event, frame.data)
  }
  return completedToolNames
}
