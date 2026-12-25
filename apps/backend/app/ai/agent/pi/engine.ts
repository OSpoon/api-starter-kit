import { AsyncLocalStorage } from 'node:async_hooks'

import {
  Agent,
  type AgentTool as PiTool,
  type AgentTurnContext,
} from '@earendil-works/pi-agent-core'
import type { AssistantMessage, AssistantMessageEventStream, Usage } from '@earendil-works/pi-ai'
import { type AgentSessionEvent, convertToLlm } from '@earendil-works/pi-coding-agent'
import {
  InMemoryTelemetryContext,
  NOOP_TELEMETRY_CONTEXT,
  type TelemetrySpan,
} from '@earendil-works/pi-telemetry'
import { Type } from 'typebox'

import { redactAiAgentSensitiveText } from '#ai/core/ai_agent_sensitive_data'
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

class AsyncQueue<T> implements AsyncIterable<T> {
  private readonly values: T[] = []
  private readonly waiters: Array<(result: IteratorResult<T>) => void> = []
  private closed = false

  push(value: T) {
    if (this.closed) return
    const waiter = this.waiters.shift()
    if (waiter) waiter({ done: false, value })
    else this.values.push(value)
  }

  end() {
    this.closed = true
    while (this.waiters.length > 0) this.waiters.shift()?.({ done: true, value: undefined })
  }

