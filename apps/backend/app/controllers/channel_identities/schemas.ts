import type { ApiSchema } from '../../openapi/response_schemas.js'

export const channelIdentitiesSchemas: {
  bind: ApiSchema
  unbindWecom: ApiSchema
  unbindFeishu: ApiSchema
  unbindDingtalk: ApiSchema
} = {
  bind: {
    type: 'object',
    required: ['bound', 'channel', 'externalTenantId', 'externalUserId'],
    properties: {
      bound: { type: 'boolean', enum: [true] },
      channel: { type: 'string', enum: ['wecom', 'feishu', 'dingtalk'] },
      externalTenantId: { type: 'string', nullable: true },
      externalUserId: { type: 'string' },
    },
  },
  unbindWecom: {
    type: 'object',
    required: ['unbound', 'channel'],
    properties: {
      unbound: { type: 'boolean', enum: [true] },
      channel: { type: 'string', enum: ['wecom'] },
    },
  },
  unbindFeishu: {
    type: 'object',
    required: ['unbound', 'channel'],
    properties: {
      unbound: { type: 'boolean', enum: [true] },
      channel: { type: 'string', enum: ['feishu'] },
    },
  },
  unbindDingtalk: {
    type: 'object',
    required: ['unbound', 'channel'],
    properties: {
      unbound: { type: 'boolean', enum: [true] },
      channel: { type: 'string', enum: ['dingtalk'] },
    },
  },
}
