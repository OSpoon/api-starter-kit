import vine from '@vinejs/vine'

import { aiAgentThinkingLevels } from '#ai/core/ai_agent_config'
import {
  MAX_EMBEDDING_DIMENSIONS,
  MIN_EMBEDDING_DIMENSIONS,
} from '#services/postgres_knowledge_provider'

const validChatModelLimits = vine.createRule((value: unknown, _options, field) => {
  if (!value || typeof value !== 'object') return
  const limits = value as { chatContextWindow?: unknown; chatMaxTokens?: unknown }
  if (
    typeof limits.chatContextWindow === 'number' &&
    typeof limits.chatMaxTokens === 'number' &&
    limits.chatMaxTokens >= limits.chatContextWindow
  ) {
    field.report('最大输出必须小于上下文上限', 'llm_configuration.invalid_chat_limits', field)
  }
})

const updateChatConfiguration = vine
  .object({
    service: vine.enum(['chat'] as const),
    chatApiKey: vine.string().trim().maxLength(500).optional().nullable(),
    chatBaseUrl: vine
      .string()
      .trim()
      .url({ require_tld: false })
      .maxLength(500)
      .optional()
      .nullable(),
    chatModel: vine.string().trim().minLength(1).maxLength(255),
    chatContextWindow: vine.number().decimal(0).min(1).max(Number.MAX_SAFE_INTEGER),
    chatMaxTokens: vine.number().decimal(0).min(1).max(Number.MAX_SAFE_INTEGER),
    chatReasoningLevel: vine.enum(aiAgentThinkingLevels).optional(),
  })
  .use(validChatModelLimits())

const updateAsrConfiguration = vine.object({
  service: vine.enum(['asr'] as const),
  asrApiKey: vine.string().trim().maxLength(500).optional().nullable(),
  asrBaseUrl: vine.string().trim().url({ require_tld: false }).maxLength(500).optional().nullable(),
  asrModel: vine.string().trim().minLength(1).maxLength(160),
})

const updateEmbeddingConfiguration = vine.object({
  service: vine.enum(['embedding'] as const),
  embeddingApiKey: vine.string().trim().maxLength(500).optional().nullable(),
  embeddingBaseUrl: vine
    .string()
    .trim()
    .url({ require_tld: false })
    .maxLength(500)
    .optional()
    .nullable(),
  embeddingModel: vine.string().trim().maxLength(160).optional().nullable(),
  embeddingDimensions: vine
    .number()
    .withoutDecimals()
    .min(MIN_EMBEDDING_DIMENSIONS)
    .max(MAX_EMBEDDING_DIMENSIONS),
})

const updateLightweightConfiguration = vine.object({
  service: vine.enum(['lightweight'] as const),
  lightweightApiKey: vine.string().trim().maxLength(500).optional().nullable(),
  lightweightBaseUrl: vine
    .string()
    .trim()
    .url({ require_tld: false })
    .maxLength(500)
    .optional()
    .nullable(),
  lightweightModel: vine.string().trim().maxLength(255).optional().nullable(),
})

const updateRerankConfiguration = vine.object({
  service: vine.enum(['rerank'] as const),
  rerankApiKey: vine.string().trim().maxLength(500).optional().nullable(),
  rerankBaseUrl: vine
    .string()
    .trim()
    .url({ require_tld: false })
    .maxLength(500)
    .optional()
    .nullable(),
  rerankModel: vine.string().trim().maxLength(255).optional().nullable(),
})

const updateQuotaConfiguration = vine.object({
  service: vine.enum(['quota'] as const),
  monthlyUserTokenLimit: vine
    .number()
    .withoutDecimals()
    .min(1)
    .max(1_000_000_000)
    .optional()
    .nullable(),
  monthlyUserBudgetUsd: vine.number().min(0.01).max(1_000_000).optional().nullable(),
})

export const updateLlmConfigurationValidator = vine.compile(
  vine.union([
    vine.union.if((value) => value.service === 'chat', updateChatConfiguration),
    vine.union.if((value) => value.service === 'asr', updateAsrConfiguration),
    vine.union.if((value) => value.service === 'lightweight', updateLightweightConfiguration),
    vine.union.if((value) => value.service === 'rerank', updateRerankConfiguration),
    vine.union.if((value) => value.service === 'quota', updateQuotaConfiguration),
    vine.union.else(updateEmbeddingConfiguration),
  ])
)

export const updateTtsConfigurationValidator = vine.compile(
  vine.object({
    ttsApiKey: vine.string().trim().maxLength(500).optional().nullable(),
    ttsBaseUrl: vine
      .string()
      .trim()
      .url({ require_tld: false })
      .maxLength(500)
      .optional()
      .nullable(),
    ttsCloning: vine.boolean().optional(),
    ttsVoice: vine.string().trim().maxLength(128).optional().nullable(),
    ttsModel: vine.string().trim().minLength(1).maxLength(160),
    referenceAudio: vine.file({ size: '10mb' }).optional(),
    referenceText: vine.string().trim().maxLength(1000).optional().nullable(),
  })
)

export const testLlmConnectionValidator = vine.compile(
  vine.object({
    service: vine
      .enum(['chat', 'asr', 'tts', 'embedding', 'lightweight', 'rerank'] as const)
      .optional(),
  })
)
