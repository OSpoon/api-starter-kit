import encryption from '@adonisjs/core/services/encryption'
import { test } from '@japa/runner'
import { DateTime } from 'luxon'

import type AiAutomation from '#models/ai_automation'
import type AiAutomationRun from '#models/ai_automation_run'
import {
  createWebhookBody,
  deliverAiAutomationRun,
  executeWebhookWithRetry,
  signWebhookPayload,
  WebhookHttpError,
} from '#services/ai_automation_delivery_service'

const run = {
  id: 17,
  automationId: 4,
  automationName: '每日摘要',
  scheduledFor: DateTime.fromISO('2026-11-26T01:00:00Z'),
  startedAt: DateTime.fromISO('2026-11-26T01:00:02Z'),
  completedAt: DateTime.fromISO('2026-11-26T01:00:08Z'),
} satisfies Pick<
  AiAutomationRun,
  'id' | 'automationId' | 'automationName' | 'scheduledFor' | 'startedAt' | 'completedAt'
>

test.group('AI automation webhook delivery', () => {
  test('builds a generic JSON event', ({ assert }) => {
    const body = JSON.parse(
      createWebhookBody({
        automation: { webhookType: 'generic' } satisfies Pick<AiAutomation, 'webhookType'>,
        run,
        status: 'completed',
        summary: '运行完成',
      })
    )

    assert.equal(body.event, 'ai.automation.run.completed')
    assert.equal(body.runId, 17)
    assert.equal(body.automationId, 4)
    assert.equal(body.summary, '运行完成')
    assert.equal(body.error, null)
  })

  test('builds a WeCom text message within the byte limit', ({ assert }) => {
    const body = JSON.parse(
      createWebhookBody({
        automation: { webhookType: 'wecom' } satisfies Pick<AiAutomation, 'webhookType'>,
        run,
        status: 'failed',
        summary: '🙂'.repeat(3_000),
        error: '模型暂时不可用',
      })
    ) as { msgtype: string; text: { content: string } }

    assert.equal(body.msgtype, 'text')
    assert.include(body.text.content, '任务：每日摘要')
    assert.include(body.text.content, '状态：失败')
    assert.include(body.text.content, '错误：模型暂时不可用')
    assert.isAtMost(Buffer.byteLength(body.text.content), 2_048)
    assert.isTrue(body.text.content.endsWith('…'))
  })

  test('signs webhook payloads deterministically with HMAC-SHA256', ({ assert }) => {
    const sig1 = signWebhookPayload('top-secret', '1700000000', '{"ok":true}')
    const sig2 = signWebhookPayload('top-secret', '1700000000', '{"ok":true}')
    const sigOther = signWebhookPayload('top-secret', '1700000001', '{"ok":true}')

    assert.match(sig1, /^sha256=[a-f0-9]{64}$/)
    assert.equal(sig1, sig2)
    assert.notEqual(sig1, sigOther)
  })

  test('retries transient webhook errors with exponential backoff and skips 4xx', async ({
    assert,
  }) => {
    const delays: number[] = []
    let calls = 0
    const outcome = await executeWebhookWithRetry(
      async () => {
        calls += 1
        if (calls < 3) throw new WebhookHttpError(502)
        return 'ok'
      },
      { baseDelayMs: 10, jitterRatio: 0, sleep: async (ms) => void delays.push(ms) }
    )
    assert.equal(outcome.result, 'ok')
    assert.equal(outcome.attempts, 3)
    assert.deepEqual(delays, [10, 20])

    const jitteredDelays: number[] = []
    let jitterCalls = 0
    await executeWebhookWithRetry(
      async () => {
        jitterCalls += 1
        if (jitterCalls < 3) throw new WebhookHttpError(503)
        return 'ok'
      },
      {
        baseDelayMs: 100,
        jitterRatio: 0.2,
        random: () => 1,
        sleep: async (ms) => void jitteredDelays.push(ms),
      }
    )
    assert.deepEqual(jitteredDelays, [120, 240])

    let clientErrorCalls = 0
    await assert.rejects(
      () =>
        executeWebhookWithRetry(
          async () => {
            clientErrorCalls += 1
            throw new WebhookHttpError(400)
          },
          { baseDelayMs: 10, sleep: async () => undefined }
        ),
      /HTTP 400/
    )
    assert.equal(clientErrorCalls, 1)
  })

  test('fails delivery instead of sending unsigned webhook when secret fails to decrypt', async ({
    assert,
  }) => {
    const results = await deliverAiAutomationRun({
      automation: {
        webhookType: 'generic',
        encryptedWebhookUrl: encryption.encrypt('https://93.184.216.34/webhook'),
        encryptedWebhookSecret: 'corrupted-ciphertext',
      } as AiAutomation,
      run: run as AiAutomationRun,
      status: 'completed',
      summary: 'done',
    })

    assert.equal(results.webhook?.status, 'failed')
    assert.include(results.webhook?.error ?? '', '签名密钥无法解密')
  })
})
