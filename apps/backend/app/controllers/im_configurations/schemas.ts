import type { ApiBodySchema, ApiSchema } from '../../openapi/response_schemas.js'

export const imBotSchema: ApiSchema = {
  type: 'object',
  required: [
    'id',
    'name',
    'channel',
    'identifier',
    'tenantId',
    'endpoint',
    'cardTemplateId',
    'streamingCardTemplateId',
    'enabled',
    'secretConfigured',
    'updatedAt',
  ],
  properties: {
    id: { type: 'integer' },
    name: { type: 'string' },
    channel: { type: 'string', enum: ['wecom', 'feishu', 'dingtalk'] },
    identifier: { type: 'string', nullable: true },
    tenantId: { type: 'string', nullable: true },
    endpoint: { type: 'string', nullable: true },
    cardTemplateId: { type: 'string', nullable: true },
    streamingCardTemplateId: { type: 'string', nullable: true },
    enabled: { type: 'boolean' },
    secretConfigured: { type: 'boolean' },
    updatedAt: { type: 'string', format: 'date-time' },
  },
}

export const imConfigurationsSchemas: { storeBody: ApiBodySchema; updateBody: ApiBodySchema } = {
  storeBody: {
    type: 'object',
    required: ['name', 'channel', 'identifier', 'secret'],
    properties: {
      name: { type: 'string', minLength: 1, maxLength: 160 },
      channel: { type: 'string', enum: ['wecom', 'feishu', 'dingtalk'] },
      identifier: { type: 'string', minLength: 1, maxLength: 160 },
      secret: { type: 'string', writeOnly: true, minLength: 1, maxLength: 500 },
      tenantId: { type: 'string', nullable: true, maxLength: 160 },
      endpoint: { type: 'string', nullable: true, maxLength: 500 },
      cardTemplateId: { type: 'string', nullable: true, maxLength: 200 },
      streamingCardTemplateId: { type: 'string', nullable: true, maxLength: 200 },
      enabled: { type: 'boolean' },
    },
  },
  updateBody: {
    type: 'object',
    properties: {
      name: { type: 'string', maxLength: 160 },
      identifier: { type: 'string', nullable: true, maxLength: 160 },
      secret: { type: 'string', writeOnly: true, nullable: true, maxLength: 500 },
      tenantId: { type: 'string', nullable: true, maxLength: 160 },
      endpoint: { type: 'string', nullable: true, maxLength: 500 },
      cardTemplateId: { type: 'string', nullable: true, maxLength: 200 },
      streamingCardTemplateId: { type: 'string', nullable: true, maxLength: 200 },
      enabled: { type: 'boolean' },
    },
  },
}
