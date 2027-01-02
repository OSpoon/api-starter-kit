import { createHmac } from 'node:crypto'
import { request as httpsRequest } from 'node:https'
import { isIP } from 'node:net'
import { setTimeout as delay } from 'node:timers/promises'

import encryption from '@adonisjs/core/services/encryption'

import type AiAutomation from '#models/ai_automation'
import type { AiAutomationWebhookType } from '#models/ai_automation'
import type AiAutomationRun from '#models/ai_automation_run'
import { assertOutboundUrlAllowed } from '#security/outbound_url_guard'

const DEFAULT_WEBHOOK_MAX_ATTEMPTS = 3
const DEFAULT_WEBHOOK_BASE_DELAY_MS = 500
const DEFAULT_WEBHOOK_REQUEST_TIMEOUT_MS = 10_000
const DEFAULT_WEBHOOK_JITTER_RATIO = 0.2

export class WebhookHttpError extends Error {
  constructor(
    public readonly statusCode: number,
    message = `Webhook returned HTTP ${statusCode}`
  ) {
    super(message)
  }
}

export function signWebhookPayload(secret: string, timestamp: string, body: string) {
  const digest = createHmac('sha256', secret).update(`${timestamp}.${body}`).digest('hex')
  return `sha256=${digest}`
}

function isRetryableWebhookError(error: unknown) {
  if (error instanceof WebhookHttpError) {
    return error.statusCode === 429 || error.statusCode >= 500
  }
  return (
    error instanceof Error && /timed out|ECONNRESET|ETIMEDOUT|EAI_AGAIN|socket/i.test(error.message)
  )
}

export async function executeWebhookWithRetry<T>(
  operation: () => Promise<T>,
  options: {
    maxAttempts?: number
    baseDelayMs?: number
    jitterRatio?: number
    random?: () => number
    sleep?: (ms: number) => Promise<void>
  } = {}
): Promise<{ result: T; attempts: number }> {
  const maxAttempts = Math.max(1, options.maxAttempts ?? DEFAULT_WEBHOOK_MAX_ATTEMPTS)
  const baseDelayMs = Math.max(0, options.baseDelayMs ?? DEFAULT_WEBHOOK_BASE_DELAY_MS)
  const jitterRatio = Math.max(0, Math.min(1, options.jitterRatio ?? DEFAULT_WEBHOOK_JITTER_RATIO))
  const random = options.random ?? Math.random
  const sleep = options.sleep ?? ((ms: number) => delay(ms))

  let lastError: unknown
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      const result = await operation()
      return { result, attempts: attempt }
    } catch (error) {
      lastError = error
      if (attempt >= maxAttempts || !isRetryableWebhookError(error)) {
        const enriched =
          error instanceof Error ? Object.assign(error, { attempts: attempt }) : error
        throw enriched
      }
      const rawDelay = baseDelayMs * 2 ** (attempt - 1)
      const jitterMultiplier = 1 + (random() * 2 - 1) * jitterRatio
      await sleep(Math.max(0, Math.round(rawDelay * jitterMultiplier)))
    }
  }
  throw lastError
}

function truncateUtf8(value: string, maxBytes: number) {
  let result = ''
  let size = 0
  for (const character of value) {
    const characterSize = Buffer.byteLength(character)
    if (size + characterSize > maxBytes - 3) return `${result}…`
    result += character
    size += characterSize
  }
  return result
}

export function createWebhookBody(input: {
  automation: Pick<AiAutomation, 'webhookType'>
  run: Pick<
    AiAutomationRun,
    'id' | 'automationId' | 'automationName' | 'scheduledFor' | 'startedAt' | 'completedAt'
  >
  status: 'completed' | 'failed'
  summary: string
  error?: string | null
}) {
  if (input.automation.webhookType === 'wecom') {
    const lines = [
      `任务：${input.run.automationName}`,
      `状态：${input.status === 'completed' ? '完成' : '失败'}`,
      `运行编号：${input.run.id}`,
      ...(input.error ? [`错误：${input.error}`] : []),
      ...(input.summary.trim() ? [`结果：${input.summary.trim()}`] : []),
    ]
    return JSON.stringify({
      msgtype: 'text',
      text: { content: truncateUtf8(lines.join('\n'), 2_048) },
    })
  }

  return JSON.stringify({
    event: `ai.automation.run.${input.status}`,
    runId: input.run.id,
    automationId: input.run.automationId,
    automationName: input.run.automationName,
    status: input.status,
    scheduledFor: input.run.scheduledFor.toISO(),
    startedAt: input.run.startedAt?.toISO() ?? null,
    completedAt: input.run.completedAt?.toISO() ?? null,
    summary: input.summary,
    error: input.error ?? null,
  })
}

