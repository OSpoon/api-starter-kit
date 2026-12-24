import { test } from '@japa/runner'

import { createSandboxedBashOperations } from '#ai/agent/pi/sandbox_bash'

test.group('Pi native sandboxed bash', () => {
  test('exposes Pi-native BashOperations backed by sandbox-runtime', ({ assert }) => {
    const ops = createSandboxedBashOperations({ timeoutMs: 5_000 })
    assert.isFunction(ops.exec)
  })
})
