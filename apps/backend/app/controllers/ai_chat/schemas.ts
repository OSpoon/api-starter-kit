import type { ApiSchema } from '../../openapi/response_schemas.js'

export const conversationSchema: ApiSchema = {
  type: 'object',
  required: ['id', 'title', 'approvalMode', 'sessionAutoApprovalGranted', 'createdAt', 'updatedAt'],
  properties: {
    id: { type: 'integer' },
    title: { type: 'string' },
    approvalMode: { type: 'string', enum: ['manual', 'session_auto'] },
    sessionAutoApprovalGranted: { type: 'boolean' },
    createdAt: { type: 'string', nullable: true, format: 'date-time' },
    updatedAt: { type: 'string', nullable: true, format: 'date-time' },
  },
}

export const messageSchema: ApiSchema = {
  type: 'object',
  required: ['id', 'conversationId', 'role', 'content', 'citations', 'createdAt', 'updatedAt'],
  properties: {
    id: { type: 'integer' },
    conversationId: { type: 'integer' },
    role: { type: 'string', enum: ['user', 'assistant'] },
    content: { type: 'string' },
    image: { type: 'object', properties: { mimeType: { type: 'string' } } },
    pdf: { type: 'object', properties: { name: { type: 'string' } } },
    citations: { type: 'array', items: { type: 'object', additionalProperties: true } },
    timeline: { type: 'array', items: { type: 'object', additionalProperties: true } },
    createdAt: { type: 'string', nullable: true, format: 'date-time' },
    updatedAt: { type: 'string', nullable: true, format: 'date-time' },
  },
}

export const confirmationSchema: ApiSchema = {
  type: 'object',
  required: [
    'id',
    'action',
    'status',
    'impact',
    'targetType',
    'targetSummary',
    'changeSummary',
    'presentation',
  ],
  properties: {
    id: { type: 'integer' },
    action: { type: 'string' },
    status: { type: 'string', enum: ['pending', 'confirmed', 'cancelled', 'failed', 'expired'] },
    impact: { type: 'string', enum: ['read', 'write', 'destructive'] },
    targetType: { type: 'string' },
    targetId: { type: 'string', nullable: true },
    targetSummary: { type: 'object', additionalProperties: true },
    changeSummary: {
      type: 'array',
      items: {
        type: 'object',
        required: ['field', 'value'],
        properties: { field: { type: 'string' }, value: { type: 'string' } },
      },
    },
    expiresAt: { type: 'string', nullable: true, format: 'date-time' },
    presentation: { type: 'object', additionalProperties: true },
  },
}

export const aiChatUsageSchema: ApiSchema = {
  type: 'object',
  required: [
    'period',
    'inputTokens',
    'outputTokens',
    'cacheReadTokens',
    'cacheWriteTokens',
    'totalTokens',
    'modelCalls',
    'estimatedCostUsd',
    'pricingSource',
    'unpricedModelCount',
    'models',
  ],
  properties: {
    period: { type: 'string', enum: ['current_month'] },
    periodStart: { type: 'string', format: 'date-time' },
    periodEnd: { type: 'string', format: 'date-time' },
    inputTokens: { type: 'integer' },
    outputTokens: { type: 'integer' },
    cacheReadTokens: { type: 'integer' },
    cacheWriteTokens: { type: 'integer' },
    totalTokens: { type: 'integer' },
    modelCalls: { type: 'integer' },
    estimatedCostUsd: { type: 'number', nullable: true },
    pricingSource: { type: 'string', enum: ['models.dev', 'mixed', 'unavailable'] },
    unpricedModelCount: { type: 'integer' },
    models: {
      type: 'array',
      items: {
        type: 'object',
        required: [
          'modelId',
          'providerId',
          'inputTokens',
          'outputTokens',
          'cacheReadTokens',
          'cacheWriteTokens',
          'totalTokens',
          'modelCalls',
          'estimatedCostUsd',
          'priced',
        ],
        properties: {
          modelId: { type: 'string' },
          providerId: { type: 'string' },
          inputTokens: { type: 'integer' },
          outputTokens: { type: 'integer' },
          cacheReadTokens: { type: 'integer' },
          cacheWriteTokens: { type: 'integer' },
          totalTokens: { type: 'integer' },
          modelCalls: { type: 'integer' },
          estimatedCostUsd: { type: 'number', nullable: true },
          priced: { type: 'boolean' },
        },
      },
    },
  },
}

