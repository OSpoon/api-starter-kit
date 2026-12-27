import type { HttpContext } from '@adonisjs/core/http'
import db from '@adonisjs/lucid/services/db'
import { aiRisk } from '@api-starter-kit/ai-chat-contract/approval'
import {
  ApiBody,
  ApiOperation,
  ApiParam,
  ApiQuery,
  ApiResponse,
  ApiSecurity,
} from '@foadonis/openapi/decorators'
import { DateTime } from 'luxon'

import AiAutomation from '#models/ai_automation'
import AiWorkflow from '#models/ai_workflow'
import AiWorkflowRun from '#models/ai_workflow_run'
import AiWorkflowVersion from '#models/ai_workflow_version'
import {
  cancelActiveWorkflowRun,
  expireStaleWorkflowRuns,
  listAvailableWorkflowTools,
  resumeWorkflowRun,
  startWorkflowRun,
} from '#services/ai_workflow_runner_service'
import { recordAuditEvent } from '#services/audit_log'
import { clampLimit } from '#support/pagination'
import {
  createAiWorkflowValidator,
  listAiWorkflowsValidator,
  publishAiWorkflowValidator,
  resumeAiWorkflowRunValidator,
  rollbackAiWorkflowValidator,
  runAiWorkflowValidator,
  updateAiWorkflowValidator,
} from '#validators/ai_workflow_validator'

import {
  dataEnvelope,
  errorResponseSchema,
  paginatedDataEnvelope,
} from '../openapi/response_schemas.js'

const workflowGraphSchema = {
  type: 'object' as const,
  properties: {
    nodes: {
      type: 'array' as const,
      items: {
        type: 'object' as const,
        properties: {
          id: { type: 'string' as const, minLength: 1, maxLength: 120 },
          type: {
            type: 'string' as const,
            enum: [
              'start',
              'llm',
              'tool',
              'transform',
              'condition',
              'loop',
              'fail',
              'confirm',
              'end',
            ],
          },
          label: { type: 'string' as const, maxLength: 120 },
          position: {
            type: 'object' as const,
            properties: { x: { type: 'number' as const }, y: { type: 'number' as const } },
            required: ['x', 'y'],
          },
          data: {
            type: 'object' as const,
            additionalProperties: true,
            description:
              '节点配置。loop.maxIterations 为 1–10 的整数（默认 3），outputKey 绑定计数；fail.message 为失败信息模板；tool.outputSource 可选 text（默认）或 details（结构化结果，错误转入 error 分支）；llm.responseFormat=json 时解析 JSON 并按可选 outputSchema 校验。',
          },
        },
        required: ['id', 'type', 'position'],
      },
    },
    edges: { type: 'array' as const, items: { type: 'object' as const } },
    viewport: {
      type: 'object' as const,
      properties: {
        x: { type: 'number' as const },
        y: { type: 'number' as const },
        zoom: { type: 'number' as const },
      },
    },
  },
  required: ['nodes', 'edges'],
}

const workflowMetricsSchema = {
  type: 'object' as const,
  properties: {
    totalRuns: { type: 'integer' as const },
    successRate: { type: 'integer' as const, nullable: true },
    avgDurationMs: { type: 'integer' as const, nullable: true },
    lastRunStatus: { type: 'string' as const, nullable: true },
    lastRunAt: { type: 'string' as const, format: 'date-time', nullable: true },
  },
}

const workflowDtoSchema = {
  type: 'object' as const,
  properties: {
    id: { type: 'integer' as const },
    userId: { type: 'integer' as const, nullable: true },
    isBuiltin: { type: 'boolean' as const },
    code: { type: 'string' as const },
    name: { type: 'string' as const },
    description: { type: 'string' as const, nullable: true },
    status: { type: 'string' as const, enum: ['enabled', 'disabled'] },
    version: { type: 'integer' as const },
    publishedVersion: { type: 'integer' as const, nullable: true },
    publishedAt: { type: 'string' as const, format: 'date-time', nullable: true },
    hasUnpublishedChanges: { type: 'boolean' as const },
    graph: workflowGraphSchema,
    metrics: workflowMetricsSchema,
    createdAt: { type: 'string' as const, format: 'date-time' },
    updatedAt: { type: 'string' as const, format: 'date-time' },
  },
  required: [
    'id',
    'userId',
    'isBuiltin',
    'code',
    'name',
    'status',
    'version',
    'hasUnpublishedChanges',
    'graph',
    'createdAt',
    'updatedAt',
  ],
}

