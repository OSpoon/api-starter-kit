import { type ApiSchema, dataEnvelope } from '../../openapi/response_schemas.js'

export const llmConfigurationResponseSchema: ApiSchema = dataEnvelope({
  type: 'object',
  required: ['chat', 'asr', 'tts', 'embedding', 'lightweight', 'rerank', 'quota', 'updatedAt'],
  properties: {
    chat: {
      type: 'object',
      required: [
        'baseUrl',
        'model',
        'contextWindow',
        'maxTokens',
        'reasoningLevel',
        'apiKeyConfigured',
      ],
      properties: {
        baseUrl: { type: 'string', nullable: true, format: 'uri' },
        model: { type: 'string' },
        contextWindow: { type: 'integer' },
        maxTokens: { type: 'integer' },
        reasoningLevel: { type: 'string' },
        apiKeyConfigured: { type: 'boolean' },
      },
    },
    asr: {
      type: 'object',
      required: ['baseUrl', 'model', 'apiKeyConfigured'],
      properties: {
        baseUrl: { type: 'string', nullable: true, format: 'uri' },
        model: { type: 'string' },
        apiKeyConfigured: { type: 'boolean' },
      },
    },
    tts: {
      type: 'object',
      required: [
        'baseUrl',
        'model',
        'voice',
        'cloning',
        'referenceAudioConfigured',
        'referenceTextConfigured',
        'referenceText',
        'apiKeyConfigured',
      ],
      properties: {
        baseUrl: { type: 'string', nullable: true, format: 'uri' },
        model: { type: 'string' },
        cloning: { type: 'boolean' },
        voice: { type: 'string', nullable: true, maxLength: 128 },
        referenceAudioConfigured: { type: 'boolean' },
        referenceTextConfigured: { type: 'boolean' },
        referenceText: { type: 'string', nullable: true, maxLength: 1000 },
        apiKeyConfigured: { type: 'boolean' },
      },
    },
    embedding: {
      type: 'object',
      required: ['baseUrl', 'model', 'dimensions', 'apiKeyConfigured'],
      properties: {
        baseUrl: { type: 'string', nullable: true, format: 'uri' },
        model: { type: 'string' },
        dimensions: { type: 'integer', minimum: 64, maximum: 4000 },
        apiKeyConfigured: { type: 'boolean' },
        reindexRequired: { type: 'boolean' },
        staleDocumentCount: { type: 'integer', minimum: 0 },
      },
    },
    lightweight: {
      type: 'object',
      required: ['baseUrl', 'model', 'apiKeyConfigured'],
      properties: {
        baseUrl: { type: 'string', nullable: true, format: 'uri' },
        model: { type: 'string' },
        apiKeyConfigured: { type: 'boolean' },
      },
    },
    rerank: {
      type: 'object',
      required: ['baseUrl', 'model', 'apiKeyConfigured'],
      properties: {
        baseUrl: { type: 'string', nullable: true, format: 'uri' },
        model: { type: 'string' },
        apiKeyConfigured: { type: 'boolean' },
      },
    },
    quota: {
      type: 'object',
      required: ['monthlyUserTokenLimit', 'monthlyUserBudgetUsd'],
      properties: {
        monthlyUserTokenLimit: { type: 'integer', nullable: true, minimum: 1 },
        monthlyUserBudgetUsd: { type: 'number', nullable: true, minimum: 0.01 },
      },
    },
    updatedAt: { type: 'string', nullable: true, format: 'date-time' },
  },
})

export const updateTtsConfigurationRequestSchema: ApiSchema = {
  type: 'object',
  required: ['ttsModel'],
  properties: {
    ttsApiKey: { type: 'string', maxLength: 500 },
    ttsBaseUrl: { type: 'string', nullable: true, format: 'uri', maxLength: 500 },
    ttsCloning: {
      type: 'boolean',
      description: '启用克隆并复用或替换参考音频。省略时仅在提交参考音频或逐字稿时启用。',
    },
    ttsVoice: {
      type: 'string',
      nullable: true,
      maxLength: 128,
      description: '音色 ID。留空且未启用克隆时由服务端决定音色。',
    },
    ttsModel: { type: 'string', minLength: 1, maxLength: 160 },
    referenceAudio: {
      type: 'string',
      format: 'binary',
      maxLength: 10_485_760,
      description: 'WAV、MP3、M4A、OGG 或 FLAC 音频，最大 10 MB。',
    },
    referenceText: {
      type: 'string',
      maxLength: 1000,
      description: '参考音频逐字稿；上传新音频时必填。',
    },
  },
}

export const llmConfigurationsSchemas: { test: ApiSchema } = {
  test: {
    type: 'object',
    required: ['ok', 'failedServices'],
    properties: {
      ok: { type: 'boolean' },
      failedServices: {
        type: 'array',
        items: {
          type: 'string',
          enum: ['chat', 'asr', 'tts', 'embedding', 'lightweight', 'rerank'],
        },
      },
      embedding: {
        type: 'object',
        properties: {
          nativeDimensions: { type: 'integer', minimum: 1 },
          supportedDimensions: { type: 'array', items: { type: 'integer', minimum: 1 } },
        },
      },
    },
  },
}
