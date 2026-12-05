import { type ApiSchema, authenticatedUserSchema } from '../../openapi/response_schemas.js'

export const twoFactorAuthSchemas: { generate: ApiSchema; enable: ApiSchema; verify: ApiSchema } = {
  generate: {
    type: 'object',
    required: ['secret', 'qrCode'],
    properties: {
      secret: { type: 'string', description: '启用 2FA 后不可再次读取' },
      qrCode: { type: 'string', format: 'uri' },
    },
  },
  enable: {
    type: 'object',
    required: ['user', 'recoveryCodes'],
    properties: {
      user: authenticatedUserSchema,
      recoveryCodes: { type: 'array', items: { type: 'string' } },
    },
  },
  verify: {
    type: 'object',
    required: ['user', 'token'],
    properties: {
      user: authenticatedUserSchema,
      token: { type: 'string' },
    },
  },
}
