import type { LlmConfiguration, LlmServiceName, UpdateLlmConfigurationInput } from './api'

export type LlmConfigurationDraft = {
  chatApiKey: string
  chatBaseUrl: string
  chatModel: string
  chatContextWindow: number
  chatMaxTokens: number
  chatReasoningLevel: LlmConfiguration['chat']['reasoningLevel']
  asrApiKey: string
  asrBaseUrl: string
  asrModel: string
  ttsApiKey: string
  ttsBaseUrl: string
  ttsModel: string
  ttsCloning: boolean
  ttsVoice: string
  ttsReferenceText: string
  embeddingApiKey: string
  embeddingBaseUrl: string
  embeddingModel: string
  embeddingDimensions: number
}

export function hasUnsavedLlmConfiguration(
  draft: Partial<LlmConfigurationDraft>,
  saved: LlmConfiguration | null,
  service?: LlmServiceName,
  savedTtsReferenceText = ''
) {
  if (!saved) return true

  const changes: Record<LlmServiceName, boolean> = {
    chat: Boolean(
      draft.chatApiKey ||
      draft.chatBaseUrl !== (saved.chat.baseUrl ?? '') ||
      draft.chatModel !== saved.chat.model ||
      draft.chatContextWindow !== saved.chat.contextWindow ||
      draft.chatMaxTokens !== saved.chat.maxTokens ||
      draft.chatReasoningLevel !== saved.chat.reasoningLevel
    ),
    asr: Boolean(
      draft.asrApiKey ||
      draft.asrBaseUrl !== (saved.asr.baseUrl ?? '') ||
      draft.asrModel !== saved.asr.model
    ),
    tts: Boolean(
      draft.ttsApiKey ||
      draft.ttsBaseUrl !== (saved.tts.baseUrl ?? '') ||
      draft.ttsModel !== saved.tts.model ||
      Boolean(draft.ttsCloning) !== Boolean(saved.tts.cloning) ||
      (draft.ttsVoice?.trim() ?? '') !== (saved.tts.voice ?? '') ||
      (draft.ttsReferenceText?.trim() ?? '') !== savedTtsReferenceText
    ),
    embedding: Boolean(
      draft.embeddingApiKey ||
      draft.embeddingBaseUrl !== (saved.embedding.baseUrl ?? '') ||
      draft.embeddingModel !== saved.embedding.model ||
      Number(draft.embeddingDimensions) !== saved.embedding.dimensions
    ),
  }

  return service ? changes[service] : Object.values(changes).some(Boolean)
}

export function buildLlmConfigurationUpdate(
  draft: Partial<LlmConfigurationDraft>,
  saved: LlmConfiguration,
  service: Exclude<LlmServiceName, 'tts'>
): UpdateLlmConfigurationInput {
  switch (service) {
    case 'chat':
      return {
        service,
        chatApiKey: draft.chatApiKey || undefined,
        chatBaseUrl: (draft.chatBaseUrl ?? saved.chat.baseUrl ?? '') || null,
        chatModel: draft.chatModel ?? saved.chat.model,
        chatContextWindow: Number(draft.chatContextWindow),
        chatMaxTokens: Number(draft.chatMaxTokens),
        chatReasoningLevel: draft.chatReasoningLevel ?? saved.chat.reasoningLevel,
      }
    case 'asr':
      return {
        service,
        asrApiKey: draft.asrApiKey || undefined,
        asrBaseUrl: (draft.asrBaseUrl ?? saved.asr.baseUrl ?? '') || null,
        asrModel: draft.asrModel ?? saved.asr.model,
      }
    case 'embedding':
      return {
        service,
        embeddingApiKey: draft.embeddingApiKey || undefined,
        embeddingBaseUrl: (draft.embeddingBaseUrl ?? saved.embedding.baseUrl ?? '') || null,
        embeddingModel: draft.embeddingModel ?? saved.embedding.model,
        embeddingDimensions: Number(draft.embeddingDimensions ?? saved.embedding.dimensions),
      }
  }
}

export function convertModelTokenAmount(amount: number, unit: 'k' | 'm' | 'b' | 't') {
  const tokens = Math.round(
    amount * { k: 1_000, m: 1_000_000, b: 1_000_000_000, t: 1_000_000_000_000 }[unit]
  )
  return Number.isSafeInteger(tokens) ? tokens : null
}
