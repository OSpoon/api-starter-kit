import type { HttpContext } from '@adonisjs/core/http'
import {
  ApiBody,
  ApiOperation,
  ApiQuery,
  ApiResponse,
  ApiSecurity,
} from '@foadonis/openapi/decorators'

import { logServices } from '#config/logger'
import { backendLogsSchemas } from '#controllers/backend_logs/schemas'
import { readLogHistory } from '#services/backend_log_history_service'
import { subscribeToBackendLogs } from '#services/backend_log_stream_service'
import {
  clientErrorBody,
  cursorPattern,
  historyQuery,
  kinds,
  levelsPattern,
  sources,
} from '#validators/backend_logs'

import { dataEnvelope, errorResponseSchema } from '../../openapi/response_schemas.js'

@ApiSecurity('bearerAuth')
export default class BackendLogsController {
  @ApiOperation({
    summary: '上报客户端异常',
    description: '登录用户每分钟限 10 次，仅记录枚举分类和可选行号。',
  })
  @ApiBody({
    required: true,
    schema: {
      type: 'object',
      required: ['source', 'kind', 'client'],
      properties: {
        source: { type: 'string', enum: [...sources] },
        kind: { type: 'string', enum: [...kinds] },
        client: { type: 'string', enum: ['management', 'assistant'] },
        line: { type: 'integer', minimum: 1, maximum: 10000000 },
      },
    },
  })
  @ApiResponse({ status: 200, description: '已记录', schema: dataEnvelope({ type: 'boolean' }) })
  @ApiResponse({ status: 401, description: '未登录', schema: errorResponseSchema })
  @ApiResponse({ status: 422, description: '参数无效', schema: errorResponseSchema })
  @ApiResponse({
    status: 429,
    description: '频率超限',
    schema: {
      ...errorResponseSchema,
      properties: { ...errorResponseSchema.properties, retryAfter: { type: 'integer' } },
    },
  })
  async clientError({ request, logger }: HttpContext) {
    const event = await clientErrorBody.validate(request.body())
    logger.warn({ clientError: event }, 'Client error reported')
    return { data: true }
  }

  @ApiOperation({
    summary: '查询服务日志',
    description:
      '从最新文件向前分页，按关键字和级别跨文件搜索，每页最多扫描 1 MiB，按时间正序返回最多 500 行。游标过期返回空页。',
  })
  @ApiQuery({
    name: 'keyword',
    description: '不区分大小写的子串',
    required: false,
    schema: { type: 'string', maxLength: 120 },
  })
  @ApiQuery({
    name: 'levels',
    description: '逗号分隔的日志级别',
    required: false,
    schema: { type: 'string', pattern: levelsPattern.source },
  })
  @ApiQuery({ name: 'service', required: true, schema: { type: 'string', enum: [...logServices] } })
  @ApiQuery({
    name: 'cursor',
    required: false,
    description: '上页返回的 nextCursor',
    schema: { type: 'string', pattern: cursorPattern.source },
  })
  @ApiResponse({
    status: 200,
    description: '日志页',
    schema: dataEnvelope({
      type: 'object',
      required: ['items', 'meta'],
      properties: {
        items: { type: 'array', maxItems: 500, items: { type: 'string' } },
        meta: {
          type: 'object',
          required: ['nextCursor'],
          properties: { nextCursor: { type: 'string', nullable: true } },
        },
      },
    }),
  })
  @ApiResponse({ status: 401, description: '未登录', schema: errorResponseSchema })
  @ApiResponse({ status: 403, description: '无日志读取权限', schema: errorResponseSchema })
  @ApiResponse({ status: 422, description: '查询参数无效', schema: errorResponseSchema })
  async history({ request, response }: HttpContext) {
    const { service, cursor, keyword, levels } = await request.validateUsing(historyQuery)
    response.header('Cache-Control', 'no-store')
    return { data: await readLogHistory(service, cursor, keyword, levels) }
  }

  @ApiOperation({
    summary: '实时查看 API 后端日志',
    description: '以 Server-Sent Events 实时输出当前 API 容器的应用日志。',
  })
  @ApiResponse({
    status: 200,
    description: 'text/event-stream 日志事件流',
    mediaType: 'text/event-stream',
    schema: backendLogsSchemas.live,
  })
  live({ response }: HttpContext) {
    response.header('Content-Type', 'text/event-stream; charset=utf-8')
    response.header('Cache-Control', 'no-cache, no-transform')
    response.header('Connection', 'keep-alive')
    response.header('X-Accel-Buffering', 'no')
    response.response.writeHead(200)
    // Flush the SSE handshake so fetch resolves before the first log line arrives.
    response.response.write(': connected\n\n')
    subscribeToBackendLogs(response.response)
  }
}
