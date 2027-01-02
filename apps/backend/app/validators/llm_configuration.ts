import vine from '@vinejs/vine'

import { aiAgentThinkingLevels } from '#ai/core/ai_agent_config'
import { OutboundUrlError, validateOutboundUrl } from '#security/outbound_url_guard'
import {
  MAX_EMBEDDING_DIMENSIONS,
  MIN_EMBEDDING_DIMENSIONS,
} from '#services/postgres_knowledge_provider'

const validAiEndpointUrl = vine.createRule((value: unknown, _options, field) => {
  if (typeof value !== 'string' || !value.trim()) return
  try {
    validateOutboundUrl(value.trim(), { allowHttp: true, allowPrivate: true })
  } catch (error) {
    field.report(
      error instanceof OutboundUrlError ? error.message : '服务地址无效',
      'llm_configuration.invalid_base_url',
      field
    )
  }
})

const optionalAiBaseUrl = () =>
  vine
    .string()
    .trim()
    .url({ require_tld: false })
    .maxLength(500)
    .use(validAiEndpointUrl())
    .optional()
    .nullable()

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
    chatBaseUrl: optionalAiBaseUrl(),
    chatModel: vine.string().trim().minLength(1).maxLength(255),
    chatContextWindow: vine.number().decimal(0).min(1).max(Number.MAX_SAFE_INTEGER),
    chatMaxTokens: vine.number().decimal(0).min(1).max(Number.MAX_SAFE_INTEGER),
    chatReasoningLevel: vine.enum(aiAgentThinkingLevels).optional(),
  })
  .use(validChatModelLimits())

const updateAsrConfiguration = vine.object({
  service: vine.enum(['asr'] as const),
  asrApiKey: vine.string().trim().maxLength(500).optional().nullable(),
  asrBaseUrl: optionalAiBaseUrl(),
  asrModel: vine.string().trim().minLength(1).maxLength(160),
})

const updateEmbeddingConfiguration = vine.object({
  service: vine.enum(['embedding'] as const),
  embeddingApiKey: vine.string().trim().maxLength(500).optional().nullable(),
  embeddingBaseUrl: optionalAiBaseUrl(),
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
  lightweightBaseUrl: optionalAiBaseUrl(),
  lightweightModel: vine.string().trim().maxLength(255).optional().nullable(),
})

const updateRerankConfiguration = vine.object({
  service: vine.enum(['rerank'] as const),
  rerankApiKey: vine.string().trim().maxLength(500).optional().nullable(),
  rerankBaseUrl: optionalAiBaseUrl(),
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

const supportedLlmServices = ['chat', 'asr', 'embedding', 'lightweight', 'rerank', 'quota'] as const

const rejectUnsupportedService = vine.createRule((_value: unknown, _options, field) => {
  field.report(
    `service 字段必须是 ${supportedLlmServices.join('、')} 之一`,
    'llm_configuration.unsupported_service',
    field
  )
})

const unsupportedLlmService = vine
  .object({
    service: vine.literal('__unsupported__' as const),
  })
  .use(rejectUnsupportedService())

export const updateLlmConfigurationValidator = vine.compile(
  vine.union([
    vine.union.if((value) => value.service === 'chat', updateChatConfiguration),
    vine.union.if((value) => value.service === 'asr', updateAsrConfiguration),
    vine.union.if((value) => value.service === 'embedding', updateEmbeddingConfiguration),
    vine.union.if((value) => value.service === 'lightweight', updateLightweightConfiguration),
    vine.union.if((value) => value.service === 'rerank', updateRerankConfiguration),
    vine.union.if((value) => value.service === 'quota', updateQuotaConfiguration),
    vine.union.else(unsupportedLlmService),
  ])
)

export const updateTtsConfigurationValidator = vine.compile(
  vine.object({
    ttsApiKey: vine.string().trim().maxLength(500).optional().nullable(),
    ttsBaseUrl: optionalAiBaseUrl(),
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
