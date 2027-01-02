import type {
  AiChatConfirmation,
  AiChatConversationSummary,
  AiChatMessage,
  AiChatStreamEvent,
} from '@api-starter-kit/ai-chat-contract'
import { ApiError, apiFetchRaw, apiRequest } from '@api-starter-kit/api-client/api'
import { readItem } from '@api-starter-kit/api-client/api-types'
import { readSseEvents } from '@api-starter-kit/api-client/sse'
import { tuyau, tuyauAuthHeaders, unwrapTuyau } from '@api-starter-kit/api-client/tuyau'

export type {
  AiChatAgentActivity,
  AiChatAgentActivityDetail,
  AiChatCitation,
  AiChatConfirmation,
  AiChatConversationSummary,
  AiChatCredentialDisclosure,
  AiChatMessage,
  AiChatPendingConfirmation,
  AiChatPlanStep,
  AiChatRole,
  AiChatRunMeta,
  AiChatRunPhase,
  AiChatRunUsage,
  AiChatStreamEvent,
  AiChatStreamEventMap,
  AiChatTimelineItem,
} from '@api-starter-kit/ai-chat-contract'

export interface AiChatPaginationMeta {
  currentPage: number
  perPage: number
  lastPage: number
  total: number
}

export interface AiChatConversationPage {
  items: AiChatConversationSummary[]
  meta: AiChatPaginationMeta
}

export interface AiChatConversation extends AiChatConversationSummary {
  messages: AiChatMessage[]
  messagesMeta?: AiChatPaginationMeta
  confirmations?: AiChatConfirmation[]
}

export interface AiChatDeleteResult {
  id: number
  deleted: boolean
}

export interface AiChatPageContext {
  route: string
  title: string
}

export interface AiChatSkill {
  code: string
  name: string
  description: string
}

export interface AiChatSkillPage {
  items: AiChatSkill[]
  meta: AiChatPaginationMeta
}

export interface AiChatStreamOptions {
  signal?: AbortSignal
  context?: AiChatPageContext
  timeZone?: string
  regenerateAssistantMessageId?: number
  image?: File
  pdf?: File
}

// The backend limits a complete AI run to five minutes at most. Keep a small
// client-side grace period so a proxy or a broken SSE connection cannot leave
// the assistant in its loading state indefinitely.
const AI_STREAM_TIMEOUT_MS = 305_000

export interface AiChatUsageModel {
  modelId: string
  providerId: string
  inputTokens: number
  outputTokens: number
  cacheReadTokens: number
  cacheWriteTokens: number
  totalTokens: number
  modelCalls: number
  estimatedCostUsd: number | null
  priced: boolean
}

export interface AiChatUsageSummary {
  period: 'current_month'
  periodStart: string
  periodEnd: string
  inputTokens: number
  outputTokens: number
  cacheReadTokens: number
  cacheWriteTokens: number
  totalTokens: number
  modelCalls: number
  estimatedCostUsd: number | null
  pricingSource: 'models.dev' | 'mixed' | 'unavailable'
  unpricedModelCount: number
  models: AiChatUsageModel[]
}

export class AiChatStreamIncompleteError extends Error {
  constructor() {
    super('AI stream ended before a terminal event')
    this.name = 'AiChatStreamIncompleteError'
  }
}

export async function listAiChatConversations(token: string | null, page = 1) {
  const response = await unwrapTuyau(
    tuyau.api.aiChat.index({ query: { page, limit: 20 }, headers: tuyauAuthHeaders(token) })
  )
  return readItem(response as unknown as AiChatConversationPage)
}

export async function getAiChatUsage(token: string | null) {
  const response = await unwrapTuyau(
    tuyau.api.aiChatSupport.usage({ headers: tuyauAuthHeaders(token) })
  )
  return readItem(response as unknown as AiChatUsageSummary)
}

export async function listAiChatSkills(token: string | null, search: string, signal?: AbortSignal) {
  const response = await unwrapTuyau(
    tuyau.api.aiChatSupport.skills({
      query: { page: 1, limit: 100, search },
      headers: tuyauAuthHeaders(token),
      signal,
    })
  )
  return readItem(response as unknown as AiChatSkillPage)
}

export async function createAiChatConversation(token: string | null) {
  const response = await unwrapTuyau(
    tuyau.api.aiChat.store({ body: {}, headers: tuyauAuthHeaders(token) })
  )
  return readItem(response as unknown as AiChatConversation)
}

export async function getAiChatConversation(
  token: string | null,
  id: number,
  page = 1,
  signal?: AbortSignal
) {
  const response = await unwrapTuyau(
    tuyau.api.aiChat.show({
      params: { id },
      query: { page, limit: 50 },
      headers: tuyauAuthHeaders(token),
      signal,
    })
  )
  return readItem(response as unknown as AiChatConversation)
}

