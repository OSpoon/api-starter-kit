import {
  type ApiBodySchema,
  type ApiSchema,
  authenticatedUserSchema,
} from '../../openapi/response_schemas.js'

export const githubOauthSchemas: {
  redirect: ApiSchema
  callback: ApiSchema
  beginLink: ApiSchema
} = {
  redirect: {
    type: 'string',
  },
  callback: {
    type: 'string',
  },
  beginLink: {
    type: 'object',
    required: ['url'],
    properties: { url: { type: 'string', format: 'uri' } },
  },
}

export const loginSchemas: {
  complete: ApiSchema
  exchangeBody: ApiBodySchema
  exchange: ApiSchema
} = {
  complete: {
    type: 'object',
    required: ['requiresPasswordChange'],
    properties: {
      user: authenticatedUserSchema,
      token: { type: 'string' },
      requiresTwoFactor: { type: 'boolean' },
      tempToken: { type: 'string' },
      requiresPasswordChange: { type: 'boolean' },
    },
  },
  exchangeBody: {
    type: 'object',
    properties: { code: { type: 'string', minLength: 1 } },
  },
  exchange: {
    type: 'object',
    required: ['requiresPasswordChange'],
    properties: {
      user: authenticatedUserSchema,
      token: { type: 'string' },
      requiresTwoFactor: { type: 'boolean' },
      tempToken: { type: 'string' },
      requiresPasswordChange: { type: 'boolean' },
    },
  },
}
