import { type ApiSchema, paginationMetaSchema } from '../../openapi/response_schemas.js'

export const permissionSchema: ApiSchema = {
  type: 'object',
  required: ['id', 'code', 'name', 'groupName', 'description', 'isSystem', 'roleCount'],
  properties: {
    id: { type: 'integer' },
    code: { type: 'string' },
    name: { type: 'string' },
    groupName: { type: 'string' },
    description: { type: 'string' },
    isSystem: { type: 'boolean' },
    roleCount: { type: 'integer' },
    roles: {
      type: 'array',
      items: {
        type: 'object',
        required: ['id', 'code', 'name'],
        properties: { id: { type: 'integer' }, code: { type: 'string' }, name: { type: 'string' } },
      },
    },
  },
}

export const permissionsSchemas: { catalog: ApiSchema; index: ApiSchema } = {
  catalog: {
    type: 'array',
    items: {
      type: 'object',
      required: ['id', 'code', 'name', 'groupName'],
      properties: {
        id: { type: 'integer' },
        code: { type: 'string' },
        name: { type: 'string' },
        groupName: { type: 'string' },
      },
    },
  },
  index: {
    type: 'object',
    required: ['items', 'meta'],
    properties: {
      items: { type: 'array', items: permissionSchema },
      meta: paginationMetaSchema,
    },
  },
}