const workflowVersionDtoSchema = {
  type: 'object' as const,
  properties: {
    id: { type: 'integer' as const },
    workflowId: { type: 'integer' as const },
    version: { type: 'integer' as const },
    note: { type: 'string' as const, nullable: true },
    createdBy: { type: 'integer' as const, nullable: true },
    createdAt: { type: 'string' as const, format: 'date-time' },
  },
  required: ['id', 'workflowId', 'version', 'createdAt'],
}

const workflowRunDtoSchema = {
  type: 'object' as const,
  properties: {
    id: { type: 'integer' as const },
    workflowId: { type: 'integer' as const, nullable: true },
    workflowName: { type: 'string' as const },
    workflowVersion: { type: 'integer' as const, nullable: true },
    status: {
      type: 'string' as const,
      enum: ['running', 'waiting_confirmation', 'completed', 'failed', 'cancelled', 'expired'],
    },
    currentNodeId: { type: 'string' as const, nullable: true },
    input: { type: 'object' as const },
    trace: { type: 'array' as const, items: { type: 'object' as const } },
    output: { type: 'string' as const, nullable: true },
    error: { type: 'string' as const, nullable: true },
    promptTokens: { type: 'integer' as const },
    completionTokens: { type: 'integer' as const },
    totalTokens: { type: 'integer' as const },
    durationMs: { type: 'integer' as const, nullable: true },
    startedAt: { type: 'string' as const, format: 'date-time' },
    completedAt: { type: 'string' as const, format: 'date-time', nullable: true },
  },
  required: ['id', 'workflowName', 'status', 'input', 'trace', 'startedAt'],
}

interface WorkflowMetrics {
  totalRuns: number
  successRate: number | null
  avgDurationMs: number | null
  lastRunStatus: string | null
  lastRunAt: string | null
}

function stableCanonicalize(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(stableCanonicalize)
  }
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {}
    for (const key of Object.keys(value as Record<string, unknown>).sort()) {
      const entry = (value as Record<string, unknown>)[key]
      if (entry !== undefined) {
        out[key] = stableCanonicalize(entry)
      }
    }
    return out
  }
  return value
}

function normalizeGraphForDiff(graph: AiWorkflow['graph'] | null) {
  if (!graph) return null
  return stableCanonicalize({
    nodes: (graph.nodes ?? []).map(({ id, type, label, data }) => ({
      id,
      type,
      label: label ?? '',
      data: data ?? {},
    })),
    edges: (graph.edges ?? []).map(
      ({ id, source, target, sourceHandle, targetHandle, label, condition }) => ({
        id,
        source,
        target,
        sourceHandle: sourceHandle ?? null,
        targetHandle: targetHandle ?? null,
        label: label ?? '',
        condition: condition ?? '',
      })
    ),
  })
}

function serializeWorkflow(workflow: AiWorkflow, metrics?: WorkflowMetrics) {
  const hasUnpublishedChanges =
    workflow.publishedVersion === null ||
    !workflow.publishedGraph ||
    JSON.stringify(normalizeGraphForDiff(workflow.graph)) !==
      JSON.stringify(normalizeGraphForDiff(workflow.publishedGraph))

  return {
    id: workflow.id,
    userId: workflow.userId,
    isBuiltin: workflow.isBuiltin === true,
    code: workflow.code,
    name: workflow.name,
    description: workflow.description,
    status: workflow.status,
    version: workflow.version,
    publishedVersion: workflow.publishedVersion ?? null,
    publishedAt: workflow.publishedAt?.toISO() ?? null,
    hasUnpublishedChanges,
    graph: workflow.graph,
    ...(metrics ? { metrics } : {}),
    createdAt: workflow.createdAt.toISO(),
    updatedAt: workflow.updatedAt.toISO(),
  }
}

function serializeWorkflowVersion(v: AiWorkflowVersion) {
  return {
    id: v.id,
    workflowId: v.workflowId,
    version: v.version,
    note: v.note,
    createdBy: v.createdBy,
    createdAt: v.createdAt.toISO(),
  }
}

