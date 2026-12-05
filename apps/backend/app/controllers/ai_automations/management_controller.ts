import type { HttpContext } from '@adonisjs/core/http'
import db from '@adonisjs/lucid/services/db'
import { ApiBody, ApiOperation, ApiResponse, ApiSecurity } from '@foadonis/openapi/decorators'
import vine from '@vinejs/vine'
import { DateTime } from 'luxon'

import { automationSchema, managementSchemas } from '#controllers/ai_automations/schemas'
import AiAutomation from '#models/ai_automation'
import AiAutomationRun from '#models/ai_automation_run'
import {
  createAiAutomation,
  serializeAiAutomation,
  setAiAutomationEnabled,
  updateAiAutomation,
} from '#services/ai_automation_service'
import {
  aiAutomationEnabledValidator,
  aiAutomationUpdateValidator,
  aiAutomationValidator,
} from '#validators/ai_automation'

import { dataEnvelope, errorResponseSchema } from '../../openapi/response_schemas.js'

const idValidator = vine.compile(vine.object({ id: vine.number().withoutDecimals().positive() }))

@ApiSecurity('bearerAuth')
export default class AiAutomationManagementController {
  @ApiOperation({ summary: '创建自动化任务' })
  @ApiBody({
    required: true,
    schema: managementSchemas.storeBody,
  })
  @ApiResponse({
    status: 200,
    description: '已创建自动化任务',
    schema: dataEnvelope(automationSchema),
  })
  @ApiResponse({ status: 422, description: '计划或 Webhook 配置无效', schema: errorResponseSchema })
  async store({ request, auth, response, serialize }: HttpContext) {
    const payload = await request.validateUsing(aiAutomationValidator)
    try {
      const automation = await createAiAutomation(auth.getUserOrFail().id, payload)
      return serialize(serializeAiAutomation(automation, true))
    } catch (error) {
      return response.unprocessableEntity({
        message: error instanceof Error ? error.message : '自动化任务无效',
      })
    }
  }

  @ApiOperation({ summary: '更新自动化任务' })
  @ApiBody({
    required: true,
    schema: managementSchemas.updateBody,
  })
  @ApiResponse({
    status: 200,
    description: '已更新自动化任务',
    schema: dataEnvelope(automationSchema),
  })
  @ApiResponse({ status: 404, description: '自动化任务不存在', schema: errorResponseSchema })
  @ApiResponse({ status: 422, description: '计划或 Webhook 配置无效', schema: errorResponseSchema })
  async update({ request, auth, response, serialize }: HttpContext) {
    const { id } = await idValidator.validate({ id: request.param('id') })
    const payload = await request.validateUsing(aiAutomationUpdateValidator)
    let automation: AiAutomation | null = null
    try {
      automation = await db.transaction(async (trx) => {
        const record = await AiAutomation.query({ client: trx })
          .where('id', id)
          .where('user_id', auth.getUserOrFail().id)
          .whereNull('deleted_at')
          .forUpdate()
          .first()
        if (!record) return null
        await updateAiAutomation(record, payload)
        if (!record.enabled) {
          const queuedRuns = await AiAutomationRun.query({ client: trx })
            .where('automation_id', id)
            .where('trigger_kind', 'scheduled')
            .where('status', 'queued')
            .forUpdate()
          if (queuedRuns.length) {
            await trx
              .from('ai_automation_runs')
              .whereIn(
                'id',
                queuedRuns.map(({ id: runId }) => runId)
              )
              .update({
                status: 'cancelled',
                completed_at: DateTime.now().toJSDate(),
                updated_at: DateTime.now().toJSDate(),
                error: '任务已暂停',
              })
          }
        }
        return record
      })
    } catch (error) {
      return response.unprocessableEntity({
        message: error instanceof Error ? error.message : '自动化任务无效',
      })
    }
    if (!automation) return response.notFound()
    return serialize(serializeAiAutomation(automation, true))
  }

