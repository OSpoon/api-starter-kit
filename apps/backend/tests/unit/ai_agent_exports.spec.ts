import { test } from '@japa/runner'

import { createPiAgentSession } from '#ai/agent/pi'

test.group('AI agent exports', () => {
  test('exposes createPiAgentSession from the Pi entry point', ({ assert }) => {
    assert.isFunction(createPiAgentSession)
  })
})