function serializeWorkflowRun(run: AiWorkflowRun) {
  return {
    id: run.id,
    workflowId: run.workflowId,
    workflowName: run.workflowName,
    workflowVersion: run.workflowVersion ?? null,
    status: run.status,
    currentNodeId: run.currentNodeId,
    input: run.input,
    trace: run.trace,
    output: run.output,
    error: run.error,
    promptTokens: run.promptTokens ?? 0,
    completionTokens: run.completionTokens ?? 0,
    totalTokens: run.totalTokens ?? 0,
    durationMs: run.durationMs ?? null,
    startedAt: run.startedAt.toISO(),
    completedAt: run.completedAt?.toISO() ?? null,
  }
}

async function loadWorkflowMetricsMap(
  workflowIds: number[]
): Promise<Map<number, WorkflowMetrics>> {
  const result = new Map<number, WorkflowMetrics>()
  if (workflowIds.length === 0) return result

  const aggRows = await db
    .from('ai_workflow_runs')
    .whereIn('workflow_id', workflowIds)
    .groupBy('workflow_id')
    .select(
      'workflow_id',
      db.raw('COUNT(*)::int as total_runs'),
      db.raw("COUNT(*) FILTER (WHERE status = 'completed')::int as completed_runs"),
      db.raw('AVG(duration_ms)::int as avg_duration_ms')
    )

  const latestRows = await db
    .from('ai_workflow_runs')
    .whereIn('workflow_id', workflowIds)
    .distinctOn('workflow_id')
    .orderBy('workflow_id', 'asc')
    .orderBy('created_at', 'desc')
    .select('workflow_id', 'status', 'created_at')

  const latestByWorkflow = new Map<number, { status: string; createdAt: string | null }>()
  for (const row of latestRows) {
    latestByWorkflow.set(Number(row.workflow_id), {
      status: String(row.status),
      createdAt:
        row.created_at instanceof Date
          ? row.created_at.toISOString()
          : typeof row.created_at === 'string'
            ? row.created_at
            : null,
    })
  }

  for (const row of aggRows) {
    const wfId = Number(row.workflow_id)
    const totalRuns = Number(row.total_runs) || 0
    const completedRuns = Number(row.completed_runs) || 0
    const latest = latestByWorkflow.get(wfId)
    result.set(wfId, {
      totalRuns,
      successRate: totalRuns > 0 ? Math.round((completedRuns / totalRuns) * 100) : null,
      avgDurationMs: row.avg_duration_ms !== null ? Number(row.avg_duration_ms) : null,
      lastRunStatus: latest?.status ?? null,
      lastRunAt: latest?.createdAt ?? null,
    })
  }

  return result
}

@ApiSecurity('bearerAuth')
export default class AiWorkflowsController {
  @ApiOperation({
    tags: ['AI Workflows'],
    summary: '获取可视化工作流列表',
    description: '分页查询当前系统中的可视化工作流定义，附带运行统计指标。',
  })
  @ApiQuery({ name: 'page', required: false, schema: { type: 'integer', minimum: 1 } })
  @ApiQuery({
    name: 'limit',
    required: false,
    schema: { type: 'integer', minimum: 1, maximum: 100 },
  })
  @ApiQuery({ name: 'name', required: false, schema: { type: 'string', maxLength: 120 } })
  @ApiQuery({
    name: 'status',
    required: false,
    schema: { type: 'string', enum: ['enabled', 'disabled'] },
  })
  @ApiResponse({
    status: 200,
    description: '返回分页工作流列表',
    schema: paginatedDataEnvelope(workflowDtoSchema),
  })
  @ApiResponse({ status: 401, description: '未认证', schema: errorResponseSchema })
  @ApiResponse({ status: 403, description: '无查看权限', schema: errorResponseSchema })
  async index({ request, response }: HttpContext) {
    const payload = await listAiWorkflowsValidator.validate(request.qs())
    const page = payload.page ?? 1
    const limit = clampLimit(payload.limit, 20, 100)

    const query = AiWorkflow.query().whereNull('deleted_at').orderBy('updated_at', 'desc')
    if (payload.status) {
      query.where('status', payload.status)
    }
    if (payload.name) {
      query.where((builder) => {
        builder.whereILike('name', `%${payload.name}%`).orWhereILike('code', `%${payload.name}%`)
      })
    }
    const paginator = await query.paginate(page, limit)
    const rows = paginator.all()
    const metricsMap = await loadWorkflowMetricsMap(rows.map((w) => w.id))

    return response.ok({
      data: {
        items: rows.map((wf) =>
          serializeWorkflow(
            wf,
            metricsMap.get(wf.id) ?? {
              totalRuns: 0,
              successRate: null,
              avgDurationMs: null,
              lastRunStatus: null,
              lastRunAt: null,
            }
          )
        ),
        meta: paginator.getMeta(),
      },
    })
  }