export async function updateAiChatConversationApprovalMode(
  token: string | null,
  id: number,
  approvalMode: AiChatConversationSummary['approvalMode']
) {
  const response = await unwrapTuyau(
    tuyau.api.aiChat.updateApprovalMode({
      params: { id },
      body: { approvalMode },
      headers: tuyauAuthHeaders(token),
    })
  )
  return readItem(response as unknown as AiChatConversationSummary)
}

export async function stopAiChatConversation(token: string | null, id: number) {
  const response = await unwrapTuyau(
    tuyau.api.aiChatMessages.stopMessage({
      params: { id },
      body: { id },
      headers: tuyauAuthHeaders(token),
    })
  )
  return readItem(response as unknown as { data: { stopped: boolean } }).stopped
}

export async function transcribeAiChatAudio(
  token: string | null,
  audio: Blob,
  fileName: string,
  signal?: AbortSignal
) {
  const body = new FormData()
  body.append('audio', audio, fileName)
  const response = await apiRequest<{ data: { text: string } }>(
    tuyau.urlFor('ai_chat_support.transcribe'),
    { signal, token, method: 'POST', body }
  )
  return readItem(response).text
}

export async function generateAiChatSpeech(
  token: string | null,
  messageId: number,
  signal?: AbortSignal
) {
  const response = await apiFetchRaw('/api/v1/ai-chat/speech', {
    method: 'POST',
    token,
    accept: 'audio/mpeg, application/json',
    body: JSON.stringify({ messageId }),
    signal,
    fallbackErrorMessage: 'Unable to generate speech',
  })
  return response.blob()
}

async function streamAiChatRequest(
  token: string | null,
  path: string,
  init: RequestInit,
  onEvent: (event: AiChatStreamEvent) => void,
  signal?: AbortSignal
) {
  const requestController = new AbortController()
  const abortFromCaller = () => requestController.abort(signal?.reason)
  const timeout = setTimeout(() => {
    requestController.abort(new DOMException('AI response timed out', 'TimeoutError'))
  }, AI_STREAM_TIMEOUT_MS)

  if (signal?.aborted) {
    abortFromCaller()
  } else {
    signal?.addEventListener('abort', abortFromCaller, { once: true })
  }

  try {
    const response = await apiFetchRaw(path, {
      ...init,
      token,
      accept: 'text/event-stream',
      signal: requestController.signal,
      fallbackErrorMessage: 'AI request failed',
    })

    if (!response.body) {
      throw new ApiError('AI request failed', response.status)
    }

    let receivedTerminalEvent = false
    await readSseEvents(response.body, (event, data) => {
      let parsed: Record<string, unknown>
      try {
        const value: unknown = JSON.parse(data)
        if (!value || typeof value !== 'object' || Array.isArray(value)) {
          if (event === 'error') {
            receivedTerminalEvent = true
            onEvent({
              type: 'error',
              message: 'AI request failed',
            } as AiChatStreamEvent)
          }
          return
        }
        parsed = value as Record<string, unknown>
      } catch (error) {
        console.warn('[ai-chat] Ignoring malformed SSE event payload', { event, error })
        if (event === 'error') {
          receivedTerminalEvent = true
          onEvent({
            type: 'error',
            message: 'AI request failed',
          } as AiChatStreamEvent)
        }
        return
      }
      receivedTerminalEvent ||= event === 'done' || event === 'error'
      if (event === 'error') {
        const message =
          typeof parsed.message === 'string' && parsed.message.trim()
            ? parsed.message.trim()
            : 'AI request failed'
        onEvent({ ...parsed, type: 'error', message } as AiChatStreamEvent)
        return
      }
      onEvent({ ...parsed, type: event } as AiChatStreamEvent)
    })
    if (!receivedTerminalEvent) throw new AiChatStreamIncompleteError()
  } finally {
    clearTimeout(timeout)
    signal?.removeEventListener('abort', abortFromCaller)
  }
}

