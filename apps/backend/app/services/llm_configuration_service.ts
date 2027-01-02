import encryption from '@adonisjs/core/services/encryption'
import db from '@adonisjs/lucid/services/db'

import type { AiAgentThinkingLevel } from '#ai/core/ai_agent_config'
import LlmConfiguration from '#models/llm_configuration'
import { isSameOrigin } from '#security/outbound_url_guard'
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
  | {
      service: 'lightweight'
      lightweightApiKey?: string | null
      lightweightBaseUrl?: string | null
      lightweightModel?: string | null
    }
  | {
      service: 'rerank'
      rerankApiKey?: string | null
      rerankBaseUrl?: string | null
      rerankModel?: string | null
    }
  | {
      service: 'quota'
      monthlyUserTokenLimit?: number | null
      monthlyUserBudgetUsd?: number | null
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

export async function readAsrConfiguration() {
  const config = await getLlmConfiguration()
  return {
    apiKey: decryptSecret(config.asrApiKey),
    baseURL: config.asrBaseUrl,
    model: config.asrModel,
  }
}

export async function readTtsConfiguration() {
  // Read the voice, transcript and matching recording in one snapshot.
  const config = await LlmConfiguration.query()
    .leftJoin(
      'tts_reference_audio as recording',
      'recording.configuration_id',
      'llm_configurations.id'
    )
    .select(
      'llm_configurations.*',
      db.raw('CASE WHEN tts_cloning THEN recording.ciphertext END AS audio')
    )
    .where('llm_configurations.id', 1)
    .firstOrFail()
  return {
    apiKey: decryptSecret(config.ttsApiKey),
    baseURL: config.ttsBaseUrl,
    model: config.ttsModel,
    voice: config.ttsVoice,
    cloning: config.ttsCloning,
    referenceAudio: decryptSecret(config.$extras.audio),
    referenceAudioExtension: config.ttsReferenceAudioExtension,
    referenceText: config.ttsCloning ? decryptSecret(config.ttsReferenceText) : null,
  }
}

export async function getTtsReferenceAudio() {
  const row = await db
    .from('tts_reference_audio')
    .join('llm_configurations', 'llm_configurations.id', 'tts_reference_audio.configuration_id')
    .where('configuration_id', 1)
    .select('ciphertext', 'tts_reference_audio_extension')
    .first()
  const audio = decryptSecret(row?.ciphertext)
  if (!audio || !row?.tts_reference_audio_extension) return null
  return {
    audio: Buffer.from(audio, 'base64'),
    extension: String(row.tts_reference_audio_extension),
  }
}

function canFallbackChatApiKey(
  serviceBaseUrl: string | null | undefined,
  chatBaseUrl: string | null | undefined
) {
  return !serviceBaseUrl?.trim() || isSameOrigin(serviceBaseUrl, chatBaseUrl)
}

export async function readRuntimeLlmConfiguration() {
  const config = await getLlmConfiguration()
  const embeddingApiKey =
    decryptSecret(config.embeddingApiKey) ??
    (canFallbackChatApiKey(config.embeddingBaseUrl, config.chatBaseUrl)
      ? decryptSecret(config.chatApiKey)
      : null) ??
    'no-key'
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
    embedding: {
      apiKey: embeddingApiKey,
      baseURL: config.embeddingBaseUrl ?? config.chatBaseUrl,
      model: config.embeddingModel ?? '',
      dimensions: Number(config.embeddingDimensions || 1024),
    },
    lightweight: {
      apiKey: decryptSecret(config.lightweightApiKey) ?? undefined,
      baseURL: config.lightweightBaseUrl ?? null,
      model: config.lightweightModel ?? null,
    },
    rerank: {
      apiKey: decryptSecret(config.rerankApiKey) ?? undefined,
      url: config.rerankBaseUrl ?? null,
      model: config.rerankModel ?? null,
    },
    quota: {
      tokenLimit:
        config.monthlyUserTokenLimit !== null && config.monthlyUserTokenLimit !== undefined
          ? Number(config.monthlyUserTokenLimit)
          : null,
      costLimitUsd:
        config.monthlyUserBudgetUsd !== null && config.monthlyUserBudgetUsd !== undefined
          ? Number(config.monthlyUserBudgetUsd)
          : null,
    },
  }
}