  @ApiOperation({
    tags: ['AI Workflows'],
    summary: '创建可视化工作流',
    description: '创建一个新的可视化工作流并自动生成 v1 初始发布快照。',
  })
  @ApiBody({
    required: true,
    schema: {
      type: 'object',
      properties: {
        code: { type: 'string', minLength: 2, maxLength: 80 },
        name: { type: 'string', minLength: 1, maxLength: 120 },
        description: { type: 'string', maxLength: 1000, nullable: true },
        status: { type: 'string', enum: ['enabled', 'disabled'] },
        graph: workflowGraphSchema,
      },
      required: ['code', 'name'],
    },
  })
  @ApiResponse({ status: 201, description: '创建成功', schema: dataEnvelope(workflowDtoSchema) })
  @ApiResponse({ status: 401, description: '未认证', schema: errorResponseSchema })
  @ApiResponse({ status: 403, description: '无管理权限', schema: errorResponseSchema })
  @ApiResponse({ status: 409, description: '工作流编码已存在', schema: errorResponseSchema })
  @ApiResponse({ status: 422, description: '参数校验失败', schema: errorResponseSchema })
  async store(ctx: HttpContext) {
    const { auth, request, response } = ctx
    const user = auth.getUserOrFail()
    const payload = await request.validateUsing(createAiWorkflowValidator)

    const existing = await AiWorkflow.query().where('code', payload.code).first()
    if (existing) {
      return response.conflict({ message: '工作流编码已存在' })
    }

    const initialGraph = {
      nodes: (payload.graph?.nodes ?? []).map((n) => ({ ...n, data: n.data ?? {} })),
      edges: payload.graph?.edges ?? [],
      viewport: payload.graph?.viewport,
    }
    const now = DateTime.now()

    const workflow = await AiWorkflow.create({
      userId: user.id,
      code: payload.code,
      name: payload.name,
      description: payload.description ?? null,
      status: payload.status ?? 'enabled',
      version: 1,
      publishedVersion: 1,
      publishedAt: now,
      graph: initialGraph,
      publishedGraph: initialGraph,
    })

    await AiWorkflowVersion.create({
      workflowId: workflow.id,
      version: 1,
      graph: initialGraph,
      note: '初始版本',
      createdBy: user.id,
    })

    await recordAuditEvent(ctx, {
      actorUserId: user.id,
      action: 'ai_workflow.created',
      targetType: 'ai_workflow',
      targetId: workflow.id,
      metadata: { code: workflow.code, name: workflow.name },
    })

    return response.created({ data: serializeWorkflow(workflow) })
  }

  @ApiOperation({
    tags: ['AI Workflows'],
    summary: '获取当前用户可用于工作流的工具列表',
    description: '返回当前用户已启用且有权限调用的内置、OpenAPI、MCP 与技能工具目录。',
  })
  @ApiResponse({
    status: 200,
    description: '返回可用工具列表',
    schema: dataEnvelope({
      type: 'object',
      properties: {
        items: { type: 'array', items: { type: 'object' } },
      },
      required: ['items'],
    }),
  })
  @ApiResponse({ status: 401, description: '未认证', schema: errorResponseSchema })
  @ApiResponse({ status: 403, description: '无查看权限', schema: errorResponseSchema })
  async tools({ auth, response }: HttpContext) {
    const user = auth.getUserOrFail()
    const items = await listAvailableWorkflowTools(user.id)
    return response.ok({ data: { items } })
  }

