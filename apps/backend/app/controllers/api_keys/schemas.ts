import { type ApiSchema, paginationMetaSchema } from '../../openapi/response_schemas.js'

export const apiKeySchema: ApiSchema = {
  type: 'object',
  required: ['id', 'name', 'prefix', 'createdAt', 'updatedAt'],
  properties: {
    id: { type: 'integer' },
    name: { type: 'string' },
    prefix: { type: 'string' },
    lastUsedAt: { type: 'string', format: 'date-time', nullable: true },
    expiresAt: { type: 'string', format: 'date-time', nullable: true },
    revokedAt: { type: 'string', format: 'date-time', nullable: true },
    createdAt: { type: 'string', format: 'date-time' },
    updatedAt: { type: 'string', format: 'date-time' },
  },
}

export const apiKeysSchemas: { index: ApiSchema; store: ApiSchema; destroy: ApiSchema } = {
  index: {
    type: 'object',
    required: ['items', 'meta'],
    properties: {
      items: { type: 'array', items: apiKeySchema },
      meta: paginationMetaSchema,
    },
  },
  store: {
    type: 'object',
    required: ['id', 'name', 'prefix', 'createdAt', 'updatedAt', 'key'],
    properties: {
      ...apiKeySchema.properties,
      key: { type: 'string', description: '完整密钥仅在创建响应中返回一次' },
    },
  },
  destroy: {
    oneOf: [
      apiKeySchema,
      {
        type: 'object',
        required: ['id', 'deleted'],
        properties: { id: { type: 'integer' }, deleted: { type: 'boolean', enum: [true] } },
      },
    ],
  },
}
