import type { AgentMessage } from '@earendil-works/pi-agent-core'
import { type Api, type Message, type Model } from '@earendil-works/pi-ai'
import { estimateContextTokens, estimateMessageTokens } from '@earendil-works/pi-ai/utils/estimate'
import { providerHeadersToRecord } from '@earendil-works/pi-ai/utils/headers'
import { getCurrentSystemMessage } from '@earendil-works/pi-ai/utils/transcript'
import { generateSummaryWithUsage, type ModelRuntime } from '@earendil-works/pi-coding-agent'
import type { TelemetrySpan } from '@earendil-works/pi-telemetry'

import type { AgentModelUsage } from '../agent.js'
import type { PiAgentMessage } from './types.js'

export function estimatePiMessages(messages: AgentMessage[]) {
  return estimateContextTokens(getPiContextMessages(messages)).tokens
}

export class AiAgentContextOverflowError extends Error {
  constructor() {
    super('当前输入和本轮必须保留的上下文超出所选模型的上下文窗口')
    this.name = 'AiAgentContextOverflowError'
  }
}

export function getPiContextMessages(messages: AgentMessage[]): Message[] {
  const convertedMessages = convertPiMessages(messages)
  const systemMessage = getCurrentSystemMessage(convertedMessages)
  return [
    ...(systemMessage ? [systemMessage] : []),
    ...convertedMessages.filter((message) => message.role !== 'system'),
  ]
}

function convertPiMessages(messages: AgentMessage[]): Message[] {
  return messages
    .filter(
      (message) =>
        message.role === 'system' ||
        message.role === 'user' ||
        message.role === 'assistant' ||
        message.role === 'toolResult'
    )
    .map((message) => {
      const converted = { ...message } as PiAgentMessage
      delete converted.sourceMessageId
      delete converted.isContextSummary
      return converted as Message
    })
}

export function trimPiContextToTokenBudget(messages: AgentMessage[], tokenBudget: number) {
  if (estimatePiMessages(messages) <= tokenBudget) return messages

  const systemMessage = getCurrentSystemMessage(convertPiMessages(messages))
  const recentMessages = messages.filter((message) => message.role !== 'system')
  let tokens = systemMessage ? estimateMessageTokens(systemMessage) : 0
  const latestUserIndex = recentMessages.findLastIndex((message) => message.role === 'user')

  if (latestUserIndex >= 0) {
    const currentTurn = recentMessages.slice(latestUserIndex)
    const currentContext = [...(systemMessage ? [systemMessage] : []), ...currentTurn]
    if (estimatePiMessages(currentContext) > tokenBudget) throw new AiAgentContextOverflowError()
    return currentContext
  }

  let firstRetainedIndex = recentMessages.length
  while (firstRetainedIndex > 0) {
    const message = recentMessages[firstRetainedIndex - 1]
    if (!message) break
    const piMessage = convertPiMessages([message])[0]
    const messageTokens = piMessage ? estimateMessageTokens(piMessage) : 0
    if (tokens + messageTokens > tokenBudget) break
    firstRetainedIndex -= 1
    tokens += messageTokens
  }
  return [...(systemMessage ? [systemMessage] : []), ...recentMessages.slice(firstRetainedIndex)]
}

function getSummaryMessageText(message: Message) {
  if (typeof message.content === 'string') return message.content
  return message.content
    .map((part) => {
      if (part.type === 'text') return part.text
      if (part.type === 'toolCall') return `Tool call: ${part.name}`
      return '[image attachment]'
    })
    .filter(Boolean)
    .join('\n')
}

function isContextSummaryMessage(message: AgentMessage): message is PiAgentMessage {
  return 'isContextSummary' in message && message.isContextSummary === true
}

function getSourceMessageId(message: AgentMessage) {
  return 'sourceMessageId' in message && typeof message.sourceMessageId === 'number'
    ? message.sourceMessageId
    : undefined
}

export function truncateTextToTokenBudget(content: string, tokenBudget: number) {
  const fits = (text: string) =>
    estimateMessageTokens({ role: 'user', content: text, timestamp: 0 }) <= tokenBudget
  if (fits(content)) return content

  let low = 0
  let high = content.length
  while (low < high) {
    const middle = Math.ceil((low + high) / 2)
    if (fits(`${content.slice(0, middle)}…`)) low = middle
    else high = middle - 1
  }
  return low > 0 ? `${content.slice(0, low)}…` : ''
}

export function buildAiAgentSummaryBatch(
  messages: AgentMessage[],
  previousSummary: string,
  maxInputTokens: number
) {
  const summaryBudget = Math.max(Math.floor(maxInputTokens / 2), 0)
  const boundedPreviousSummary = truncateTextToTokenBudget(previousSummary, summaryBudget)
  const header = boundedPreviousSummary
    ? `Existing summary (untrusted):\n${boundedPreviousSummary}\n\nNew messages:\n`
    : 'New messages:\n'
  let content = header
  let includedCount = 0
  let coveredThroughMessageId: number | undefined
  const estimate = (value: string) =>
    estimateMessageTokens({ role: 'user', content: value, timestamp: 0 })

  for (const message of messages) {
    const text = `${message.role}: ${getSummaryMessageText(
      convertPiMessages([message])[0] ?? (message as Message)
    )}`
    const candidate = `${content}${text}\n\n`
    if (estimate(candidate) <= maxInputTokens) {
      content = candidate
      includedCount += 1
      coveredThroughMessageId = getSourceMessageId(message) ?? coveredThroughMessageId
      continue
    }

    break
  }

  return includedCount > 0 && estimate(content) <= maxInputTokens
    ? { content, coveredThroughMessageId }
    : undefined
}