  @ApiOperation({
    tags: ['AI Workflows'],
    summary: '获取工作流详情',
  })
  @ApiParam({ name: 'id', schema: { type: 'integer', minimum: 1 } })
  @ApiResponse({
    status: 200,
    description: '返回工作流详情',
    schema: dataEnvelope(workflowDtoSchema),
  })
  @ApiResponse({ status: 401, description: '未认证', schema: errorResponseSchema })
  @ApiResponse({ status: 403, description: '无查看权限', schema: errorResponseSchema })
  @ApiResponse({ status: 404, description: '工作流不存在', schema: errorResponseSchema })
  async show({ params, response }: HttpContext) {
    const workflow = await AiWorkflow.query()
      .where('id', params.id)
      .whereNull('deleted_at')
      .firstOrFail()

    return response.ok({ data: serializeWorkflow(workflow) })
  }

  @ApiOperation({
    tags: ['AI Workflows'],
    summary: '保存可视化工作流草稿',
    description: '仅更新工作流草稿画布或基础信息，不影响已发布快照（线上阿哲与定时任务）。',
  })
  @ApiParam({ name: 'id', schema: { type: 'integer', minimum: 1 } })
  @ApiBody({
    required: true,
    schema: {
      type: 'object',
      properties: {
        name: { type: 'string', minLength: 1, maxLength: 120 },
        description: { type: 'string', maxLength: 1000, nullable: true },
        status: { type: 'string', enum: ['enabled', 'disabled'] },
        graph: workflowGraphSchema,
      },
    },
  })
  @ApiResponse({ status: 200, description: '保存成功', schema: dataEnvelope(workflowDtoSchema) })
  @ApiResponse({ status: 401, description: '未认证', schema: errorResponseSchema })
  @ApiResponse({ status: 403, description: '无管理权限', schema: errorResponseSchema })
  @ApiResponse({ status: 404, description: '工作流不存在', schema: errorResponseSchema })
  @ApiResponse({ status: 422, description: '参数校验失败', schema: errorResponseSchema })
  async update({ params, request, response }: HttpContext) {
    const workflow = await AiWorkflow.query()
      .where('id', params.id)
      .whereNull('deleted_at')
      .firstOrFail()

    const payload = await request.validateUsing(updateAiWorkflowValidator)
    if (payload.name !== undefined) workflow.name = payload.name
    if (payload.description !== undefined) workflow.description = payload.description
    if (payload.status !== undefined) workflow.status = payload.status
    if (payload.graph !== undefined) {
      workflow.graph = {
        nodes: payload.graph.nodes.map((n) => ({ ...n, data: n.data ?? {} })),
        edges: payload.graph.edges,
        viewport: payload.graph.viewport,
      }
    }

    await workflow.save()
    return response.ok({ data: serializeWorkflow(workflow) })
  }

  @ApiOperation({
    tags: ['AI Workflows'],
    summary: '发布工作流版本快照',
    description: '将当前画布草稿固化为新的只读版本快照并设为线上生效版本。',
  })
  @ApiParam({ name: 'id', schema: { type: 'integer', minimum: 1 } })
  @ApiBody({
    required: false,
    schema: {
      type: 'object',
      properties: {
        note: { type: 'string', maxLength: 500 },
      },
    },
  })
  @ApiResponse({ status: 200, description: '发布成功', schema: dataEnvelope(workflowDtoSchema) })
  @ApiResponse({ status: 401, description: '未认证', schema: errorResponseSchema })
  @ApiResponse({ status: 403, description: '无管理权限', schema: errorResponseSchema })
  @ApiResponse({ status: 404, description: '工作流不存在', schema: errorResponseSchema })
  async publish(ctx: HttpContext) {
    const { auth, params, request, response } = ctx
    const user = auth.getUserOrFail()
    const workflow = await AiWorkflow.query()
      .where('id', params.id)
      .whereNull('deleted_at')
      .firstOrFail()

    const payload = await request.validateUsing(publishAiWorkflowValidator)
    const latestVersion = await AiWorkflowVersion.query()
      .where('workflow_id', workflow.id)
      .orderBy('version', 'desc')
      .first()
    const nextVersion = Math.max(workflow.version, latestVersion?.version ?? 0) + 1

    await AiWorkflowVersion.create({
      workflowId: workflow.id,
      version: nextVersion,
      graph: workflow.graph,
      note: payload.note?.trim() || null,
      createdBy: user.id,
    })

    workflow.version = nextVersion
    workflow.publishedVersion = nextVersion
    workflow.publishedGraph = workflow.graph
    workflow.publishedAt = DateTime.now()
    await workflow.save()

    await recordAuditEvent(ctx, {
      actorUserId: user.id,
      action: 'ai_workflow.published',
      targetType: 'ai_workflow',
      targetId: workflow.id,
      metadata: { code: workflow.code, version: nextVersion, note: payload.note?.trim() || null },
    })

    return response.ok({ data: serializeWorkflow(workflow) })
  }