export function streamAiChatMessage(
  token: string | null,
  id: number,
  content: string,
  onEvent: (event: AiChatStreamEvent) => void,
  options: AiChatStreamOptions = {}
) {
  const body = options.image || options.pdf ? new FormData() : undefined
  if (body) {
    if (content.trim()) body.append('content', content)
    if (options.image) body.append('image', options.image)
    if (options.pdf) {
      body.append('pdf', options.pdf)
      body.append('pdfMineruConsent', 'true')
    }
    if (options.context) {
      body.append('contextRoute', options.context.route)
      body.append('contextTitle', options.context.title)
    }
    if (options.timeZone) body.append('timeZone', options.timeZone)
    if (options.regenerateAssistantMessageId) {
      body.append('regenerateAssistantMessageId', String(options.regenerateAssistantMessageId))
    }
  }

  return streamAiChatRequest(
    token,
    `/api/v1/ai-chat/conversations/${id}/messages`,
    {
      method: 'POST',
      body:
        body ??
        JSON.stringify({
          ...(content.trim() ? { content } : {}),
          context: options.context,
          ...(options.timeZone ? { timeZone: options.timeZone } : {}),
          regenerateAssistantMessageId: options.regenerateAssistantMessageId,
        }),
    },
    onEvent,
    options.signal
  )
}

export async function getAiChatMessageImage(
  token: string | null,
  conversationId: number,
  messageId: number,
  signal?: AbortSignal
) {
  const response = await apiFetchRaw(
    `/api/v1/ai-chat/conversations/${conversationId}/messages/${messageId}/image`,
    {
      token,
      signal,
      fallbackErrorMessage: 'Unable to load image attachment',
    }
  )
  return response.blob()
}

export function streamAiAgentActionConfirmation(
  token: string | null,
  conversationId: number,
  confirmationId: number,
  onEvent: (event: AiChatStreamEvent) => void,
  signal?: AbortSignal,
  timeZone?: string,
  autoApprove = false
) {
  return streamAiChatRequest(
    token,
    `/api/v1/ai-chat/conversations/${conversationId}/confirmations/${confirmationId}/confirm/stream`,
    {
      method: 'POST',
      body: JSON.stringify({
        ...(timeZone ? { timeZone } : {}),
        ...(autoApprove ? { autoApprove } : {}),
      }),
    },
    onEvent,
    signal
  )
}

export function streamAiAgentActionCancellation(
  token: string | null,
  conversationId: number,
  confirmationId: number,
  onEvent: (event: AiChatStreamEvent) => void,
  signal?: AbortSignal,
  timeZone?: string
) {
  return streamAiChatRequest(
    token,
    `/api/v1/ai-chat/conversations/${conversationId}/confirmations/${confirmationId}/cancel/stream`,
    { method: 'POST', body: JSON.stringify(timeZone ? { timeZone } : {}) },
    onEvent,
    signal
  )
}

export type AiChatQueueMode = 'steer' | 'followUp'

export async function queueAiChatMessage(
  token: string | null,
  id: number,
  content: string,
  mode: AiChatQueueMode
) {
  const path =
    mode === 'steer'
      ? tuyau.urlFor('ai_chat_messages.steer', { id })
      : tuyau.urlFor('ai_chat_messages.follow_up', { id })
  const response = await apiRequest<{
    queued: boolean
    mode: string
    agentRunId: string
    message: AiChatMessage
  }>(path, {
    token,
    method: 'POST',
    body: JSON.stringify({ content }),
  })
  return readItem(response)
}

export async function deleteAiChatConversation(token: string | null, id: number) {
  const response = await unwrapTuyau(
    tuyau.api.aiChat.destroy({ params: { id }, headers: tuyauAuthHeaders(token) })
  )
  return readItem(response as unknown as AiChatDeleteResult)
}

export type AiUserMemoryCategory = 'preference' | 'context' | 'glossary'

export interface AiUserMemoryItem {
  id: number
  category: AiUserMemoryCategory
  content: string
  enabled: boolean
  createdAt: string | null
  updatedAt: string | null
}

export async function listAiUserMemories(token: string | null) {
  const response = await apiRequest<AiUserMemoryItem[]>('/api/v1/ai-chat/memories', { token })
  return readItem(response)
}

export async function createAiUserMemory(
  token: string | null,
  input: { category?: AiUserMemoryCategory; content: string; enabled?: boolean }
) {
  const response = await apiRequest<AiUserMemoryItem>('/api/v1/ai-chat/memories', {
    token,
    method: 'POST',
    body: JSON.stringify(input),
  })
  return readItem(response)
}

export async function updateAiUserMemory(
  token: string | null,
  id: number,
  input: { category?: AiUserMemoryCategory; content?: string; enabled?: boolean }
) {
  const response = await apiRequest<AiUserMemoryItem>(`/api/v1/ai-chat/memories/${id}`, {
    token,
    method: 'PATCH',
    body: JSON.stringify(input),
  })
  return readItem(response)
}

export async function deleteAiUserMemory(token: string | null, id: number) {
  const response = await apiRequest<AiChatDeleteResult>(`/api/v1/ai-chat/memories/${id}`, {
    token,
    method: 'DELETE',
  })
  return readItem(response)
}