  [Symbol.asyncIterator]() {
    return {
      next: async (): Promise<IteratorResult<T>> => {
        const value = this.values.shift()
        if (value !== undefined) return { done: false, value }
        if (this.closed) return { done: true, value: undefined }
        return new Promise((resolve) => this.waiters.push(resolve))
      },
    }
  }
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
    afterToolCall?: AgentRunOptions['afterToolCall']
  }
): PiTool {
  const { getTelemetrySpan, emit, afterToolCall } = options
  return {
    ...tool,
    label: tool.label ?? tool.name,
    parameters: Type.Unsafe(tool.parameters as PiTool['parameters']),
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
      const runExecute = () => tool.execute(toolCallId, params, signal, onUpdate)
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
      const normalizedResult = toolResult(result)
      const details =
        normalizedResult.details && typeof normalizedResult.details === 'object'
          ? (normalizedResult.details as { kind?: unknown; confirmation?: unknown })
          : undefined
      if (details?.kind === 'confirmation_required' && details.confirmation) {
        emit({
          type: 'confirmation_requested',
          toolCallId,
          confirmation: details.confirmation,
        })
      }
      const outcome = afterToolCall?.({
        toolName: tool.name,
        result: normalizedResult,
        isError: false,
      })
      return {
        ...result,
        terminate: result.terminate === true || outcome?.terminate === true,
      }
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

function emitPiEvent(event: AgentSessionEvent, emit: (event: AgentEvent) => void, end: () => void) {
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
      emit({ type: 'agent_end' })
      end()
      return
    case 'message_start':
      if (event.message.role === 'user' || event.message.role === 'assistant') {
        emit({ type: 'message_start', role: event.message.role })
      }
      return
    case 'message_update': {
      const update = event.assistantMessageEvent
      if (update.type === 'text_delta') {
        emit({ type: 'text_delta', delta: update.delta })
      } else if (update.type === 'thinking_delta') {
        emit({ type: 'thinking_delta', delta: update.delta })
      } else if (update.type === 'toolcall_start') {
        const part = update.partial.content[update.contentIndex]
        const toolCall = part?.type === 'toolCall' ? part : undefined
        emit({
          type: 'tool_call_start',
          ...(toolCall?.id ? { toolCallId: toolCall.id } : {}),
          ...(toolCall?.name ? { toolName: toolCall.name } : {}),
        })
      }
      return
    }
    case 'message_end':
      if (event.message.role === 'assistant') {
        emit({ type: 'message_end', message: normalizeAssistantMessage(event.message) })
      }
      return
    case 'tool_execution_start':
      emit({
        type: 'tool_start',
        toolCallId: event.toolCallId,
        toolName: event.toolName,
        args: event.args,
      })
      return
    case 'tool_execution_update':
      emit({
        type: 'tool_update',
        toolCallId: event.toolCallId,
        toolName: event.toolName,
        args: event.args,
        partialResult: event.partialResult,
      })
      return
    case 'tool_execution_end':
      emit({
        type: 'tool_end',
        toolCallId: event.toolCallId,
        toolName: event.toolName,
        result: toolResult(event.result),
        isError: event.isError,
      })
      return
  }
}

export async function createPiAgentSession(input: AgentRunOptions): Promise<AgentSession> {
  const privacy = createAiPrivacySession(input.sessionId)
  const models = await createPiModels(input.model, privacy)
  const model = models.getModel(input.model.providerId, input.model.modelId)
  if (!model) throw new Error(`Configured Pi model was not found: ${input.model.modelId}`)

  const events = new AsyncQueue<AgentEvent>()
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
  const reserveTokens = Math.min(model.maxTokens, Math.floor(model.contextWindow / 2))
  const initialMessages: PiAgentMessage[] = [
    {
      role: 'system',
      content: input.systemPrompt,
      sections: { runtime_context: input.runtimeContext?.initialValue ?? '' },
      timestamp: Date.now(),
    } as PiAgentMessage,
    ...priorMessages,
  ]
  let hasQueuedMessages = () => false
  const agent = new ChatAgent({
    initialState: {
      systemPrompt: input.systemPrompt,
      model,
      tools: tools.map((tool) =>
        instrumentTool(tool, {
          getTelemetrySpan,
          emit,
          afterToolCall: input.afterToolCall,
        })
      ),
      messages: initialMessages as never,
      thinkingLevel: (input.model as AgentRunOptions['model'] & { reasoningLevel?: string })
        .reasoningLevel as never,
    },
    streamFn: (requestModel, context, options) => {
      const spanParent = getTelemetrySpan()
      if (!spanParent) return models.streamSimple(requestModel, context, options)
      return new Promise<AssistantMessageEventStream>((resolve, reject) => {
        void spanParent
          .startSpan(
            {
              name: 'api-starter.ai.model_call',
              attributes: {
                'langfuse.observation.type': 'generation',
                'langfuse.observation.model.name': requestModel.id,
              },
            },
            async (span) => {
              const stream = models.streamSimple(requestModel, context, {
                ...options,
                telemetry: span,
              })
              resolve(stream)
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
                    message: response.errorMessage ?? 'AI provider error',
                  },
                })
              }
            }
          )
          .catch(reject)
      })
    },
    toolExecution: 'parallel',
    steeringMode: 'one-at-a-time',
    followUpMode: 'one-at-a-time',
    sessionId: input.sessionId,
    convertToLlm: (messages) =>
      convertToLlm(
        messages.map((message) => {
          const copy = { ...message } as PiAgentMessage
          delete copy.sourceMessageId
          return copy
        })
      ),
    finishTurn: (context: AgentTurnContext) =>
      input.shouldStopAfterTurn?.({
        stopReason: context.message.stopReason,
        toolResults: context.toolResults.map((result) => ({
          toolName: result.toolName,
          details: result.details,
        })),
        hasQueuedMessages: hasQueuedMessages(),
      })
        ? { action: 'end' }
        : undefined,
    prepareRequest: input.runtimeContext?.refresh
      ? createRequestContextSectionPreparer(input.runtimeContext)
      : undefined,
  })
  const piSession = await createPiSdkSession({
    summary,
    compaction: {
      enabled: input.summary?.enabled ?? false,
      reserveTokens,
      keepRecentTokens: Math.min(
        input.summary?.keepRecentTokens ?? 6000,
        Math.floor((model.contextWindow - reserveTokens) / 2)
      ),
    },
    enableNativeSkills: input.enableNativeSkills,
    enabledSkillNames: input.enabledSkillNames,
    sandboxWorkspace: input.sandboxWorkspace,
    cwd: input.sandboxWorkspace?.cwd ?? process.cwd(),
    systemPrompt: input.systemPrompt,
    agent,
    modelRuntime: models,
    messages: agent.state.messages,
  })
  hasQueuedMessages = () => piSession.pendingMessageCount > 0
  let disposed = false
  const dispose = () => {
    if (disposed) return
    disposed = true
    piSession.dispose()
    events.end()
  }
  let pendingSourceMessageId: number | undefined
  let pendingFailure: AssistantMessage | undefined
  const usageWrites: Promise<void>[] = []
  piSession.subscribe((event) => {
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
    emitPiEvent(event, emit, () => events.end())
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
      abort() {
        void piSession.abort()
      },
    },
    model: {
      providerId: model.provider,
      modelId: model.id,
      baseUrl: model.baseUrl,
      contextWindow: model.contextWindow,
      maxTokens: model.maxTokens,
    },
    prompt: async (content, sourceMessageId, image) => {
      try {
        pendingSourceMessageId = sourceMessageId
        await piSession.prompt(content, {
          source: 'rpc',
          expandPromptTemplates: input.expandPromptTemplates === true,
          ...(image
            ? { images: [{ type: 'image' as const, data: image.data, mimeType: image.mimeType }] }
            : {}),
        })
      } finally {
        pendingSourceMessageId = undefined
        await Promise.all(usageWrites.splice(0))
      }
    },
    hasQueuedMessages: () => piSession.pendingMessageCount > 0,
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
    completion: Promise.resolve(),
  }
  const initialPrompt = input.initialPrompt
  if (initialPrompt) {
    session.completion = telemetry.startSpan(
      {
        name: 'api-starter.ai.agent_run',
        attributes: {
          'app.ai.agent_run_id': input.sessionId,
        },
      },
      async (span) => {
        activeSpan = span
        try {
          await session.prompt(initialPrompt, input.initialPromptMessageId, input.initialImage)
          const response = piSession.messages.findLast((message) => message.role === 'assistant')
          if (response?.role === 'assistant')
            span.setAttributes({
              'app.ai.response_character_count': messageText(response.content).length,
            })
        } finally {
          activeSpan = undefined
          dispose()
        }
      }
    )
    void session.completion.catch(() => dispose())
  }
  if (input.signal) {
    if (input.signal.aborted) void piSession.abort()
    else input.signal.addEventListener('abort', () => void piSession.abort(), { once: true })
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
