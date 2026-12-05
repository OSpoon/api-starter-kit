import type { HttpContext } from '@adonisjs/core/http'
import {
  ApiBody,
  ApiOperation,
  ApiQuery,
  ApiResponse,
  ApiSecurity,
} from '@foadonis/openapi/decorators'
import vine from '@vinejs/vine'

import { getAiAgentModelConfig } from '#ai/runtime/ai_agent_runtime'
import { evaluationRunSchema, runsSchemas } from '#controllers/ai_evaluations/schemas'
import AiEvaluationCase from '#models/ai_evaluation_case'
import AiEvaluationRun from '#models/ai_evaluation_run'
import { queueAiEvaluationRun } from '#services/ai_evaluation_service'
import { clampLimit } from '#support/pagination'
import { aiEvaluationRunListValidator, aiEvaluationRunValidator } from '#validators/ai_evaluation'

import {
  dataEnvelope,
  errorResponseSchema,
  paginatedDataEnvelope,
} from '../../openapi/response_schemas.js'

const idValidator = vine.compile(vine.object({ id: vine.number().withoutDecimals().positive() }))

function serializeRun(run: AiEvaluationRun) {
  return {
    id: run.id,
    status: run.status,
    modelId: run.modelId,
    caseIds: run.caseIds ?? [],
    totalCases: run.totalCases,
    completedCases: run.completedCases,
    score: run.score,
    results: run.results ?? [],
    error: run.error,
    startedAt: run.startedAt?.toISO() ?? null,
    completedAt: run.completedAt?.toISO() ?? null,
    createdAt: run.createdAt.toISO() ?? '',
  }
}

@ApiSecurity('bearerAuth')
export default class AiEvaluationRunsController {
  @ApiOperation({ summary: '获取测评运行历史' })
  @ApiQuery({ name: 'page', required: false, schema: { type: 'integer', minimum: 1 } })
  @ApiQuery({
    name: 'limit',
    required: false,
    schema: { type: 'integer', minimum: 1, maximum: 100 },
  })
  @ApiResponse({
    status: 200,
    description: '测评运行分页历史',
    schema: paginatedDataEnvelope(evaluationRunSchema),
  })
  async runsIndex({ request, serialize }: HttpContext) {
    const payload = await aiEvaluationRunListValidator.validate(request.qs())
    const paginator = await AiEvaluationRun.query()
      .orderBy('created_at', 'desc')
      .paginate(payload.page ?? 1, clampLimit(payload.limit, 10, 100))
    return serialize({ items: paginator.all().map(serializeRun), meta: paginator.getMeta() })
  }

  @ApiOperation({ summary: '获取单条测评的历史得分和回复' })
  @ApiQuery({ name: 'page', required: false, schema: { type: 'integer', minimum: 1 } })
  @ApiQuery({
    name: 'limit',
    required: false,
    schema: { type: 'integer', minimum: 1, maximum: 100 },
  })
  @ApiResponse({
    status: 200,
    description: '单条测评的分页历史结果',
    schema: paginatedDataEnvelope(runsSchemas.caseHistory),
  })
  async caseHistory({ request, serialize }: HttpContext) {
    const { id: caseId } = await idValidator.validate({ id: request.param('id') })
    const payload = await aiEvaluationRunListValidator.validate(request.qs())
    const paginator = await AiEvaluationRun.query()
      .whereRaw('results @> ?::jsonb', [JSON.stringify([{ caseId }])])
      .orderBy('created_at', 'desc')
      .orderBy('id', 'desc')
      .paginate(payload.page ?? 1, clampLimit(payload.limit, 20, 20))

    const items = paginator.all().flatMap((run) => {
      const result = (run.results ?? []).find((item) => item.caseId === caseId)
      if (!result) return []
      return [
        {
          runId: run.id,
          modelId: run.modelId,
          status: run.status,
          createdAt: run.createdAt.toISO() ?? '',
          completedAt: run.completedAt?.toISO() ?? null,
          result,
        },
      ]
    })
    return serialize({ items, meta: paginator.getMeta() })
  }

  @ApiOperation({ summary: '启动测评' })
  @ApiBody({ type: () => aiEvaluationRunValidator, required: true })
  @ApiResponse({
    status: 200,
    description: '测评任务已排队',
    schema: dataEnvelope(evaluationRunSchema),
  })
  @ApiResponse({ status: 409, description: '已有测评任务正在运行', schema: errorResponseSchema })
  @ApiResponse({ status: 422, description: '测评条目集合无效', schema: errorResponseSchema })
  async run({ request, auth, response, serialize }: HttpContext) {
    const payload = await aiEvaluationRunValidator.validate(request.all())
    const activeRun = await AiEvaluationRun.query().whereIn('status', ['queued', 'running']).first()
    if (activeRun) return response.conflict({ message: '已有测评任务正在运行。' })

    let cases: AiEvaluationCase[]
    if (payload.caseIds?.length) {
      const caseIds = [...new Set(payload.caseIds)]
      if (caseIds.length !== payload.caseIds.length) {
        return response.unprocessableEntity({ message: '测评条目不能重复。' })
      }
      cases = await AiEvaluationCase.query()
        .whereRaw('id = ANY(?::integer[])', [caseIds])
        .orderBy('id', 'asc')
      if (cases.length !== caseIds.length) {
        return response.unprocessableEntity({ message: '包含不存在的测评条目。' })
      }
    } else {
      cases = await AiEvaluationCase.query().orderBy('id', 'asc')
    }
    if (!cases.length) return response.unprocessableEntity({ message: '请先添加测评条目。' })

    const model = await getAiAgentModelConfig()
    const run = await AiEvaluationRun.create({
      userId: auth.getUserOrFail().id,
      status: 'queued',
      modelId: model.modelId,
      caseIds: cases.map(({ id }) => id),
      totalCases: cases.length,
      completedCases: 0,
      score: null,
      results: [],
      error: null,
      startedAt: null,
      completedAt: null,
    })
    await queueAiEvaluationRun(run.id)
    return serialize(serializeRun(run))
  }

  @ApiOperation({ summary: '获取测评运行详情' })
  @ApiResponse({
    status: 200,
    description: '测评运行进度和对照评分',
    schema: dataEnvelope(evaluationRunSchema),
  })
  @ApiResponse({ status: 404, description: '测评运行不存在', schema: errorResponseSchema })
  async showRun({ request, serialize }: HttpContext) {
    const { id } = await idValidator.validate({ id: request.param('id') })
    const run = await AiEvaluationRun.findOrFail(id)
    return serialize(serializeRun(run))
  }
}
