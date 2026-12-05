import {
  type ApiBodySchema,
  type ApiSchema,
  paginationMetaSchema,
} from '../../openapi/response_schemas.js'

export const roleSchema: ApiSchema = {
  type: 'object',
  required: ['id', 'code', 'name', 'description', 'isSystem', 'permissionIds', 'userCount'],
  properties: {
    id: { type: 'integer' },
    code: { type: 'string' },
    name: { type: 'string' },
    description: { type: 'string' },
    isSystem: { type: 'boolean' },
    permissionIds: { type: 'array', items: { type: 'integer' } },
    userCount: { type: 'integer' },
    createdAt: { type: 'string', format: 'date-time' },
    updatedAt: { type: 'string', format: 'date-time' },
  },
}

export const rolesSchemas: {
  catalog: ApiSchema
  index: ApiSchema
  storeBody: ApiBodySchema
  updateBody: ApiBodySchema
  destroy: ApiSchema
} = {
  catalog: {
    type: 'array',
    items: {
      type: 'object',
      required: ['id', 'code', 'name'],
      properties: { id: { type: 'integer' }, code: { type: 'string' }, name: { type: 'string' } },
    },
  },
  index: {
    type: 'object',
    required: ['items', 'meta'],
    properties: {
      items: { type: 'array', items: roleSchema },
      meta: paginationMetaSchema,
    },
  },
  storeBody: {
    type: 'object',
    required: ['code', 'name', 'description'],
    properties: {
      code: { type: 'string', minLength: 2, maxLength: 100, pattern: '^[a-z0-9-]+$' },
      name: { type: 'string', minLength: 1, maxLength: 120 },
      description: { type: 'string', minLength: 1, maxLength: 1000 },
      permissionIds: { type: 'array', items: { type: 'integer', minimum: 1 } },
    },
  },
  updateBody: {
    type: 'object',
    required: ['name', 'description'],
    properties: {
      name: { type: 'string', minLength: 1, maxLength: 120 },
      description: { type: 'string', minLength: 1, maxLength: 1000 },
      permissionIds: { type: 'array', items: { type: 'integer', minimum: 1 } },
    },
  },
  destroy: {
    type: 'object',
    required: ['id', 'deleted'],
    properties: { id: { type: 'integer' }, deleted: { type: 'boolean', enum: [true] } },
  },
}
