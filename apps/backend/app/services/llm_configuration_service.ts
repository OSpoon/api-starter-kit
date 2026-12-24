import encryption from '@adonisjs/core/services/encryption'
import db from '@adonisjs/lucid/services/db'

import type { AiAgentThinkingLevel } from '#ai/core/ai_agent_config'
import LlmConfiguration from '#models/llm_configuration'
import { reconfigureEmbeddingVectorColumns } from '#services/postgres_knowledge_provider'

export const LLM_REQUEST_TIMEOUT_MS = 180_000

type LlmConfigInput =
  | {
      service: 'chat'
      chatApiKey?: string | null
      chatBaseUrl?: string | null
      chatModel: string
      chatContextWindow: number
      chatMaxTokens: number
      chatReasoningLevel?: AiAgentThinkingLevel
    }
  | {
      service: 'asr'
      asrApiKey?: string | null
      asrBaseUrl?: string | null
      asrModel: string
    }
  | {
      service: 'embedding'
      embeddingApiKey?: string | null
      embeddingBaseUrl?: string | null
      embeddingModel?: string | null
      embeddingDimensions: number
    }

function encryptSecret(value?: string | null) {
  return value?.trim() ? encryption.encrypt(value.trim()) : null
}

function decryptSecret(value?: string | null) {
  return value ? encryption.decrypt<string>(value) : null
}

export async function getLlmConfiguration() {
  const existing = await LlmConfiguration.find(1)
  if (existing) return existing
  return LlmConfiguration.create({
    id: 1,
    chatModel: '',
    chatContextWindow: 128000,
    chatMaxTokens: 16384,
    chatReasoningLevel: 'medium',
    asrModel: '',
    ttsBaseUrl: null,
    ttsModel: '',
    embeddingModel: null,
    embeddingDimensions: 1024,
  })
}

export async function getTtsReferenceAudio() {
  const config = await getLlmConfiguration()
  const audioBase64 = decryptSecret(config.ttsReferenceAudio)
  const extension = config.ttsReferenceAudioExtension
  if (!audioBase64 || !extension) return null
  return { audio: Buffer.from(audioBase64, 'base64'), extension }
}

export async function readRuntimeLlmConfiguration() {
  const config = await getLlmConfiguration()
  return {
    chat: {
      api: 'openai-completions' as const,
      apiKey: decryptSecret(config.chatApiKey) ?? 'no-key',
      providerId: 'api-starter-openai',
      baseURL: config.chatBaseUrl,
      model: config.chatModel,
      contextWindow: Number(config.chatContextWindow),
      maxTokens: Number(config.chatMaxTokens),
      reasoningLevel: config.chatReasoningLevel,
    },
    asr: {
      apiKey: decryptSecret(config.asrApiKey),
      baseURL: config.asrBaseUrl,
      model: config.asrModel,
    },
    tts: {
      apiKey: decryptSecret(config.ttsApiKey),
      baseURL: config.ttsBaseUrl,
      model: config.ttsModel,
      referenceAudio: decryptSecret(config.ttsReferenceAudio),
      referenceAudioExtension: config.ttsReferenceAudioExtension,
      referenceText: decryptSecret(config.ttsReferenceText),
    },
    embedding: {
      apiKey: decryptSecret(config.embeddingApiKey) ?? decryptSecret(config.chatApiKey) ?? 'no-key',
      baseURL: config.embeddingBaseUrl ?? config.chatBaseUrl,
      model: config.embeddingModel ?? '',
      dimensions: Number(config.embeddingDimensions || 1024),
    },
  }
}