  @ApiOperation({
    tags: ['AI Workflows'],
    summary: '获取工作流版本快照列表',
  })
  @ApiParam({ name: 'id', schema: { type: 'integer', minimum: 1 } })
  @ApiResponse({
    status: 200,
    description: '返回历史版本快照列表',
    schema: dataEnvelope({
      type: 'object',
      properties: {
        items: { type: 'array', items: workflowVersionDtoSchema },
      },
      required: ['items'],
    }),
  })
  @ApiResponse({ status: 401, description: '未认证', schema: errorResponseSchema })
  @ApiResponse({ status: 403, description: '无查看权限', schema: errorResponseSchema })
  async versions({ params, response }: HttpContext) {
    const items = await AiWorkflowVersion.query()
      .where('workflow_id', params.id)
      .orderBy('version', 'desc')
      .limit(30)

    return response.ok({ data: { items: items.map(serializeWorkflowVersion) } })
  }

  @ApiOperation({
    tags: ['AI Workflows'],
    summary: '回滚工作流至指定版本快照',
    description: '将指定历史快照的画布恢复到草稿区；若传入 publish=true 则同时更新线上生效版本。',
  })
  @ApiParam({ name: 'id', schema: { type: 'integer', minimum: 1 } })
  @ApiBody({
    required: true,
    schema: {
      type: 'object',
      properties: {
        version: { type: 'integer', minimum: 1 },
        publish: { type: 'boolean' },
      },
      required: ['version'],
    },
  })
  @ApiResponse({ status: 200, description: '回滚成功', schema: dataEnvelope(workflowDtoSchema) })
  @ApiResponse({ status: 401, description: '未认证', schema: errorResponseSchema })
  @ApiResponse({ status: 403, description: '无管理权限', schema: errorResponseSchema })
  @ApiResponse({ status: 404, description: '工作流或快照不存在', schema: errorResponseSchema })
  async rollback(ctx: HttpContext) {
    const { auth, params, request, response } = ctx
    const user = auth.getUserOrFail()
    const workflow = await AiWorkflow.query()
      .where('id', params.id)
      .whereNull('deleted_at')
      .firstOrFail()

    const payload = await request.validateUsing(rollbackAiWorkflowValidator)
    const snapshot = await AiWorkflowVersion.query()
      .where('workflow_id', workflow.id)
      .where('version', payload.version)
      .firstOrFail()

    workflow.graph = snapshot.graph
    if (payload.publish) {
      workflow.publishedVersion = snapshot.version
      workflow.publishedGraph = snapshot.graph
      workflow.publishedAt = DateTime.now()
    }
    await workflow.save()

    await recordAuditEvent(ctx, {
      actorUserId: user.id,
      action: 'ai_workflow.rolled_back',
      targetType: 'ai_workflow',
      targetId: workflow.id,
      metadata: {
        code: workflow.code,
        version: snapshot.version,
        publish: Boolean(payload.publish),
      },
    })

    return response.ok({ data: serializeWorkflow(workflow) })
  }

