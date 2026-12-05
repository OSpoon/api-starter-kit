import type { AiChatMessage, AiChatTimelineItem } from './api'

type AiChatMessageContent = {
  content: string
  image?: unknown
  pdf?: unknown
  localImageFile?: unknown
}

export function hasAiChatMessageContent(message: AiChatMessageContent) {
  return Boolean(message.content.trim() || message.image || message.pdf || message.localImageFile)
}

export function hasAiChatConversationContent(messages: AiChatMessageContent[]) {
  return messages.some(hasAiChatMessageContent)
}

export function hasAiChatAssistantFailure(message: {
  role: 'assistant' | 'user'
  status?: string
  activity?: { state?: string }
  timeline?: AiChatTimelineItem[]
}) {
  return (
    message.role === 'assistant' &&
    (message.status === 'error' ||
      message.activity?.state === 'error' ||
      message.timeline?.some(
        (item) =>
          (item.kind === 'tool' || item.kind === 'run' || item.kind === 'phase') &&
          item.state === 'error'
      ))
  )
}

export function mergeAiChatMessages(...groups: AiChatMessage[][]) {
  const unique = new Map<number, AiChatMessage>()
  for (const message of groups.flat()) unique.set(message.id, message)
  return [...unique.values()].sort(
    (a, b) => (a.createdAt ?? '').localeCompare(b.createdAt ?? '') || a.id - b.id
  )
}
