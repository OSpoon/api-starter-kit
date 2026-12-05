import { type ApiSchema, dataEnvelope } from '../../openapi/response_schemas.js'

export const llmConfigurationResponseSchema: ApiSchema = dataEnvelope({
  type: 'object',
  required: ['chat', 'asr', 'embedding', 'updatedAt'],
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
    embedding: {
      type: 'object',
      required: ['baseUrl', 'model', 'dimensions', 'apiKeyConfigured'],
      properties: {
        baseUrl: { type: 'string', nullable: true, format: 'uri' },
        model: { type: 'string' },
        dimensions: { type: 'integer' },
        apiKeyConfigured: { type: 'boolean' },
      },
    },
    updatedAt: { type: 'string', nullable: true, format: 'date-time' },
  },
})

export const llmConfigurationsSchemas: { test: ApiSchema } = {
  test: {
    type: 'object',
    required: ['ok', 'failedServices'],
    properties: {
      ok: { type: 'boolean' },
      failedServices: {
        type: 'array',
        items: { type: 'string', enum: ['chat', 'asr', 'embedding'] },
      },
    },
  },
}
