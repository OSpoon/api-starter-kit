import type { HttpContext } from '@adonisjs/core/http'
import {
  ApiBody,
  ApiOperation,
  ApiParam,
  ApiResponse,
  ApiSecurity,
} from '@foadonis/openapi/decorators'

import MailTemplate from '#models/mail_template'
import { recordAuditEvent } from '#services/audit_log'
import {
  MailNotConfiguredError,
  renderMailTemplate,
  sendTemplatedMail,
  serializeMailTemplate,
} from '#services/mail_service'
import {
  createMailTemplateValidator,
  sendTestTemplateMailValidator,
  updateMailTemplateValidator,
} from '#validators/mail'

import { dataEnvelope, errorResponseSchema } from '../../openapi/response_schemas.js'

const mailTemplateSchema = {
  type: 'object' as const,
  required: [
    'id',
    'code',
    'name',
    'description',
    'subject',
    'bodyMarkdown',
    'variables',
    'isSystem',
    'createdAt',
    'updatedAt',
  ],
  properties: {
    id: { type: 'integer' as const },
    code: { type: 'string' as const },
    name: { type: 'string' as const },
    description: { type: 'string' as const, nullable: true },
    subject: { type: 'string' as const },
    bodyMarkdown: { type: 'string' as const },
    variables: { type: 'array' as const, items: { type: 'string' as const } },
    isSystem: { type: 'boolean' as const },
    createdAt: { type: 'string' as const, nullable: true, format: 'date-time' },
    updatedAt: { type: 'string' as const, nullable: true, format: 'date-time' },
  },
}

@ApiSecurity('bearerAuth')
export default class MailTemplatesController {
  @ApiOperation({ summary: '获取邮件模板列表' })
  @ApiResponse({
    status: 200,
    description: '全部邮件模板列表',
    schema: dataEnvelope({ type: 'array', items: mailTemplateSchema }),
  })
  async index({ serialize }: HttpContext) {
    const items = await MailTemplate.query().orderBy('is_system', 'desc').orderBy('id', 'asc')
    return serialize(items.map(serializeMailTemplate))
  }

  @ApiOperation({ summary: '创建自定义邮件模板' })
  @ApiBody({
    required: true,
    schema: {
      type: 'object',
      required: ['code', 'name', 'subject', 'bodyMarkdown'],
      properties: {
        code: { type: 'string', minLength: 2, maxLength: 64 },
        name: { type: 'string', minLength: 1, maxLength: 120 },
        description: { type: 'string', nullable: true, maxLength: 500 },
        subject: { type: 'string', minLength: 1, maxLength: 255 },
        bodyMarkdown: { type: 'string', minLength: 1, maxLength: 20000 },
        variables: { type: 'array', items: { type: 'string' } },
      },
    },
  })
  @ApiResponse({
    status: 200,
    description: '已创建的邮件模板',
    schema: dataEnvelope(mailTemplateSchema),
  })
  @ApiResponse({ status: 409, description: '模板编码已存在', schema: errorResponseSchema })
  async store(ctx: HttpContext) {
    const { auth, request, response, serialize } = ctx
    const payload = await request.validateUsing(createMailTemplateValidator)
    const existing = await MailTemplate.findBy('code', payload.code)
    if (existing) {
      return response.conflict({ message: '模板编码已存在' })
    }
    const template = await MailTemplate.create({
      code: payload.code,
      name: payload.name,
      description: payload.description ?? null,
      subject: payload.subject,
      bodyMarkdown: payload.bodyMarkdown,
      variables: payload.variables ?? [],
      isSystem: false,
    })
    await recordAuditEvent(ctx, {
      actorUserId: auth.getUserOrFail().id,
      action: 'mail_template.created',
      targetType: 'mail_template',
      targetId: template.id,
      metadata: { code: template.code },
    })
    return serialize(serializeMailTemplate(template))
  }

