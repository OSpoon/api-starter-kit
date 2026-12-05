import { Bouncer } from '@adonisjs/bouncer'
import type { HttpContext } from '@adonisjs/core/http'
import db from '@adonisjs/lucid/services/db'
import { ApiOperation, ApiQuery, ApiResponse, ApiSecurity } from '@foadonis/openapi/decorators'
import vine from '@vinejs/vine'
import { DateTime } from 'luxon'

import { access } from '#abilities/main'
import { automationRunSchema, runsSchemas } from '#controllers/ai_automations/schemas'
import AiAutomation from '#models/ai_automation'
import AiAutomationRun from '#models/ai_automation_run'
import { serializeAiAutomation, serializeAiAutomationRun } from '#services/ai_automation_service'
import { clampLimit } from '#support/pagination'
import { aiAutomationRunListValidator } from '#validators/ai_automation'

import { dataEnvelope, errorResponseSchema } from '../../openapi/response_schemas.js'

const idValidator = vine.compile(vine.object({ id: vine.number().withoutDecimals().positive() }))

@ApiSecurity('bearerAuth')
export default class AiAutomationRunsController {
  @ApiOperation({ summary: '获取自动化任务和运行历史' })
  @ApiQuery({ name: 'page', required: false, schema: { type: 'integer', minimum: 1 } })
  @ApiQuery({
    name: 'limit',
    required: false,
    schema: { type: 'integer', minimum: 1, maximum: 50 },
  })
  @ApiResponse({
    status: 200,
    description: '自动化任务和分页运行记录；管理权限可查看投递地址',
    schema: dataEnvelope(runsSchemas.show),
  })
  @ApiResponse({ status: 404, description: '自动化任务不存在', schema: errorResponseSchema })
  async show({ request, auth, response, serialize }: HttpContext) {
    const { id } = await idValidator.validate({ id: request.param('id') })
    const query = await aiAutomationRunListValidator.validate(request.qs())
    const user = auth.getUserOrFail()
    const bouncer = new Bouncer(() => user, { access })
    const canManage = await bouncer.allows('access', 'ai-automations:manage')
    const automation = await AiAutomation.query()
      .where('id', id)
      .where('user_id', user.id)
      .whereNull('deleted_at')
      .first()
    if (!automation) return response.notFound()
    const paginator = await AiAutomationRun.query()
      .where('automation_id', automation.id)
      .where('user_id', user.id)
      .orderBy('created_at', 'desc')
      .paginate(query.page ?? 1, clampLimit(query.limit, 20, 50))
    return serialize({
      automation: serializeAiAutomation(automation, canManage),
      runs: {
        items: paginator.all().map(serializeAiAutomationRun),
        meta: paginator.getMeta(),
      },
    })
  }

  @ApiOperation({ summary: '立即运行自动化任务' })
  @ApiResponse({
    status: 200,
    description: '自动化运行已排队',
    schema: dataEnvelope(automationRunSchema),
  })
  @ApiResponse({ status: 404, description: '自动化任务不存在', schema: errorResponseSchema })
  @ApiResponse({ status: 409, description: '已有运行正在排队或执行', schema: errorResponseSchema })
  async runNow({ request, auth, response, serialize }: HttpContext) {
    const { id } = await idValidator.validate({ id: request.param('id') })
    const user = auth.getUserOrFail()
    const result = await db.transaction(async (trx) => {
      const automation = await AiAutomation.query({ client: trx })
        .where('id', id)
        .where('user_id', user.id)
        .whereNull('deleted_at')
        .forUpdate()
        .first()
      if (!automation) return { kind: 'missing' as const }
      const activeRun = await AiAutomationRun.query({ client: trx })
        .where('automation_id', id)
        .whereIn('status', ['queued', 'running'])
        .forUpdate()
        .first()
      if (activeRun) return { kind: 'active' as const }
      const run = await AiAutomationRun.create(
        {
          automationId: automation.id,
          userId: user.id,
          automationName: automation.name,
          triggerKind: 'manual',
          status: 'queued',
          scheduledFor: DateTime.now(),
          attemptCount: 0,
          summary: null,
          error: null,
          deliveryResults: {},
        },
        { client: trx }
      )
      return { kind: 'queued' as const, run }
    })
    if (result.kind === 'missing') return response.notFound()
    if (result.kind === 'active')
      return response.conflict({ message: '该任务已有运行正在排队或执行。' })
    return serialize(serializeAiAutomationRun(result.run))
  }
}