export async function updateLlmConfiguration(input: LlmConfigInput) {
  const config = await getLlmConfiguration()
  if (input.service === 'chat') {
    if (input.chatBaseUrl !== undefined) config.chatBaseUrl = input.chatBaseUrl?.trim() || null
    config.chatModel = input.chatModel.trim()
    config.chatContextWindow = input.chatContextWindow
    config.chatMaxTokens = input.chatMaxTokens
    if (input.chatReasoningLevel !== undefined) config.chatReasoningLevel = input.chatReasoningLevel
    if (input.chatApiKey?.trim()) config.chatApiKey = encryptSecret(input.chatApiKey)
  } else if (input.service === 'asr') {
    if (input.asrBaseUrl !== undefined) config.asrBaseUrl = input.asrBaseUrl?.trim() || null
    config.asrModel = input.asrModel.trim()
    if (input.asrApiKey?.trim()) config.asrApiKey = encryptSecret(input.asrApiKey)
  } else {
    const previousDimensions = Number(config.embeddingDimensions || 1024)
    const nextDimensions = Number(input.embeddingDimensions)
    if (input.embeddingBaseUrl !== undefined) {
      config.embeddingBaseUrl = input.embeddingBaseUrl?.trim() || null
    }
    if (input.embeddingModel !== undefined) {
      config.embeddingModel = input.embeddingModel?.trim() || null
    }
    config.embeddingDimensions = nextDimensions
    if (input.embeddingApiKey?.trim()) {
      config.embeddingApiKey = encryptSecret(input.embeddingApiKey)
    }
    if (nextDimensions !== previousDimensions) {
      await db.transaction(async (trx) => {
        config.useTransaction(trx)
        await config.save()
        await reconfigureEmbeddingVectorColumns(nextDimensions, trx)
      })
      return config
    }
  }
  await config.save()
  return config
}

export async function updateTtsConfiguration(input: {
  apiKey?: string | null
  baseUrl?: string | null
  model: string
  referenceAudio?: { data: Buffer; extension: string }
  referenceText?: string | null
}) {
  const config = await getLlmConfiguration()
  config.ttsBaseUrl = input.baseUrl?.trim() || null
  config.ttsModel = input.model.trim()
  if (input.apiKey?.trim()) config.ttsApiKey = encryptSecret(input.apiKey)
  if (input.referenceAudio) {
    config.ttsReferenceAudio = encryption.encrypt(input.referenceAudio.data.toString('base64'))
    config.ttsReferenceAudioExtension = input.referenceAudio.extension
  }
  if (input.referenceText?.trim()) config.ttsReferenceText = encryptSecret(input.referenceText)
  await config.save()
  return config
}

export function serializeLlmConfiguration(config: LlmConfiguration) {
  return {
    chat: {
      baseUrl: config.chatBaseUrl,
      model: config.chatModel,
      contextWindow: Number(config.chatContextWindow),
      maxTokens: Number(config.chatMaxTokens),
      reasoningLevel: config.chatReasoningLevel,
      apiKeyConfigured: Boolean(config.chatApiKey),
    },
    asr: {
      baseUrl: config.asrBaseUrl,
      model: config.asrModel,
      apiKeyConfigured: Boolean(config.asrApiKey),
    },
    tts: {
      baseUrl: config.ttsBaseUrl,
      model: config.ttsModel,
      referenceAudioConfigured: Boolean(config.ttsReferenceAudio),
      referenceTextConfigured: Boolean(config.ttsReferenceText),
      referenceText: decryptSecret(config.ttsReferenceText),
      apiKeyConfigured: Boolean(config.ttsApiKey),
    },
    embedding: {
      baseUrl: config.embeddingBaseUrl,
      model: config.embeddingModel ?? '',
      dimensions: Number(config.embeddingDimensions || 1024),
      apiKeyConfigured: Boolean(config.embeddingApiKey || config.chatApiKey),
    },
    updatedAt: config.updatedAt.toISO(),
  }
}

export async function getEmbeddingReindexStatus(embeddingModel: string | null) {
  const model = embeddingModel?.trim() || null
  const result = await db
    .rawQuery(
      `SELECT COUNT(DISTINCT d.id)::int AS stale_count
       FROM knowledge_documents d
       WHERE d.catalog_embedding IS NULL
          OR d.catalog_embedding_model IS DISTINCT FROM ?
          OR EXISTS (
            SELECT 1 FROM knowledge_chunks c
            WHERE c.document_id = d.id AND c.embedding_model IS DISTINCT FROM ?
          )`,
      [model, model]
    )
    .exec()
  const staleDocumentCount = Number(
    (result as { rows: Array<{ stale_count: number | string }> }).rows?.[0]?.stale_count ?? 0
  )
  return {
    reindexRequired: staleDocumentCount > 0,
    staleDocumentCount,
  }
}

export async function serializeLlmConfigurationWithStatus(config: LlmConfiguration) {
  const serialized = serializeLlmConfiguration(config)
  const reindexStatus = await getEmbeddingReindexStatus(config.embeddingModel)
  return {
    ...serialized,
    embedding: {
      ...serialized.embedding,
      ...reindexStatus,
    },
  }
}
