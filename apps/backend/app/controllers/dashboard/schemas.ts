import type { ApiSchema } from '../../openapi/response_schemas.js'

export const dashboardSchemas: { overview: ApiSchema } = {
  overview: {
    type: 'object',
    required: [
      'generatedAt',
      'activeUsers',
      'roles',
      'activeApiKeys',
      'knowledgeDocuments',
      'auditEvents',
      'aiModelCalls',
      'aiTokensUsed',
      'auditTrend',
      'aiCallTrend',
    ],
    properties: {
      generatedAt: { type: 'string', format: 'date-time' },
      activeUsers: { type: 'integer', nullable: true },
      roles: { type: 'integer', nullable: true },
      activeApiKeys: { type: 'integer', nullable: true },
      knowledgeDocuments: { type: 'integer', nullable: true },
      auditEvents: { type: 'integer', nullable: true },
      aiModelCalls: { type: 'integer', nullable: true },
      aiTokensUsed: { type: 'integer', nullable: true },
      auditTrend: {
        type: 'array',
        nullable: true,
        items: {
          type: 'object',
          required: ['date', 'count'],
          properties: { date: { type: 'string', format: 'date' }, count: { type: 'integer' } },
        },
      },
      aiCallTrend: {
        type: 'array',
        nullable: true,
        items: {
          type: 'object',
          required: ['date', 'count'],
          properties: { date: { type: 'string', format: 'date' }, count: { type: 'integer' } },
        },
      },
    },
  },
}