  @ApiOperation({ summary: '暂停或恢复自动化任务' })
  @ApiBody({
    required: true,
    schema: managementSchemas.setEnabledBody,
  })
  @ApiResponse({
    status: 200,
    description: '自动化任务状态已更新',
    schema: dataEnvelope(automationSchema),
  })
  @ApiResponse({ status: 404, description: '自动化任务不存在', schema: errorResponseSchema })
  @ApiResponse({ status: 422, description: '计划无效', schema: errorResponseSchema })
  async setEnabled({ request, auth, response, serialize }: HttpContext) {
    const { id } = await idValidator.validate({ id: request.param('id') })
    const payload = await request.validateUsing(aiAutomationEnabledValidator)
    const result = await db.transaction(async (trx) => {
      const automation = await AiAutomation.query({ client: trx })
        .where('id', id)
        .where('user_id', auth.getUserOrFail().id)
        .whereNull('deleted_at')
        .forUpdate()
        .first()
      if (!automation) return { kind: 'missing' as const }
      try {
        await setAiAutomationEnabled(automation, payload.enabled)
      } catch (error) {
        return {
          kind: 'invalid' as const,
          message: error instanceof Error ? error.message : '自动化任务无效',
        }
      }
      if (!payload.enabled) {
        const queuedRuns = await AiAutomationRun.query({ client: trx })
          .where('automation_id', id)
          .where('trigger_kind', 'scheduled')
          .where('status', 'queued')
          .forUpdate()
        if (queuedRuns.length) {
          const now = DateTime.now()
          await trx
            .from('ai_automation_runs')
            .whereIn(
              'id',
              queuedRuns.map(({ id: runId }) => runId)
            )
            .update({
              status: 'cancelled',
              completed_at: now.toJSDate(),
              updated_at: now.toJSDate(),
              error: '任务已暂停',
            })
        }
      }
      return { kind: 'updated' as const, automation }
    })
    if (result.kind === 'missing') return response.notFound()
    if (result.kind === 'invalid') return response.unprocessableEntity({ message: result.message })
    return serialize(serializeAiAutomation(result.automation, true))
  }

  @ApiOperation({ summary: '删除自动化任务' })
  @ApiResponse({
    status: 200,
    description: '自动化任务已删除',
    schema: dataEnvelope(managementSchemas.destroy),
  })
  @ApiResponse({ status: 404, description: '自动化任务不存在', schema: errorResponseSchema })
  @ApiResponse({ status: 409, description: '自动化任务仍在运行', schema: errorResponseSchema })
  async destroy({ request, auth, response, serialize }: HttpContext) {
    const { id } = await idValidator.validate({ id: request.param('id') })
    const result = await db.transaction(async (trx) => {
      const automation = await AiAutomation.query({ client: trx })
        .where('id', id)
        .where('user_id', auth.getUserOrFail().id)
        .whereNull('deleted_at')
        .forUpdate()
        .first()
      if (!automation) return 'missing'
      const activeRuns = await AiAutomationRun.query({ client: trx })
        .where('automation_id', id)
        .whereIn('status', ['queued', 'running'])
        .forUpdate()
      if (activeRuns.some((run) => run.status === 'running')) return 'running'
      const now = DateTime.now()
      automation.enabled = false
      automation.nextRunAt = null
      automation.deletedAt = now
      await automation.save()
      if (activeRuns.length) {
        await trx
          .from('ai_automation_runs')
          .whereIn(
            'id',
            activeRuns.map(({ id: runId }) => runId)
          )
          .where('status', 'queued')
          .update({
            status: 'cancelled',
            completed_at: now.toJSDate(),
            updated_at: now.toJSDate(),
            error: '任务已删除',
          })
      }
      return 'deleted'
    })
    if (result === 'missing') return response.notFound()
    if (result === 'running')
      return response.conflict({ message: '任务正在运行，请完成后再删除。' })
    return serialize({ id, deleted: true })
  }
}