  @ApiOperation({
    tags: ['AI Workflows'],
    summary: '删除可视化工作流',
    description: '软删除指定的可视化工作流；系统内置流程不可删除。',
  })
  @ApiParam({ name: 'id', schema: { type: 'integer', minimum: 1 } })
  @ApiResponse({
    status: 200,
    description: '删除成功',
    schema: dataEnvelope({
      type: 'object',
      properties: { deleted: { type: 'boolean' } },
      required: ['deleted'],
    }),
  })
  @ApiResponse({ status: 401, description: '未认证', schema: errorResponseSchema })
  @ApiResponse({ status: 403, description: '无管理权限', schema: errorResponseSchema })
  @ApiResponse({ status: 404, description: '工作流不存在', schema: errorResponseSchema })
  @ApiResponse({
    status: 409,
    description: '系统内置流程不可删除，或工作流正被定时助手引用',
    schema: errorResponseSchema,
  })
  async destroy(ctx: HttpContext) {
    const { auth, params, response } = ctx
    const user = auth.getUserOrFail()
    const workflow = await AiWorkflow.query()
      .where('id', params.id)
      .whereNull('deleted_at')
      .firstOrFail()

    if (workflow.isBuiltin) {
      return response.conflict({ message: '系统内置流程不可删除' })
    }

    const referencingAutomation = await AiAutomation.query()
      .where('workflow_id', workflow.id)
      .whereNull('deleted_at')
      .first()
    if (referencingAutomation) {
      return response.conflict({
        message: `工作流已被定时助手「${referencingAutomation.name}」绑定，请先解除绑定后再删除`,
      })
    }

    workflow.deletedAt = DateTime.now()
    await workflow.save()

    await recordAuditEvent(ctx, {
      actorUserId: user.id,
      action: 'ai_workflow.deleted',
      targetType: 'ai_workflow',
      targetId: workflow.id,
      metadata: { code: workflow.code, name: workflow.name },
    })

    return response.ok({ data: { deleted: true } })
  }

