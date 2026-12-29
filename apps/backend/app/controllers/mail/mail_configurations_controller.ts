import type { HttpContext } from '@adonisjs/core/http'
import { ApiBody, ApiOperation, ApiResponse, ApiSecurity } from '@foadonis/openapi/decorators'

import { recordAuditEvent } from '#services/audit_log'
import {
  getMailConfiguration,
  MailNotConfiguredError,
  sendTestMail,
  serializeMailConfiguration,
  updateMailConfiguration,
} from '#services/mail_service'
import { sendTestMailValidator, updateMailConfigurationValidator } from '#validators/mail'

import { dataEnvelope, errorResponseSchema } from '../../openapi/response_schemas.js'

const mailConfigurationSchema = {
  type: 'object' as const,
  required: [
    'enabled',
    'host',
    'port',
    'secure',
    'username',
    'passwordConfigured',
    'fromAddress',
    'fromName',
    'updatedAt',
  ],
  properties: {
    enabled: { type: 'boolean' as const },
    host: { type: 'string' as const, nullable: true },
    port: { type: 'integer' as const, minimum: 1, maximum: 65535 },
    secure: { type: 'boolean' as const },
    username: { type: 'string' as const, nullable: true },
    passwordConfigured: { type: 'boolean' as const },
    fromAddress: { type: 'string' as const, nullable: true, format: 'email' },
    fromName: { type: 'string' as const, nullable: true },
    updatedAt: { type: 'string' as const, nullable: true, format: 'date-time' },
  },
}

@ApiSecurity('bearerAuth')
export default class MailConfigurationsController {
  @ApiOperation({ summary: '获取邮件（SMTP）配置' })
  @ApiResponse({
    status: 200,
    description: '脱敏后的邮件配置（不返回明文密码）',
    schema: dataEnvelope(mailConfigurationSchema),
  })
  async show({ serialize }: HttpContext) {
    const config = await getMailConfiguration()
    return serialize(serializeMailConfiguration(config))
  }

  @ApiOperation({ summary: '更新邮件（SMTP）配置' })
  @ApiBody({
    required: true,
    schema: {
      type: 'object',
      required: ['enabled', 'port', 'secure'],
      properties: {
        enabled: { type: 'boolean' },
        host: { type: 'string', nullable: true, maxLength: 255 },
        port: { type: 'integer', minimum: 1, maximum: 65535 },
        secure: { type: 'boolean' },
        username: { type: 'string', nullable: true, maxLength: 255 },
        password: { type: 'string', nullable: true, maxLength: 500 },
        fromAddress: { type: 'string', nullable: true, format: 'email', maxLength: 254 },
        fromName: { type: 'string', nullable: true, maxLength: 120 },
      },
    },
  })
  @ApiResponse({
    status: 200,
    description: '更新后的邮件配置',
    schema: dataEnvelope(mailConfigurationSchema),
  })
  @ApiResponse({ status: 422, description: '参数校验失败', schema: errorResponseSchema })
  async update(ctx: HttpContext) {
    const { auth, request, serialize } = ctx
    const payload = await request.validateUsing(updateMailConfigurationValidator)
    const config = await updateMailConfiguration(payload)
    await recordAuditEvent(ctx, {
      actorUserId: auth.getUserOrFail().id,
      action: 'mail_configuration.updated',
      targetType: 'mail_configuration',
      targetId: config.id,
      metadata: { enabled: config.enabled, host: config.host, port: config.port },
    })
    return serialize(serializeMailConfiguration(config))
  }

  @ApiOperation({ summary: '发送测试邮件' })
  @ApiBody({
    required: true,
    schema: {
      type: 'object',
      required: ['to'],
      properties: { to: { type: 'string', format: 'email', maxLength: 254 } },
    },
  })
  @ApiResponse({
    status: 200,
    description: '测试邮件发送成功',
    schema: dataEnvelope({
      type: 'object',
      required: ['sent'],
      properties: { sent: { type: 'boolean' } },
    }),
  })
  @ApiResponse({
    status: 422,
    description: '邮件配置不完整或发送失败',
    schema: errorResponseSchema,
  })
  async test(ctx: HttpContext) {
    const { auth, request, response, serialize } = ctx
    const payload = await request.validateUsing(sendTestMailValidator)
    try {
      await sendTestMail(payload.to)
      await recordAuditEvent(ctx, {
        actorUserId: auth.getUserOrFail().id,
        action: 'mail_configuration.tested',
        targetType: 'mail_configuration',
        targetId: 1,
        outcome: 'success',
      })
      return serialize({ sent: true })
    } catch (error) {
      if (error instanceof MailNotConfiguredError) {
        return response.unprocessableEntity({ message: error.message })
      }
      return response.unprocessableEntity({
        message: error instanceof Error ? `发送测试邮件失败：${error.message}` : '发送测试邮件失败',
      })
    }
  }
}
