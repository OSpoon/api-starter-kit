import { Bouncer } from '@adonisjs/bouncer'
import type { HttpContext } from '@adonisjs/core/http'
import db from '@adonisjs/lucid/services/db'
import {
  ApiBody,
  ApiOperation,
  ApiQuery,
  ApiResponse,
  ApiSecurity,
} from '@foadonis/openapi/decorators'
import { DateTime } from 'luxon'

import { access } from '#abilities/main'
import { aiAutomationsSchemas } from '#controllers/ai_automations/schemas'
import AiAutomation from '#models/ai_automation'
import { getNextAiAutomationRunTimes } from '#services/ai_automation_schedule'
import { serializeAiAutomation } from '#services/ai_automation_service'
import { clampLimit } from '#support/pagination'
import {
  aiAutomationListValidator,
  aiAutomationSchedulePreviewValidator,
} from '#validators/ai_automation'

import {
  dataEnvelope,
  errorResponseSchema,
  paginatedDataEnvelope,
} from '../../openapi/response_schemas.js'

@ApiSecurity('bearerAuth')
export default class AiAutomationsController {
  @ApiBody({
    required: true,
    schema: aiAutomationsSchemas.previewBody,
  })
  @ApiOperation({ summary: '预览 CRON 表达式的下三次执行时间' })
  @ApiResponse({
    status: 200,
    description: '按服务器当前时区计算的下三次执行时间',
    schema: dataEnvelope(aiAutomationsSchemas.preview),
  })
  @ApiResponse({ status: 422, description: 'CRON 表达式无效', schema: errorResponseSchema })
  async preview({ request, response, serialize }: HttpContext) {
    const { cron } = await request.validateUsing(aiAutomationSchedulePreviewValidator)
    const timezone = DateTime.local().zoneName || 'UTC'
    try {
      return serialize({
        times: getNextAiAutomationRunTimes(cron, timezone).map((runAt) =>
          runAt.toFormat('yyyy-MM-dd HH:mm:ss')
        ),
      })
    } catch (error) {
      return response.unprocessableEntity({
        message: error instanceof Error ? error.message : 'CRON 表达式无效',
      })
    }
  }

  @ApiOperation({ summary: '获取当前用户的自动化任务' })
  @ApiQuery({ name: 'page', required: false, schema: { type: 'integer', minimum: 1 } })
  @ApiQuery({
    name: 'limit',
    required: false,
    schema: { type: 'integer', minimum: 1, maximum: 100 },
  })
  @ApiResponse({
    status: 200,
    description: '分页自动化任务列表；管理权限可查看投递地址',
    schema: paginatedDataEnvelope(aiAutomationsSchemas.index),
  })
  @ApiQuery({ name: 'name', required: false, schema: { type: 'string', maxLength: 120 } })
  @ApiQuery({ name: 'schedule', required: false, schema: { type: 'string', maxLength: 120 } })
  async index({ request, auth, serialize }: HttpContext) {
    const payload = await aiAutomationListValidator.validate(request.qs())
    const user = auth.getUserOrFail()
    const bouncer = new Bouncer(() => user, { access })
    const canManage = await bouncer.allows('access', 'ai-automations:manage')
    const query = AiAutomation.query().where('user_id', user.id).whereNull('deleted_at')
    if (payload.name) query.whereILike('name', `%${payload.name}%`)
    if (payload.schedule) query.whereILike('schedule_cron', `%${payload.schedule}%`)
    const paginator = await query
      .orderBy('updated_at', 'desc')
      .paginate(payload.page ?? 1, clampLimit(payload.limit, 20, 100))
    const automations = paginator.all()
    const latestRuns = automations.length
      ? await db
          .from('ai_automation_runs')
          .distinctOn('automation_id')
          .select('id', 'automation_id', 'status', 'created_at')
          .where('user_id', user.id)
          .whereIn(
            'automation_id',
            automations.map(({ id }) => id)
          )
          .orderBy('automation_id')
          .orderBy('created_at', 'desc')
          .orderBy('id', 'desc')
      : []
    const latestRunByAutomationId = new Map(
      latestRuns.map((run) => [run.automation_id as number, run])
    )
    return serialize({
      items: automations.map((automation) => ({
        ...serializeAiAutomation(automation, canManage),
        latestRun: latestRunByAutomationId.has(automation.id)
          ? {
              id: latestRunByAutomationId.get(automation.id)!.id,
              status: latestRunByAutomationId.get(automation.id)!.status,
              createdAt: latestRunByAutomationId.get(automation.id)!.created_at,
            }
          : null,
      })),
      meta: paginator.getMeta(),
    })
  }
}