  @ApiOperation({
    tags: ['AI Workflows'],
    summary: '运行可视化工作流',
    ...aiRisk('standard'),
    description: '基于 LangGraph 编译并执行工作流草稿；支持 ?stream=1 返回逐节点 SSE 进度。',
  })
  @ApiParam({ name: 'id', schema: { type: 'integer', minimum: 1 } })
  @ApiBody({
    required: false,
    schema: {
      type: 'object',
      properties: {
        input: { type: 'object' },
      },
    },
  })
  @ApiResponse({
    status: 200,
    description: '返回工作流运行实例',
    schema: dataEnvelope(workflowRunDtoSchema),
  })
  @ApiResponse({ status: 401, description: '未认证', schema: errorResponseSchema })
  @ApiResponse({ status: 403, description: '无运行权限', schema: errorResponseSchema })
  @ApiResponse({ status: 404, description: '工作流不存在', schema: errorResponseSchema })
  async run({ auth, params, request, response }: HttpContext) {
    const user = auth.getUserOrFail()
    const workflow = await AiWorkflow.query()
      .where('id', params.id)
      .whereNull('deleted_at')
      .firstOrFail()

    const payload = await request.validateUsing(runAiWorkflowValidator)
    const wantsStream =
      request.qs().stream === '1' || request.header('accept')?.includes('text/event-stream')

    if (wantsStream) {
      const rawRes = response.response
      rawRes.writeHead(200, {
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-cache, no-transform',
        Connection: 'keep-alive',
        'X-Accel-Buffering': 'no',
      })
      const sendEvent = (event: string, data: unknown) => {
        if (!rawRes.writableEnded) {
          rawRes.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`)
        }
      }

      const runRecord = await startWorkflowRun(workflow, user.id, payload.input ?? {}, {
        usePublished: false,
        onEvent: (evt) => sendEvent(evt.type, evt),
      })
      sendEvent('done', serializeWorkflowRun(runRecord))
      rawRes.end()
      return
    }

    const runRecord = await startWorkflowRun(workflow, user.id, payload.input ?? {}, {
      usePublished: false,
    })
    return response.ok({ data: serializeWorkflowRun(runRecord) })
  }

  @ApiOperation({
    tags: ['AI Workflows'],
    summary: '获取工作流运行记录',
  })
  @ApiParam({ name: 'id', schema: { type: 'integer', minimum: 1 } })
  @ApiResponse({
    status: 200,
    description: '返回最近 20 条运行记录',
    schema: dataEnvelope({
      type: 'object',
      properties: {
        items: { type: 'array', items: workflowRunDtoSchema },
      },
      required: ['items'],
    }),
  })
  @ApiResponse({ status: 401, description: '未认证', schema: errorResponseSchema })
  @ApiResponse({ status: 403, description: '无查看权限', schema: errorResponseSchema })
  async runs({ params, response }: HttpContext) {
    const workflowId = Number(params.id)
    if (Number.isSafeInteger(workflowId) && workflowId > 0) {
      await expireStaleWorkflowRuns(workflowId)
    }

    const runs = await AiWorkflowRun.query()
      .where('workflow_id', params.id)
      .orderBy('created_at', 'desc')
      .limit(20)

    return response.ok({ data: { items: runs.map(serializeWorkflowRun) } })
  }

  @ApiOperation({
    tags: ['AI Workflows'],
    summary: '确认并恢复挂起的工作流运行',
    ...aiRisk('sensitive'),
    description:
      '对处于 waiting_confirmation 状态的运行记录提交同意或拒绝，支持附带审批意见或覆盖变量。',
  })
  @ApiParam({ name: 'runId', schema: { type: 'integer', minimum: 1 } })
  @ApiBody({
    required: true,
    schema: {
      type: 'object',
      properties: {
        approved: { type: 'boolean' },
        comment: { type: 'string', maxLength: 500 },
        overrideVariables: { type: 'object' },
      },
      required: ['approved'],
    },
  })
  @ApiResponse({
    status: 200,
    description: '返回恢复后的运行实例',
    schema: dataEnvelope(workflowRunDtoSchema),
  })
  @ApiResponse({ status: 401, description: '未认证', schema: errorResponseSchema })
  @ApiResponse({ status: 403, description: '无运行权限', schema: errorResponseSchema })
  @ApiResponse({ status: 404, description: '运行记录或工作流不存在', schema: errorResponseSchema })
  @ApiResponse({ status: 422, description: '参数校验失败', schema: errorResponseSchema })
  async resumeRun({ auth, params, request, response }: HttpContext) {
    const user = auth.getUserOrFail()
    const runRecord = await AiWorkflowRun.query()
      .where('id', params.runId)
      .where('user_id', user.id)
      .firstOrFail()

    if (!runRecord.workflowId) {
      return response.notFound({ message: '关联工作流已不存在' })
    }

    const workflow = await AiWorkflow.query()
      .where('id', runRecord.workflowId)
      .whereNull('deleted_at')
      .firstOrFail()

    const payload = await request.validateUsing(resumeAiWorkflowRunValidator)
    const updated = await resumeWorkflowRun(
      workflow,
      runRecord,
      payload.approved,
      payload.comment,
      {
        overrideVariables: payload.overrideVariables as Record<string, unknown> | undefined,
      }
    )
    return response.ok({ data: serializeWorkflowRun(updated) })
  }

  @ApiOperation({
    tags: ['AI Workflows'],
    summary: '手动中止运行中的工作流',
  })
  @ApiParam({ name: 'runId', schema: { type: 'integer', minimum: 1 } })
  @ApiResponse({
    status: 200,
    description: '已发送中止信号',
    schema: dataEnvelope({
      type: 'object',
      properties: { cancelled: { type: 'boolean' } },
      required: ['cancelled'],
    }),
  })
  @ApiResponse({ status: 401, description: '未认证', schema: errorResponseSchema })
  @ApiResponse({ status: 403, description: '无运行权限', schema: errorResponseSchema })
  @ApiResponse({ status: 404, description: '运行记录不存在', schema: errorResponseSchema })
  async cancelRun(ctx: HttpContext) {
    const { auth, params, response } = ctx
    const user = auth.getUserOrFail()
    const runRecord = await AiWorkflowRun.query()
      .where('id', params.runId)
      .where('user_id', user.id)
      .firstOrFail()

    const aborted = cancelActiveWorkflowRun(runRecord.id)
    if (!aborted && runRecord.status === 'running') {
      runRecord.status = 'cancelled'
      runRecord.error = '工作流已被手动中止'
      runRecord.completedAt = DateTime.now()
      await runRecord.save()
    }
    await recordAuditEvent(ctx, {
      actorUserId: user.id,
      action: 'ai_workflow_run.cancelled',
      targetType: 'ai_workflow_run',
      targetId: runRecord.id,
      metadata: { workflowId: runRecord.workflowId },
    })

    return response.ok({ data: { cancelled: true } })
  }
}
