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
  ttsReferenceText: string
  embeddingApiKey: string
  embeddingBaseUrl: string
  embeddingModel: string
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
      (draft.ttsReferenceText?.trim() ?? '') !== savedTtsReferenceText
    ),
    embedding: Boolean(
      draft.embeddingApiKey ||
      draft.embeddingBaseUrl !== (saved.embedding.baseUrl ?? '') ||
      draft.embeddingModel !== saved.embedding.model
    ),
  }

  return service ? changes[service] : Object.values(changes).some(Boolean)
}

export function buildLlmConfigurationUpdate(
  draft: Partial<LlmConfigurationDraft>,
  saved: LlmConfiguration,
  service: LlmServiceName
): UpdateLlmConfigurationInput {
  return {
    chatApiKey: service === 'chat' ? draft.chatApiKey || undefined : undefined,
    chatBaseUrl:
      service === 'chat'
        ? (draft.chatBaseUrl ?? saved.chat.baseUrl ?? '') || null
        : saved.chat.baseUrl,
    chatModel: service === 'chat' ? (draft.chatModel ?? saved.chat.model) : saved.chat.model,
    chatContextWindow:
      service === 'chat' ? Number(draft.chatContextWindow) : saved.chat.contextWindow,
    chatMaxTokens: service === 'chat' ? Number(draft.chatMaxTokens) : saved.chat.maxTokens,
    chatReasoningLevel:
      service === 'chat'
        ? (draft.chatReasoningLevel ?? saved.chat.reasoningLevel)
        : saved.chat.reasoningLevel,
    asrApiKey: service === 'asr' ? draft.asrApiKey || undefined : undefined,
    asrBaseUrl:
      service === 'asr' ? (draft.asrBaseUrl ?? saved.asr.baseUrl ?? '') : (saved.asr.baseUrl ?? ''),
    asrModel: service === 'asr' ? (draft.asrModel ?? saved.asr.model) : saved.asr.model,
    embeddingApiKey: service === 'embedding' ? draft.embeddingApiKey || undefined : undefined,
    embeddingBaseUrl:
      service === 'embedding'
        ? (draft.embeddingBaseUrl ?? saved.embedding.baseUrl ?? '')
        : (saved.embedding.baseUrl ?? ''),
    embeddingModel:
      service === 'embedding'
        ? (draft.embeddingModel ?? saved.embedding.model)
        : saved.embedding.model,
    embeddingDimensions: 1024,
  }
}

export function convertModelTokenAmount(amount: number, unit: 'k' | 'm' | 'b' | 't') {
  const tokens = Math.round(
    amount * { k: 1_000, m: 1_000_000, b: 1_000_000_000, t: 1_000_000_000_000 }[unit]
  )
  return Number.isSafeInteger(tokens) ? tokens : null
}