  @ApiOperation({ summary: '更新邮件模板' })
  @ApiParam({ name: 'id', required: true, schema: { type: 'integer', minimum: 1 } })
  @ApiBody({
    required: true,
    schema: {
      type: 'object',
      required: ['name', 'subject', 'bodyMarkdown'],
      properties: {
        name: { type: 'string', minLength: 1, maxLength: 120 },
        description: { type: 'string', nullable: true, maxLength: 500 },
        subject: { type: 'string', minLength: 1, maxLength: 255 },
        bodyMarkdown: { type: 'string', minLength: 1, maxLength: 20000 },
        variables: { type: 'array', items: { type: 'string' } },
      },
    },
  })
  @ApiResponse({
    status: 200,
    description: '更新后的邮件模板',
    schema: dataEnvelope(mailTemplateSchema),
  })
  @ApiResponse({ status: 404, description: '模板不存在', schema: errorResponseSchema })
  async update(ctx: HttpContext) {
    const { auth, params, request, serialize } = ctx
    const template = await MailTemplate.findOrFail(params.id)
    const payload = await request.validateUsing(updateMailTemplateValidator)
    template.merge({
      name: payload.name,
      description: payload.description ?? null,
      subject: payload.subject,
      bodyMarkdown: payload.bodyMarkdown,
      ...(payload.variables !== undefined ? { variables: payload.variables } : {}),
    })
    await template.save()
    await recordAuditEvent(ctx, {
      actorUserId: auth.getUserOrFail().id,
      action: 'mail_template.updated',
      targetType: 'mail_template',
      targetId: template.id,
      metadata: { code: template.code },
    })
    return serialize(serializeMailTemplate(template))
  }

  @ApiOperation({ summary: '删除自定义邮件模板' })
  @ApiParam({ name: 'id', required: true, schema: { type: 'integer', minimum: 1 } })
  @ApiResponse({
    status: 200,
    description: '模板已删除',
    schema: dataEnvelope({
      type: 'object',
      required: ['id', 'deleted'],
      properties: { id: { type: 'integer' }, deleted: { type: 'boolean' } },
    }),
  })
  @ApiResponse({ status: 409, description: '系统内置模板不可删除', schema: errorResponseSchema })
  async destroy(ctx: HttpContext) {
    const { auth, params, response, serialize } = ctx
    const template = await MailTemplate.findOrFail(params.id)
    if (template.isSystem) {
      return response.conflict({ message: '系统内置邮件模板不可删除' })
    }
    const code = template.code
    await template.delete()
    await recordAuditEvent(ctx, {
      actorUserId: auth.getUserOrFail().id,
      action: 'mail_template.deleted',
      targetType: 'mail_template',
      targetId: template.id,
      metadata: { code },
    })
    return serialize({ id: template.id, deleted: true })
  }

  @ApiOperation({ summary: '发送测试模板邮件' })
  @ApiParam({ name: 'id', required: true, schema: { type: 'integer', minimum: 1 } })
  @ApiBody({
    required: true,
    schema: {
      type: 'object',
      required: ['to'],
      properties: {
        to: { type: 'string', format: 'email', maxLength: 254 },
        variables: { type: 'object', additionalProperties: { type: 'string' } },
      },
    },
  })
  @ApiResponse({
    status: 200,
    description: '测试模板邮件发送成功',
    schema: dataEnvelope({
      type: 'object',
      required: ['sent'],
      properties: { sent: { type: 'boolean' } },
    }),
  })
  @ApiResponse({
    status: 422,
    description: '邮件服务未配置或发送失败',
    schema: errorResponseSchema,
  })
  async test(ctx: HttpContext) {
    const { auth, params, request, response, serialize } = ctx
    const template = await MailTemplate.findOrFail(params.id)
    const payload = await request.validateUsing(sendTestTemplateMailValidator)
    const mergedVars: Record<string, string | number> = {}
    for (const key of template.variables ?? []) {
      mergedVars[key] = payload.variables?.[key] ?? `[${key}]`
    }
    if (payload.variables) {
      Object.assign(mergedVars, payload.variables)
    }
    renderMailTemplate(template, mergedVars)
    try {
      await sendTemplatedMail({
        to: payload.to,
        templateCode: template.code,
        variables: mergedVars,
      })
      await recordAuditEvent(ctx, {
        actorUserId: auth.getUserOrFail().id,
        action: 'mail_template.tested',
        targetType: 'mail_template',
        targetId: template.id,
        outcome: 'success',
        metadata: { code: template.code },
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
