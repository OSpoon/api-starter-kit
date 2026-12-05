import type { ApiSchema } from '../../openapi/response_schemas.js'

export const evaluationCaseSchema: ApiSchema = {
  type: 'object',
  required: [
    'id',
    'name',
    'question',
    'referenceAnswer',
    'expectedTools',
    'expectedToolSequence',
    'requiredTerms',
    'forbiddenTerms',
    'mockToolOutputs',
    'createdAt',
    'updatedAt',
  ],
  properties: {
    id: { type: 'integer' },
    sourceConversationId: { type: 'integer', nullable: true },
    name: { type: 'string' },
    question: { type: 'string' },
    referenceAnswer: { type: 'string' },
    expectedTools: { type: 'array', items: { type: 'string' } },
    expectedToolSequence: { type: 'array', items: { type: 'string' } },
    requiredTerms: { type: 'array', items: { type: 'string' } },
    forbiddenTerms: { type: 'array', items: { type: 'string' } },
    mockToolOutputs: { type: 'object', additionalProperties: true },
    createdAt: { type: 'string', format: 'date-time' },
    updatedAt: { type: 'string', format: 'date-time' },
  },
}

export const evaluationRunSchema: ApiSchema = {
  type: 'object',
  required: [
    'id',
    'status',
    'modelId',
    'caseIds',
    'totalCases',
    'completedCases',
    'results',
    'error',
    'startedAt',
    'completedAt',
    'createdAt',
  ],
  properties: {
    id: { type: 'integer' },
    status: { type: 'string', enum: ['queued', 'running', 'completed', 'failed', 'cancelled'] },
    modelId: { type: 'string' },
    caseIds: { type: 'array', items: { type: 'integer' } },
    totalCases: { type: 'integer' },
    completedCases: { type: 'integer' },
    score: { type: 'number', nullable: true },
    results: { type: 'array', items: { type: 'object', additionalProperties: true } },
    error: { type: 'string', nullable: true },
    startedAt: { type: 'string', nullable: true, format: 'date-time' },
    completedAt: { type: 'string', nullable: true, format: 'date-time' },
    createdAt: { type: 'string', format: 'date-time' },
  },
}

export const aiEvaluationsSchemas: { destroy: ApiSchema } = {
  destroy: {
    type: 'object',
    required: ['id', 'deleted'],
    properties: { id: { type: 'integer' }, deleted: { type: 'boolean', enum: [true] } },
  },
}

export const runsSchemas: { caseHistory: ApiSchema } = {
  caseHistory: {
    type: 'object',
    required: ['runId', 'modelId', 'status', 'createdAt', 'completedAt', 'result'],
    properties: {
      runId: { type: 'integer' },
      modelId: { type: 'string' },
      status: { type: 'string' },
      createdAt: { type: 'string', format: 'date-time' },
      completedAt: { type: 'string', nullable: true, format: 'date-time' },
      result: { type: 'object', additionalProperties: true },
    },
  },
}
