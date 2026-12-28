import { type ApiSchema, paginationMetaSchema } from '../../openapi/response_schemas.js'

const userRoleSchema: ApiSchema = {
  type: 'object',
  required: ['id', 'code', 'name'],
  properties: {
    id: { type: 'integer' },
    code: { type: 'string' },
    name: { type: 'string' },
  },
}

export const userListItemSchema: ApiSchema = {
  type: 'object',
  required: [
    'id',
    'fullName',
    'email',
    'twoFactorEnabled',
    'disabledAt',
    'lockedUntil',
    'passwordChangedAt',
    'roles',
    'permissions',
  ],
  properties: {
    id: { type: 'integer' },
    fullName: { type: 'string' },
    email: { type: 'string', format: 'email' },
    twoFactorEnabled: { type: 'boolean' },
    disabledAt: { type: 'string', format: 'date-time', nullable: true },
    lockedUntil: { type: 'string', format: 'date-time', nullable: true },
    passwordChangedAt: { type: 'string', format: 'date-time', nullable: true },
    monthlyAiTokenLimit: { type: 'integer', nullable: true, minimum: 1 },
    monthlyAiBudgetUsd: { type: 'number', nullable: true, minimum: 0.01 },
    roles: { type: 'array', items: userRoleSchema },
    permissions: { type: 'array', items: { type: 'string' } },
  },
}

export const managedUserSchema: ApiSchema = {
  type: 'object',
  required: ['id', 'fullName', 'email', 'roles', 'permissions'],
  properties: {
    id: { type: 'integer' },
    fullName: { type: 'string' },
    email: { type: 'string', format: 'email' },
    createdAt: { type: 'string', format: 'date-time' },
    updatedAt: { type: 'string', format: 'date-time' },
    initials: { type: 'string' },
    twoFactorEnabled: { type: 'boolean' },
    passwordChangedAt: { type: 'string', format: 'date-time', nullable: true },
    monthlyAiTokenLimit: { type: 'integer', nullable: true, minimum: 1 },
    monthlyAiBudgetUsd: { type: 'number', nullable: true, minimum: 0.01 },
    roles: { type: 'array', items: userRoleSchema },
    permissions: { type: 'array', items: { type: 'string' } },
  },
}

export const securitySchemas: {
  resetPassword: ApiSchema
  setStatus: ApiSchema
  destroy: ApiSchema
} = {
  resetPassword: {
    type: 'object',
    required: ['id', 'initialPassword'],
    properties: {
      id: { type: 'integer' },
      initialPassword: { type: 'string', description: '仅在重置时返回一次' },
    },
  },
  setStatus: {
    type: 'object',
    required: ['id', 'disabled'],
    properties: {
      id: { type: 'integer' },
      disabled: { type: 'boolean' },
    },
  },
  destroy: {
    type: 'object',
    required: ['id', 'deleted'],
    properties: { id: { type: 'integer' }, deleted: { type: 'boolean', enum: [true] } },
  },
}

export const usersSchemas: { index: ApiSchema; store: ApiSchema } = {
  index: {
    type: 'object',
    required: ['items', 'meta'],
    properties: {
      items: { type: 'array', items: userListItemSchema },
      meta: paginationMetaSchema,
    },
  },
  store: {
    type: 'object',
    required: ['user', 'initialPassword'],
    properties: {
      user: managedUserSchema,
      initialPassword: { type: 'string', description: '仅在用户创建时返回一次' },
    },
  },
}
