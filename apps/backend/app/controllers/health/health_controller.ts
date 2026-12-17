import { timingSafeEqual } from 'node:crypto'
import { access, constants } from 'node:fs/promises'
import { join } from 'node:path'

import type { HttpContext } from '@adonisjs/core/http'
import app from '@adonisjs/core/services/app'
import db from '@adonisjs/lucid/services/db'
import { ApiOperation, ApiResponse } from '@foadonis/openapi/decorators'

import { healthSchemas } from '#controllers/health/schemas'
import { renderPrometheusMetrics } from '#services/metrics_registry'
import env from '#start/env'

function matchesMetricsToken(authorization: string | undefined, expected: string) {
  if (!authorization?.startsWith('Bearer ')) return false
  const provided = authorization.slice('Bearer '.length).trim()
  const expectedBuf = Buffer.from(expected)
  const providedBuf = Buffer.from(provided)
  if (expectedBuf.length !== providedBuf.length) return false
  return timingSafeEqual(expectedBuf, providedBuf)
}

export default class HealthController {
  @ApiOperation({ summary: '检查 API 服务状态' })
  @ApiResponse({
    status: 200,
    description: 'API 服务可用',
    schema: healthSchemas.show,
  })
  show() {
    return { status: 'ok' }
  }

  @ApiOperation({ summary: '检查 API 依赖就绪状态' })
  @ApiResponse({
    status: 200,
    description: '数据库连接正常',
    schema: healthSchemas.ready200,
  })
  @ApiResponse({
    status: 503,
    description: '数据库连接不可用',
    schema: healthSchemas.ready503,
  })
  async ready({ response }: HttpContext) {
    const checks: Record<string, string> = {}
    let healthy = true

    try {
      await db.rawQuery('SELECT 1')
      checks.database = 'ok'
    } catch {
      checks.database = 'error'
      healthy = false
    }

    if (checks.database === 'ok') {
      try {
        const llmRow = await db
          .from('llm_configurations')
          .where('is_active', true)
          .select('id')
          .first()
        checks.ai = llmRow ? 'configured' : 'unconfigured'
      } catch {
        checks.ai = 'unknown'
      }
    } else {
      checks.ai = 'unknown'
    }

    try {
      await access(join(app.makePath('storage')), constants.W_OK)
      checks.storage = 'ok'
    } catch {
      checks.storage = 'uninitialized'
    }

    if (!healthy) return response.status(503).send({ status: 'error', checks })
    return { status: 'ok', checks }
  }

  @ApiOperation({
    summary: '导出 Prometheus 指标',
    description:
      '输出进程与 HTTP RED 监控指标。可通过 METRICS_ENABLED 与 METRICS_BEARER_TOKEN 控制访问。',
  })
  @ApiResponse({ status: 200, description: 'Prometheus Text 格式指标' })
  @ApiResponse({ status: 401, description: '缺少或无效的指标采集 Bearer Token' })
  @ApiResponse({ status: 404, description: '指标端点已关闭' })
  metrics({ request, response }: HttpContext) {
    if (env.get('METRICS_ENABLED') === false) {
      return response.status(404).send({ code: 'E_RESOURCE_NOT_FOUND', message: 'Not found' })
    }

    const expectedToken = env.get('METRICS_BEARER_TOKEN')?.release().trim()
    if (expectedToken && !matchesMetricsToken(request.header('authorization'), expectedToken)) {
      return response.status(401).send({ code: 'E_UNAUTHORIZED_ACCESS', message: 'Unauthorized' })
    }

    return response
      .status(200)
      .header('Content-Type', 'text/plain; version=0.0.4; charset=utf-8')
      .send(renderPrometheusMetrics())
  }
}
