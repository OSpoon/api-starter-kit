import {
  redactAiAgentSensitiveText,
  redactAiAgentSensitiveValue,
} from '#ai/core/ai_agent_sensitive_data'
import { isRecord } from '#support/is_record'

import type { AgentContentPart, AgentSessionMessage, AgentSessionState } from './agent.js'

function isSessionMessage(value: unknown): value is AgentSessionMessage {
  if (
    !isRecord(value) ||
    !['system', 'user', 'assistant', 'toolResult'].includes(String(value.role)) ||
    typeof value.timestamp !== 'number'
  ) {
    return false
  }
  if (value.role === 'toolResult') {
    return (
      Array.isArray(value.content) &&
      typeof value.toolName === 'string' &&
      typeof value.toolCallId === 'string'
    )
  }
  return typeof value.content === 'string' || Array.isArray(value.content)
}

function redactToolText(value: string) {
  try {
    return JSON.stringify(redactAiAgentSensitiveValue(JSON.parse(value)))
  } catch {
    return redactAiAgentSensitiveText(value)
  }
}

function copySafeMessage(message: AgentSessionMessage): AgentSessionMessage {
  const copy = JSON.parse(JSON.stringify(message)) as AgentSessionMessage
  if (copy.role === 'assistant' && Array.isArray(copy.content)) {
    copy.content = copy.content
      .filter((part) => !isRecord(part) || part.type !== 'thinking')
      .map((part) => redactAiAgentSensitiveValue(part)) as AgentContentPart[]
  } else if (copy.role === 'toolResult' && Array.isArray(copy.content)) {
    if ('details' in copy) copy.details = redactAiAgentSensitiveValue(copy.details)
    if ('structuredContent' in copy)
      copy.structuredContent = redactAiAgentSensitiveValue(copy.structuredContent)
    copy.content = copy.content.map((part) => {
      if (isRecord(part) && part.type === 'text' && typeof part.text === 'string') {
        return { ...part, text: redactToolText(part.text) }
      }
      return redactAiAgentSensitiveValue(part)
    }) as AgentContentPart[]
  } else if (copy.role === 'user' && Array.isArray(copy.content)) {
    copy.content = copy.content.filter((part) => !isRecord(part) || part.type !== 'image')
  }
  return copy
}

export function restoreAgentSessionState(value: unknown): AgentSessionState {
  const rawMessages = isRecord(value) && value.version === 1 ? value.messages : undefined
  const messages = Array.isArray(rawMessages) ? rawMessages.filter(isSessionMessage) : []
  const summary =
    isRecord(value) && value.version === 1 && typeof value.summary === 'string'
      ? value.summary
      : undefined
  return { version: 1, messages, ...(summary ? { summary } : {}) }
}

export function upsertAgentToolResult(
  value: unknown,
  input: {
    assistantMessageId: number
    toolCallId: string
    toolName: string
    text: string
    isError: boolean
  }
) {
  const state = restoreAgentSessionState(value)
  const result = copySafeMessage({
    role: 'toolResult',
    toolCallId: input.toolCallId,
    toolName: input.toolName,
    content: [{ type: 'text', text: input.text }],
    isError: input.isError,
    timestamp: Date.now(),
    sourceMessageId: input.assistantMessageId,
  })
  const existingIndex = state.messages.findIndex(
    (message) => message.role === 'toolResult' && message.toolCallId === input.toolCallId
  )
  if (existingIndex >= 0) state.messages[existingIndex] = result
  else state.messages.push(result)
  return state
}

export function createFinalResponseState(value: unknown, userMessageId: number) {
  const state = restoreAgentSessionState(value)
  const userIndex = state.messages.findLastIndex(
    (message) => message.role === 'user' && message.sourceMessageId === userMessageId
  )
  if (userIndex < 0) return state

  const finalDraftIndex = state.messages.findLastIndex(
    (message, index) =>
      index > userIndex &&
      message.role === 'assistant' &&
      !(
        Array.isArray(message.content) &&
        message.content.some((part) => isRecord(part) && part.type === 'toolCall')
      )
  )
  if (finalDraftIndex >= 0) state.messages.splice(finalDraftIndex, 1)
  state.messages.splice(userIndex, 1)
  for (const message of state.messages) {
    if (message.role === 'user' && Array.isArray(message.content)) {
      message.content = message.content.filter((part) => !isRecord(part) || part.type !== 'image')
    }
  }
  return state
}

export function snapshotAgentSessionState(value: AgentSessionState, assistantMessageId: number) {
  const state = restoreAgentSessionState(value)
  const messages: AgentSessionMessage[] = []
  for (const message of state.messages) {
    const copy = copySafeMessage(message)
    if (!Number.isSafeInteger(copy.sourceMessageId) || (copy.sourceMessageId ?? 0) <= 0) {
      if (copy.role === 'user') continue
      copy.sourceMessageId = assistantMessageId
    }
    messages.push(copy)
  }
  return { ...state, messages }
}
