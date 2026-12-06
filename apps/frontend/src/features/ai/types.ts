import type { AiMessageContentStatus } from '@/components/ai-chat/AiMessageContent.vue'

import type { AiChatCitation, AiChatTimelineItem } from './api'

export type DisplayAiChatMessage = {
  id?: string | number
  conversationId?: number
  role: 'user' | 'assistant'
  content: string
  image?: { mimeType: string }
  pdf?: { name: string }
  localImageFile?: File
  candidateContent?: string
  candidateCallId?: string
  status?: AiMessageContentStatus
  citations?: AiChatCitation[]
  timeline?: AiChatTimelineItem[]
}

export type LocalAiChatMessage = DisplayAiChatMessage & { id: string | number }
