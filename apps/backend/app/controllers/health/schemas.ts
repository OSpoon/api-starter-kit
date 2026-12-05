import type { ApiSchema } from '../../openapi/response_schemas.js'

export const healthSchemas: { show: ApiSchema; ready200: ApiSchema; ready503: ApiSchema } = {
  show: {
    type: 'object',
    required: ['status'],
    properties: { status: { type: 'string', enum: ['ok'] } },
  },
  ready200: {
    type: 'object',
    required: ['status', 'checks'],
    properties: {
      status: { type: 'string', enum: ['ok'] },
      checks: {
        type: 'object',
        required: ['database', 'ai'],
        properties: {
          database: { type: 'string', enum: ['ok'] },
          ai: { type: 'string', enum: ['runtime_configured'] },
        },
      },
    },
  },
  ready503: {
    type: 'object',
    required: ['status', 'checks'],
    properties: {
      status: { type: 'string', enum: ['error'] },
      checks: {
        type: 'object',
        required: ['database', 'ai'],
        properties: {
          database: { type: 'string', enum: ['error'] },
          ai: { type: 'string', enum: ['runtime_configured'] },
        },
      },
    },
  },
}