export async function updateLlmConfiguration(input: LlmConfigInput) {
  const config = await getLlmConfiguration()
  if (input.service === 'chat') {
    if (input.chatBaseUrl !== undefined) {
      const next = input.chatBaseUrl?.trim() || null
      if (next !== config.chatBaseUrl) config.chatApiKey = null
      config.chatBaseUrl = next
    }
    config.chatModel = input.chatModel.trim()
    config.chatContextWindow = input.chatContextWindow
    config.chatMaxTokens = input.chatMaxTokens
    if (input.chatReasoningLevel !== undefined) config.chatReasoningLevel = input.chatReasoningLevel
    if (input.chatApiKey?.trim()) config.chatApiKey = encryptSecret(input.chatApiKey)
  } else if (input.service === 'asr') {
    if (input.asrBaseUrl !== undefined) {
      const next = input.asrBaseUrl?.trim() || null
      if (next !== config.asrBaseUrl) config.asrApiKey = null
      config.asrBaseUrl = next
    }
    config.asrModel = input.asrModel.trim()
    if (input.asrApiKey?.trim()) config.asrApiKey = encryptSecret(input.asrApiKey)
  } else if (input.service === 'lightweight') {
    if (input.lightweightBaseUrl !== undefined) {
      const next = input.lightweightBaseUrl?.trim() || null
      if (next !== config.lightweightBaseUrl) config.lightweightApiKey = null
      config.lightweightBaseUrl = next
    }
    if (input.lightweightModel !== undefined) {
      config.lightweightModel = input.lightweightModel?.trim() || null
    }
    if (input.lightweightApiKey === null) {
      config.lightweightApiKey = null
    } else if (input.lightweightApiKey?.trim()) {
      config.lightweightApiKey = encryptSecret(input.lightweightApiKey)
    }
  } else if (input.service === 'rerank') {
    if (input.rerankBaseUrl !== undefined) {
      const next = input.rerankBaseUrl?.trim() || null
      if (next !== config.rerankBaseUrl) config.rerankApiKey = null
      config.rerankBaseUrl = next
    }
    if (input.rerankModel !== undefined) {
      config.rerankModel = input.rerankModel?.trim() || null
    }
    if (input.rerankApiKey === null) {
      config.rerankApiKey = null
    } else if (input.rerankApiKey?.trim()) {
      config.rerankApiKey = encryptSecret(input.rerankApiKey)
    }
  } else if (input.service === 'quota') {
    if (input.monthlyUserTokenLimit !== undefined) {
      config.monthlyUserTokenLimit = input.monthlyUserTokenLimit
    }
    if (input.monthlyUserBudgetUsd !== undefined) {
      config.monthlyUserBudgetUsd =
        input.monthlyUserBudgetUsd === null ? null : input.monthlyUserBudgetUsd.toFixed(4)
    }
  } else if (input.service === 'embedding') {
    const previousDimensions = Number(config.embeddingDimensions || 1024)
    const nextDimensions = Number(input.embeddingDimensions)
    if (input.embeddingBaseUrl !== undefined) {
      const next = input.embeddingBaseUrl?.trim() || null
      if (next !== config.embeddingBaseUrl) config.embeddingApiKey = null
      config.embeddingBaseUrl = next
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
  cloning?: boolean
  voice?: string | null
  referenceAudio?: { data: Buffer; extension: string }
  referenceText?: string | null
}) {
  const config = await getLlmConfiguration()
  const next = input.baseUrl === undefined ? config.ttsBaseUrl : input.baseUrl?.trim() || null
  if (next !== config.ttsBaseUrl) config.ttsApiKey = null
  config.ttsBaseUrl = next
  config.ttsModel = input.model.trim()
  config.ttsCloning = input.cloning ?? Boolean(input.referenceAudio || input.referenceText)
  config.ttsVoice = config.ttsCloning ? null : input.voice?.trim() || null
  if (input.apiKey?.trim()) config.ttsApiKey = encryptSecret(input.apiKey)
  if (input.referenceAudio) {
    config.ttsReferenceAudioExtension = input.referenceAudio.extension
  }
  if (input.referenceText?.trim()) config.ttsReferenceText = encryptSecret(input.referenceText)
  await db.transaction(async (trx) => {
    config.useTransaction(trx)
    await config.save()
    if (input.referenceAudio) {
      const ciphertext = encryption.encrypt(input.referenceAudio.data.toString('base64'))
      await trx
        .table('tts_reference_audio')
        .insert({ configuration_id: config.id, ciphertext })
        .onConflict('configuration_id')
        .merge()
    }
  })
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
      voice: config.ttsVoice ?? null,
      cloning: config.ttsCloning,
      referenceAudioConfigured: Boolean(config.ttsReferenceAudioExtension),
      referenceTextConfigured: Boolean(config.ttsReferenceText),
      referenceText: decryptSecret(config.ttsReferenceText),
      apiKeyConfigured: Boolean(config.ttsApiKey),
    },
    embedding: {
      baseUrl: config.embeddingBaseUrl,
      model: config.embeddingModel ?? '',
      dimensions: Number(config.embeddingDimensions || 1024),
      apiKeyConfigured: Boolean(
        config.embeddingApiKey ||
        (canFallbackChatApiKey(config.embeddingBaseUrl, config.chatBaseUrl) && config.chatApiKey)
      ),
    },
    lightweight: {
      baseUrl: config.lightweightBaseUrl,
      model: config.lightweightModel ?? '',
      apiKeyConfigured: Boolean(config.lightweightApiKey),
    },
    rerank: {
      baseUrl: config.rerankBaseUrl,
      model: config.rerankModel ?? '',
      apiKeyConfigured: Boolean(config.rerankApiKey),
    },
    quota: {
      monthlyUserTokenLimit:
        config.monthlyUserTokenLimit !== null && config.monthlyUserTokenLimit !== undefined
          ? Number(config.monthlyUserTokenLimit)
          : null,
      monthlyUserBudgetUsd:
        config.monthlyUserBudgetUsd !== null && config.monthlyUserBudgetUsd !== undefined
          ? Number(config.monthlyUserBudgetUsd)
          : null,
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
