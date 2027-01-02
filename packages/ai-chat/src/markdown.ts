export {
  hasAiChatAttachmentImage,
  resolveAiChatImageMarkdown,
} from '@api-starter-kit/ai-chat-contract/attachment-image'

const actionMarkerPattern = /\[\[action:([A-Za-z0-9_-]+)\]\]/g

export function stripAiChatActionMarkers(content: string) {
  return content.replace(actionMarkerPattern, '').trim()
}

export type AiChatMarkdownMessage = {
  role: 'user' | 'assistant'
  content: string
}

export function formatAiChatMessagesAsMarkdown(
  messages: AiChatMarkdownMessage[],
  labels: { conversation: string; user: string; assistant: string }
) {
  return [
    `# ${labels.conversation}`,
    ...messages.flatMap((message) => [
      `## ${message.role === 'user' ? labels.user : labels.assistant}`,
      message.content.trim(),
    ]),
  ].join('\n\n')
}