export const aiChatAudioUploadSchema: ApiSchema = {
  type: 'object',
  required: ['audio'],
  properties: {
    audio: {
      type: 'string',
      format: 'binary',
      description: '单次请求体最大 20 MB；支持 webm、ogg、wav、mp3、m4a、mp4、mpeg、mpga。',
    },
  },
}

export const aiChatAudioTranscriptionSchema: ApiSchema = {
  type: 'object',
  required: ['text'],
  properties: { text: { type: 'string' } },
}

export const aiChatSpeechRequestSchema: ApiSchema = {
  type: 'object',
  required: ['text'],
  properties: { text: { type: 'string', minLength: 1, maxLength: 4096 } },
}

export const aiChatSendMessageMultipartSchema: ApiSchema = {
  type: 'object',
  properties: {
    content: { type: 'string' },
    image: { type: 'string', format: 'binary', description: '单次请求受 20 MB 请求体限制' },
    pdf: { type: 'string', format: 'binary', description: '单次请求受 20 MB 请求体限制' },
    pdfMineruConsent: { type: 'boolean', enum: [true] },
    timeZone: {
      type: 'string',
      maxLength: 100,
      description: '用户浏览器的 IANA 时区标识，例如 Asia/Shanghai。',
    },
    regenerateAssistantMessageId: { type: 'number', minimum: 0, exclusiveMinimum: true },
    contextRoute: { type: 'string', maxLength: 200 },
    contextTitle: { type: 'string', maxLength: 160 },
    context: {
      type: 'object',
      required: ['route', 'title'],
      properties: {
        route: { type: 'string', maxLength: 200 },
        title: { type: 'string', maxLength: 160 },
      },
    },
  },
}

export const aiChatCreatedConversationSchema: ApiSchema = {
  type: 'object',
  required: [
    'id',
    'title',
    'approvalMode',
    'sessionAutoApprovalGranted',
    'createdAt',
    'updatedAt',
    'messages',
  ],
  properties: {
    ...conversationSchema.properties,
    messages: { type: 'array', items: messageSchema },
  },
}

export const aiChatConversationDetailSchema: ApiSchema = {
  type: 'object',
  required: [
    'id',
    'title',
    'approvalMode',
    'sessionAutoApprovalGranted',
    'createdAt',
    'updatedAt',
    'messages',
    'messagesMeta',
    'confirmations',
  ],
  properties: {
    ...conversationSchema.properties,
    messages: { type: 'array', items: messageSchema },
    messagesMeta: {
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
    confirmations: { type: 'array', items: confirmationSchema },
  },
}

export const aiChatQueuedMessageSchema: ApiSchema = {
  type: 'object',
  required: ['queued', 'mode', 'agentRunId', 'message'],
  properties: {
    queued: { type: 'boolean', enum: [true] },
    mode: { type: 'string', enum: ['steer', 'followUp'] },
    agentRunId: { type: 'string' },
    message: messageSchema,
  },
}

export const aiChatSchemas: { destroy: ApiSchema } = {
  destroy: {
    type: 'object',
    required: ['id', 'deleted'],
    properties: { id: { type: 'integer' }, deleted: { type: 'boolean', enum: [true] } },
  },
}

export const confirmationSchemas: {
  confirmAiAgentAction: ApiSchema
  cancelAiAgentActionStream: ApiSchema
  confirmAiAgentActionStream: ApiSchema
} = {
  confirmAiAgentAction: {
    type: 'object',
    required: [
      'id',
      'action',
      'status',
      'impact',
      'targetType',
      'targetSummary',
      'changeSummary',
      'presentation',
      'message',
    ],
    properties: { ...confirmationSchema.properties, message: messageSchema },
  },
  cancelAiAgentActionStream: { type: 'string' },
  confirmAiAgentActionStream: { type: 'string' },
}

export const messageSendingSchemas: { sendMessage: ApiSchema } = {
  sendMessage: {
    type: 'string',
  },
}

export const messagesSchemas: { stopMessage: ApiSchema; showMessageImage: ApiSchema } = {
  stopMessage: {
    type: 'object',
    required: ['stopped'],
    properties: { stopped: { type: 'boolean' } },
  },
  showMessageImage: {
    type: 'string',
    format: 'binary',
  },
}

export const supportSchemas: { skills: ApiSchema } = {
  skills: {
    type: 'object',
    required: ['code', 'name', 'description'],
    properties: {
      code: { type: 'string' },
      name: { type: 'string' },
      description: { type: 'string' },
    },
  },
}
