import type { ApiSchema } from '../../openapi/response_schemas.js'

export const auditLogsSchemas: { index: ApiSchema } = {
  index: {
    type: 'object',
    required: [
      'id',
      'action',
      'targetType',
      'eventVersion',
      'actorType',
      'source',
      'outcome',
      'metadata',
      'createdAt',
      'actor',
    ],
    properties: {
      id: { type: 'integer' },
      action: { type: 'string' },
      targetType: { type: 'string' },
      targetId: { type: 'string', nullable: true },
      eventVersion: { type: 'integer' },
      actorType: { type: 'string' },
      source: { type: 'string' },
      outcome: { type: 'string' },
      reasonCode: { type: 'string', nullable: true },
      metadata: { type: 'object', additionalProperties: true },
      ipAddress: { type: 'string', nullable: true },
      userAgent: { type: 'string', nullable: true },
      requestId: { type: 'string', nullable: true },
      traceId: { type: 'string', nullable: true },
      requestMethod: { type: 'string', nullable: true },
      requestRoute: { type: 'string', nullable: true },
      createdAt: { type: 'string', format: 'date-time' },
      actor: {
        type: 'object',
        nullable: true,
        required: ['id', 'fullName', 'email'],
        properties: {
          id: { type: 'integer' },
          fullName: { type: 'string' },
          email: { type: 'string', format: 'email' },
        },
      },
    },
  },
}