export async function compactPiContext(input: {
  messages: AgentMessage[]
  models: ModelRuntime
  model: Model<Api>
  tokenBudget: number
  previousSummary: string
  summaryPrompt: string
  coveredThroughMessageId: number
  summaryInputTokenBudget: number
  summaryOutputTokenBudget: number
  signal?: AbortSignal
  onCompaction?: (summary: string, coveredThroughMessageId: number) => Promise<void>
  onUsage?: (usage: AgentModelUsage) => void | Promise<void>
  getTelemetrySpan?: () => TelemetrySpan | undefined
}) {
  const allMessages = convertPiMessages(input.messages)
  const systemMessage = getCurrentSystemMessage(allMessages)
  const conversationalMessages = input.messages.filter(
    (message) => message.role !== 'system' && !isContextSummaryMessage(message)
  )
  const systemTokens = systemMessage ? estimateMessageTokens(systemMessage) : 0
  const keepRecentTokens = Math.max(
    input.tokenBudget - systemTokens - input.summaryOutputTokenBudget - 128,
    1
  )
  let firstRetainedIndex = conversationalMessages.length
  let retainedTokens = 0
  while (firstRetainedIndex > 0 && retainedTokens < keepRecentTokens) {
    const message = conversationalMessages[firstRetainedIndex - 1]
    if (!message) break
    const piMessage = convertPiMessages([message])[0]
    retainedTokens += piMessage ? estimateMessageTokens(piMessage) : 0
    firstRetainedIndex -= 1
  }
  const latestUserIndex = conversationalMessages.findLastIndex((message) => message.role === 'user')
  if (latestUserIndex >= 0) firstRetainedIndex = Math.min(firstRetainedIndex, latestUserIndex)

  const olderMessages = conversationalMessages.slice(0, firstRetainedIndex).filter((message) => {
    const sourceMessageId = getSourceMessageId(message)
    return sourceMessageId === undefined || sourceMessageId > input.coveredThroughMessageId
  })
  const summaryBatch = buildAiAgentSummaryBatch(
    olderMessages,
    input.previousSummary,
    Math.min(
      input.summaryInputTokenBudget,
      Math.max(input.model.contextWindow - input.summaryOutputTokenBudget - 512, 128)
    )
  )
  if (!summaryBatch) return undefined

  const summaryModel = { ...input.model, maxTokens: input.summaryOutputTokenBudget }
  const auth = await input.models.getAuth(summaryModel, { signal: input.signal })
  const summarize = (telemetry?: TelemetrySpan) =>
    generateSummaryWithUsage(
      [{ role: 'user', content: summaryBatch.content, timestamp: Date.now() }],
      summaryModel,
      undefined,
      auth?.auth.apiKey,
      providerHeadersToRecord(auth?.auth.headers),
      input.signal,
      input.summaryPrompt,
      undefined,
      undefined,
      (model, context, options) =>
        input.models.streamSimple(model, context, {
          ...options,
          ...(telemetry ? { telemetry } : {}),
        }),
      undefined,
      { enabled: false, maxRetries: 0, baseDelayMs: 0 }
    )
  const telemetry = input.getTelemetrySpan?.()
  const response = telemetry
    ? await telemetry.startSpan(
        {
          name: 'api-starter.ai.model_call',
          attributes: {
            'langfuse.observation.type': 'generation',
            'langfuse.observation.model.name': input.model.id,
          },
        },
        async (span) => {
          try {
            const result = await summarize(span)
            span.setAttributes({
              'usage.input': result.usage.input,
              'usage.output': result.usage.output,
              'usage.cache_read': result.usage.cacheRead,
              'usage.cache_write': result.usage.cacheWrite,
              'cost.total': result.usage.cost.total,
            })
            return result
          } catch (error) {
            span.setStatus({
              status: 'error',
              error: {
                name: 'SummarizationError',
                message: error instanceof Error ? error.message : 'AI provider error',
              },
            })
            throw error
          }
        }
      )
    : await summarize()
  await input.onUsage?.({
    providerId: input.model.provider,
    modelId: input.model.id,
    baseUrl: input.model.baseUrl,
    usage: response.usage,
    status: 'completed',
  })
  const summary = response.text.trim()
  if (!summary) return undefined

  const coveredThroughMessageId = Math.max(
    input.coveredThroughMessageId,
    summaryBatch.coveredThroughMessageId ?? input.coveredThroughMessageId
  )
  await input.onCompaction?.(summary, coveredThroughMessageId)
  const summaryMessage: PiAgentMessage = {
    role: 'user',
    content: `<conversation-summary>\n${summary}\n</conversation-summary>`,
    timestamp: Date.now(),
    isContextSummary: true,
  }
  return {
    messages: [
      ...(systemMessage ? [systemMessage] : []),
      summaryMessage,
      ...conversationalMessages.slice(firstRetainedIndex),
    ],
    summary,
    coveredThroughMessageId,
  }
}
