import { randomUUID } from 'node:crypto'

import type { HttpContext } from '@adonisjs/core/http'
import type { NextFn } from '@adonisjs/core/types/http'

import { slowRequestMs } from '#config/logger'
import {
  decrementInFlightRequests,
  incrementInFlightRequests,
  recordHttpRequestMetric,
} from '#services/metrics_registry'
import env from '#start/env'
import { prepareBodyForLog } from '#support/log_redaction'
import {
  getRequestCorrelation,
  logContext,
  setRequestCorrelation,
} from '#support/request_correlation'

const correlationIdPattern = /^[A-Za-z0-9][A-Za-z0-9._:/-]{0,119}$/
// shortcut: free-text secrets evade key redaction; revisit when routes define field-level logging schemas.
const bodyLogRoutes = new Set(
  (env.get('HTTP_BODY_ROUTES') ?? '')
    .split(',')
    .map((route) => route.trim())
    .filter(Boolean)
)
function isJsonContentType(value: unknown): value is string {
  return typeof value === 'string' && /^application\/(?:[a-z0-9.+-]*\+)?json(?:\s*;|$)/i.test(value)
}

function getJsonRequestBody(ctx: HttpContext) {
  if (!isJsonContentType(ctx.request.header('content-type'))) return undefined
  try {
    return ctx.request.body()
  } catch {
    return undefined
  }
}

function getJsonResponseBody(ctx: HttpContext) {
  if (!isJsonContentType(ctx.response.getHeader('content-type'))) return undefined
  try {
    const body = ctx.response.getBody()
    return typeof body === 'string' ? (JSON.parse(body) as unknown) : body
  } catch {
    return undefined
  }
}

function getCorrelationId(value: string | undefined) {
  return value && correlationIdPattern.test(value) ? value : randomUUID()
}

function getTraceId(ctx: HttpContext, requestId: string) {
  const traceId = ctx.request.header('x-trace-id')
  if (traceId && correlationIdPattern.test(traceId)) return traceId

  const traceparent = ctx.request.header('traceparent')
  const traceparentMatch = traceparent?.match(/^[\da-f]{2}-([\da-f]{32})-[\da-f]{16}-[\da-f]{2}$/i)
  return traceparentMatch?.[1] ?? requestId
}

/**
 * Logs HTTP metadata by default; opt-in JSON bodies are redacted and bounded.
 * Request-scoped logging automatically includes Adonis' request id.
 */
export default class HttpLoggingMiddleware {
  async handle(ctx: HttpContext, next: NextFn) {
    const { request, response, logger } = ctx
    const startedAt = process.hrtime.bigint()
    const requestId = getCorrelationId(request.header('x-request-id') ?? request.id())
    const traceId = getTraceId(ctx, requestId)

    setRequestCorrelation(ctx, { requestId, traceId })
    response.header('x-request-id', requestId)
    response.header('x-trace-id', traceId)

    const method = request.method()
    response.response.once('finish', () => {
      const route = ctx.route?.pattern ?? null
      if (
        !route ||
        route.startsWith('/api/v1/system/logs/') ||
        !bodyLogRoutes.has(`${method} ${route}`)
      )
        return

      try {
        const requestBody = prepareBodyForLog(getJsonRequestBody(ctx))
        const responseBody = prepareBodyForLog(getJsonResponseBody(ctx))
        if (requestBody === undefined && responseBody === undefined) return

        logger.info(
          {
            requestId,
            traceId,
            agentRunId: getRequestCorrelation(ctx).agentRunId ?? null,
            method,
            route,
            status: response.getStatus(),
            requestBody,
            responseBody,
          },
          'HTTP request and response bodies'
        )
      } catch (error) {
        logger.warn(
          {
            err: error,
            requestId,
            traceId,
            agentRunId: getRequestCorrelation(ctx).agentRunId ?? null,
            method,
            route,
          },
          'HTTP request and response body logging failed'
        )
      }
    })

    incrementInFlightRequests()
    try {
      await logContext.run(getRequestCorrelation(ctx), next)
    } finally {
      decrementInFlightRequests()
      const durationMs = Number(process.hrtime.bigint() - startedAt) / 1_000_000
      const status = response.getStatus()
      const route = ctx.route?.pattern ?? null
      recordHttpRequestMetric(method, route, status, durationMs / 1000)

      const streaming = String(response.response.getHeader('content-type')).includes(
        'text/event-stream'
      )
      const slow = !streaming && durationMs >= slowRequestMs
      const health = route === '/api/v1/health' || route === '/api/v1/health/ready'
      const level = slow || status >= 400 ? 'warn' : health ? 'debug' : 'info'
      logger[level](
        {
          requestId,
          traceId,
          agentRunId: getRequestCorrelation(ctx).agentRunId ?? null,
          method,
          slow,
          route,
          status,
          durationMs: Number(durationMs.toFixed(2)),
          userId: ctx.auth?.user?.id ?? null,
        },
        'HTTP request completed'
      )
    }
  }
}
