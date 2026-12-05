import { type ApiSchema, authenticatedUserSchema } from '../../openapi/response_schemas.js'

export const accessTokensSchemas: { store: ApiSchema; destroy: ApiSchema } = {
  store: {
    oneOf: [
      {
        type: 'object',
        required: ['requiresTwoFactor', 'tempToken', 'requiresPasswordChange'],
        properties: {
          requiresTwoFactor: { type: 'boolean', enum: [true] },
          tempToken: { type: 'string' },
          requiresPasswordChange: { type: 'boolean' },
        },
      },
      {
        type: 'object',
        required: ['user', 'token', 'requiresPasswordChange'],
        properties: {
          user: authenticatedUserSchema,
          token: { type: 'string' },
          requiresPasswordChange: { type: 'boolean' },
        },
      },
    ],
  },
  destroy: {
    type: 'object',
    required: ['message'],
    properties: { message: { type: 'string' } },
  },
}
