import { test } from '@japa/runner'
import { DateTime } from 'luxon'

import {
  createAiAgentRuntimeContext,
  serializeAiAgentRuntimeContext,
} from '#ai/core/ai_agent_runtime_context'
import { aiChatRuntimeContextValidator } from '#validators/ai_chat'

test.group('AI agent runtime context', () => {
  const now = DateTime.fromISO('2026-09-08T13:10:00Z').setZone('Asia/Shanghai') as DateTime<boolean>

  test('serializes the current time using the runtime timezone', ({ assert }) => {
    const context = createAiAgentRuntimeContext(now)

    assert.deepEqual(context.currentTime, {
      utc: '2026-09-08T13:10:00Z',
      local: '2026-09-08T21:10:00+08:00',
      timeZone: 'Asia/Shanghai',
      weekday: '星期二',
    })
    assert.isString(context.locale)
  })

  test('uses the validated user timezone for local time and weekday', ({ assert }) => {
    const context = createAiAgentRuntimeContext(now, 'America/Los_Angeles')

    assert.deepEqual(context.currentTime, {
      utc: '2026-09-08T13:10:00Z',
      local: '2026-09-08T06:10:00-07:00',
      timeZone: 'America/Los_Angeles',
      weekday: '星期二',
    })
    assert.deepEqual(
      JSON.parse(serializeAiAgentRuntimeContext(now, 'America/Los_Angeles')),
      context
    )
  })

  test('validates IANA timezone identifiers', async ({ assert }) => {
    assert.deepEqual(await aiChatRuntimeContextValidator.validate({ timeZone: 'Asia/Shanghai' }), {
      timeZone: 'Asia/Shanghai',
    })
    await assert.rejects(() =>
      aiChatRuntimeContextValidator.validate({ timeZone: 'Mars/Olympus_Mons' })
    )
  })

  test('produces JSON instead of markup', ({ assert }) => {
    const serialized = serializeAiAgentRuntimeContext(now)

    assert.deepEqual(JSON.parse(serialized), createAiAgentRuntimeContext(now))
    assert.notInclude(serialized, '<')
    assert.notInclude(serialized, '>')
  })
})
