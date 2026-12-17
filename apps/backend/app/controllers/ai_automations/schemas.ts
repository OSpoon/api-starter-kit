import type { ApiBodySchema, ApiSchema } from '../../openapi/response_schemas.js'

export const automationSchema: ApiSchema = {
  type: 'object',
  required: [
    'id',
    'name',
    'prompt',
    'schedule',
    'nextRunAt',
    'enabled',
    'webhookConfigured',
    'webhookUrl',
    'webhookType',
    'createdAt',
    'updatedAt',
  ],
  properties: {
    id: { type: 'integer' },
    name: { type: 'string' },
    prompt: { type: 'string' },
    workflowId: { type: 'integer', nullable: true },
    schedule: {
      type: 'object',
      required: ['kind', 'cron', 'at', 'time', 'weekday', 'timezone'],
      properties: {
        kind: { type: 'string', enum: ['once', 'cron'] },
        cron: { type: 'string', nullable: true },
        at: { type: 'string', nullable: true },
        time: { type: 'string', nullable: true },
        weekday: { type: 'integer', nullable: true },
        timezone: { type: 'string' },
      },
    },
    nextRunAt: { type: 'string', nullable: true, format: 'date-time' },
    enabled: { type: 'boolean' },
    webhookConfigured: { type: 'boolean' },
    webhookUrl: { type: 'string', nullable: true, format: 'uri' },
    webhookType: { type: 'string', enum: ['generic', 'wecom'] },
    createdAt: { type: 'string', format: 'date-time' },
    updatedAt: { type: 'string', format: 'date-time' },
  },
}

export const automationRunSchema: ApiSchema = {
  type: 'object',
  required: [
    'id',
    'automationId',
    'automationName',
    'triggerKind',
    'status',
    'scheduledFor',
    'startedAt',
    'completedAt',
    'attemptCount',
    'summary',
    'error',
    'deliveryResults',
    'createdAt',
  ],
  properties: {
    id: { type: 'integer' },
    automationId: { type: 'integer' },
    automationName: { type: 'string' },
    triggerKind: { type: 'string', enum: ['scheduled', 'manual'] },
    status: { type: 'string' },
    scheduledFor: { type: 'string', format: 'date-time' },
    startedAt: { type: 'string', nullable: true, format: 'date-time' },
    completedAt: { type: 'string', nullable: true, format: 'date-time' },
    attemptCount: { type: 'integer' },
    summary: { type: 'string', nullable: true },
    error: { type: 'string', nullable: true },
    deliveryResults: { type: 'object', additionalProperties: true },
    createdAt: { type: 'string', format: 'date-time' },
  },
}

export const runPageSchema: ApiSchema = {
  type: 'object',
  required: ['items', 'meta'],
  properties: {
    items: { type: 'array', items: automationRunSchema },
    meta: {
      type: 'object',
      required: ['total', 'perPage', 'currentPage', 'lastPage'],
      properties: {
        total: { type: 'integer' },
        perPage: { type: 'integer' },
        currentPage: { type: 'integer' },
        lastPage: { type: 'integer' },
        firstPage: { type: 'integer' },
        firstPageUrl: { type: 'string', nullable: true },
        lastPageUrl: { type: 'string', nullable: true },
        nextPageUrl: { type: 'string', nullable: true },
        previousPageUrl: { type: 'string', nullable: true },
      },
    },
  },
}

export const aiAutomationsSchemas: {
  previewBody: ApiBodySchema
  preview: ApiSchema
  index: ApiSchema
} = {
  previewBody: {
    type: 'object',
    required: ['cron'],
    properties: { cron: { type: 'string', minLength: 1, maxLength: 120 } },
  },
  preview: {
    type: 'object',
    required: ['times'],
    properties: { times: { type: 'array', items: { type: 'string' } } },
  },
  index: {
    type: 'object',
    required: [
      'id',
      'name',
      'prompt',
      'schedule',
      'nextRunAt',
      'enabled',
      'webhookConfigured',
      'webhookUrl',
      'webhookType',
      'createdAt',
      'updatedAt',
      'latestRun',
    ],
    properties: {
      ...automationSchema.properties,
      latestRun: {
        type: 'object',
        nullable: true,
        required: ['id', 'status', 'createdAt'],
        properties: {
          id: { type: 'integer' },
          status: { type: 'string' },
          createdAt: { type: 'string', format: 'date-time' },
        },
      },
    },
  },
}

export const managementSchemas: {
  storeBody: ApiBodySchema
  updateBody: ApiBodySchema
  setEnabledBody: ApiBodySchema
  destroy: ApiSchema
} = {
  storeBody: {
    type: 'object',
    required: ['name', 'prompt', 'schedule', 'webhookUrl'],
    properties: {
      name: { type: 'string', minLength: 1, maxLength: 120 },
      prompt: { type: 'string', minLength: 1 },
      workflowId: { type: 'integer', nullable: true },
      schedule: {
        type: 'object',
        required: ['cron'],
        properties: { cron: { type: 'string', minLength: 1, maxLength: 120 } },
      },
      webhookType: { type: 'string', enum: ['generic', 'wecom'], default: 'generic' },
      webhookUrl: { type: 'string', format: 'uri', maxLength: 2_048 },
    },
  },
  updateBody: {
    type: 'object',
    required: ['name', 'prompt', 'schedule', 'enabled'],
    properties: {
      name: { type: 'string', minLength: 1, maxLength: 120 },
      prompt: { type: 'string', minLength: 1 },
      workflowId: { type: 'integer', nullable: true },
      schedule: {
        type: 'object',
        required: ['cron'],
        properties: { cron: { type: 'string', minLength: 1, maxLength: 120 } },
      },
      webhookType: { type: 'string', enum: ['generic', 'wecom'] },
      webhookUrl: { type: 'string', format: 'uri', maxLength: 2_048 },
      enabled: { type: 'boolean' },
    },
  },
  setEnabledBody: {
    type: 'object',
    required: ['enabled'],
    properties: { enabled: { type: 'boolean' } },
  },
  destroy: {
    type: 'object',
    required: ['id', 'deleted'],
    properties: { id: { type: 'integer' }, deleted: { type: 'boolean', enum: [true] } },
  },
}

export const runsSchemas: { show: ApiSchema } = {
  show: {
    type: 'object',
    required: ['automation', 'runs'],
    properties: {
      automation: automationSchema,
      runs: runPageSchema,
    },
  },
}
