import type { HttpContext } from '@adonisjs/core/http'
import db from '@adonisjs/lucid/services/db'
import { ApiOperation, ApiResponse } from '@foadonis/openapi/decorators'

import { healthSchemas } from '#controllers/health/schemas'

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

    checks.ai = 'runtime_configured'

    if (!healthy) return response.status(503).send({ status: 'error', checks })
    return { status: 'ok', checks }
  }
}
