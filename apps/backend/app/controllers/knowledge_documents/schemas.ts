import type { ApiBodySchema, ApiSchema } from '../../openapi/response_schemas.js'

export const knowledgeDocumentSchema: ApiSchema = {
  type: 'object',
  required: [
    'id',
    'title',
    'content',
    'enabled',
    'topics',
    'contentHash',
    'chunkCount',
    'roles',
    'createdAt',
    'updatedAt',
  ],
  properties: {
    id: { type: 'integer' },
    title: { type: 'string' },
    content: { type: 'string' },
    enabled: { type: 'boolean' },
    summary: { type: 'string', nullable: true },
    topics: { type: 'array', items: { type: 'string' } },
    contentHash: { type: 'string' },
    chunkCount: { type: 'integer' },
    roles: {
      type: 'array',
      items: {
        type: 'object',
        required: ['id', 'code', 'name'],
        properties: { id: { type: 'integer' }, code: { type: 'string' }, name: { type: 'string' } },
      },
    },
    createdAt: { type: 'string', nullable: true, format: 'date-time' },
    updatedAt: { type: 'string', nullable: true, format: 'date-time' },
  },
}

export const knowledgeFormFields: Record<string, ApiSchema> = {
  summary: { type: 'string' },
  topics: { type: 'string', description: 'JSON 编码的主题字符串数组。' },
  enabled: { type: 'boolean' },
  roleIds: { type: 'string', description: 'JSON 编码的角色 ID 数组。' },
} as const

export const ingestionSchemas: {
  metadataPreviewBody: ApiBodySchema
  metadataPreview: ApiSchema
  storeBody: ApiBodySchema
  storeBatchBody: ApiBodySchema
  storeBatch: ApiSchema
} = {
  metadataPreviewBody: {
    type: 'object',
    required: ['file'],
    properties: {
      file: {
        type: 'string',
        format: 'binary',
        description: 'UTF-8 纯文本文件；单次请求总大小不超过 20 MB。',
      },
    },
  },
  metadataPreview: {
    type: 'object',
    required: ['summary', 'topics'],
    properties: {
      summary: { type: 'string', nullable: true },
      topics: {
        type: 'array',
        maxItems: 20,
        items: { type: 'string', minLength: 1, maxLength: 80 },
      },
    },
  },
  storeBody: {
    type: 'object',
    required: ['file'],
    properties: {
      file: {
        type: 'string',
        format: 'binary',
        description: 'UTF-8 纯文本文件；单次请求总大小不超过 20 MB，文件名生成标题。',
      },
      ...knowledgeFormFields,
    },
  },
  storeBatchBody: {
    type: 'object',
    required: ['files'],
    properties: {
      files: {
        type: 'array',
        minItems: 1,
        items: {
          type: 'string',
          format: 'binary',
          description: '支持 txt、md、markdown、rst；单次请求总大小不超过 20 MB。',
        },
      },
      enabled: knowledgeFormFields.enabled!,
      roleIds: knowledgeFormFields.roleIds!,
    },
  },
  storeBatch: {
    type: 'object',
    required: ['items', 'failed'],
    properties: {
      items: { type: 'array', items: knowledgeDocumentSchema },
      failed: {
        type: 'array',
        items: {
          type: 'object',
          required: ['fileName', 'message'],
          properties: { fileName: { type: 'string' }, message: { type: 'string' } },
        },
      },
    },
  },
}

export const knowledgeDocumentsSchemas: { updateBody: ApiBodySchema; destroy: ApiSchema } = {
  updateBody: {
    type: 'object',
    properties: {
      file: {
        type: 'string',
        format: 'binary',
        description: '可选的 UTF-8 纯文本文件；单次请求总大小不超过 20 MB。',
      },
      ...knowledgeFormFields,
    },
  },
  destroy: {
    type: 'object',
    required: ['id', 'deleted'],
    properties: { id: { type: 'integer' }, deleted: { type: 'boolean', enum: [true] } },
  },
}