async function postWebhook(
  urlValue: string,
  body: string,
  runId: number,
  webhookType: AiAutomationWebhookType,
  signingSecret?: string | null
) {
  const { url, hostname, addresses } = await assertOutboundUrlAllowed(urlValue, {
    requireHttps: true,
    rejectHash: true,
  })
  const pinnedAddress = addresses[0]!
  const pathname = `${url.pathname}${url.search}`
  const timestamp = String(Math.floor(Date.now() / 1000))
  const headers: Record<string, string | number> = {
    'content-type': 'application/json',
    'content-length': Buffer.byteLength(body),
    'x-automation-run-id': String(runId),
  }
  if (signingSecret?.trim() && webhookType === 'generic') {
    headers['x-automation-timestamp'] = timestamp
    headers['x-automation-signature-256'] = signWebhookPayload(
      signingSecret.trim(),
      timestamp,
      body
    )
  }

  await new Promise<void>((resolve, reject) => {
    let settled = false
    const finish = (err?: Error) => {
      if (settled) return
      settled = true
      clearTimeout(deadlineTimer)
      if (err) reject(err)
      else resolve()
    }
    const request = httpsRequest(
      {
        protocol: 'https:',
        hostname,
        port: url.port ? Number(url.port) : 443,
        servername: isIP(hostname) ? undefined : hostname,
        path: pathname,
        method: 'POST',
        headers,
        lookup: (_host, lookupOptions, callback) => {
          if (typeof lookupOptions === 'object' && lookupOptions !== null && lookupOptions.all) {
            callback(null, addresses)
            return
          }
          callback(null, pinnedAddress.address, pinnedAddress.family)
        },
      },
      (response) => {
        let responseBytes = 0
        const responseChunks: Buffer[] = []
        response.on('data', (chunk: Buffer) => {
          responseBytes += chunk.length
          if (responseBytes > 8_192) request.destroy(new Error('Webhook response was too large'))
          else if (webhookType === 'wecom') responseChunks.push(chunk)
        })
        response.on('end', () => {
          if (!response.statusCode || response.statusCode < 200 || response.statusCode >= 300) {
            finish(
              response.statusCode
                ? new WebhookHttpError(response.statusCode)
                : new Error('Webhook returned HTTP unknown')
            )
            return
          }
          if (webhookType === 'wecom') {
            let responseResult: unknown
            try {
              responseResult = JSON.parse(Buffer.concat(responseChunks).toString('utf8'))
            } catch {
              finish(new Error('企业微信返回了无效响应'))
              return
            }
            if (
              !responseResult ||
              typeof responseResult !== 'object' ||
              !('errcode' in responseResult)
            ) {
              finish(new Error('企业微信返回了无效响应'))
              return
            }
            const result = responseResult as { errcode: unknown; errmsg?: unknown }
            if (result.errcode !== 0) {
              const message = typeof result.errmsg === 'string' ? `：${result.errmsg}` : ''
              finish(new Error(`企业微信返回错误 ${String(result.errcode ?? 'unknown')}${message}`))
              return
            }
          }
          finish()
        })
      }
    )
    const deadlineTimer = setTimeout(
      () => request.destroy(new Error('Webhook request timed out')),
      DEFAULT_WEBHOOK_REQUEST_TIMEOUT_MS
    )
    request.setTimeout(DEFAULT_WEBHOOK_REQUEST_TIMEOUT_MS, () =>
      request.destroy(new Error('Webhook request timed out'))
    )
    request.once('error', (error) =>
      finish(error instanceof Error ? error : new Error(String(error)))
    )
    request.end(body)
  })
}

export async function deliverAiAutomationRun(input: {
  automation: AiAutomation
  run: AiAutomationRun
  status: 'completed' | 'failed'
  summary: string
  error?: string | null
  signingSecret?: string | null
}) {
  const results: NonNullable<AiAutomationRun['deliveryResults']> = {}
  let webhookUrl: string | null = null
  try {
    webhookUrl = input.automation.encryptedWebhookUrl
      ? encryption.decrypt<string>(input.automation.encryptedWebhookUrl)
      : null
  } catch {
    // Keep delivery failures independent from the AI run result.
  }
  const payload = createWebhookBody(input)

  if (input.automation.encryptedWebhookUrl && !webhookUrl) {
    results.webhook = { status: 'failed', error: 'Webhook 配置无法解密，请重新配置' }
  } else if (webhookUrl) {
    let signingSecret = input.signingSecret ?? null
    if (!signingSecret && input.automation.encryptedWebhookSecret) {
      try {
        signingSecret = encryption.decrypt<string>(input.automation.encryptedWebhookSecret)
      } catch {
        results.webhook = { status: 'failed', error: 'Webhook 签名密钥无法解密，请重新配置' }
        return results
      }
      if (!signingSecret) {
        results.webhook = { status: 'failed', error: 'Webhook 签名密钥无法解密，请重新配置' }
        return results
      }
    }
    try {
      const { attempts } = await executeWebhookWithRetry(() =>
        postWebhook(webhookUrl, payload, input.run.id, input.automation.webhookType, signingSecret)
      )
      results.webhook = { status: 'sent', attempts }
    } catch (error) {
      const attempts =
        error &&
        typeof error === 'object' &&
        'attempts' in error &&
        typeof error.attempts === 'number'
          ? error.attempts
          : 1
      results.webhook = {
        status: 'failed',
        error: error instanceof Error ? error.message.slice(0, 300) : 'Webhook 投递失败',
        attempts,
      }
    }
  }
  return results
}
