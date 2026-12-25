import { test } from '@japa/runner'

import { createSandboxedBashOperations } from '#ai/agent/pi/sandbox_bash'

test.group('Pi native sandboxed bash', () => {
  test('rejects a shell outside the managed workspace before spawning', async ({ assert }) => {
    const ops = createSandboxedBashOperations({ enabledSkills: ['sample'] })
    await assert.rejects(() => ops.exec('true', '/', { onData: () => {} }), '技能工作区无效')
  })
  test('exposes Pi-native BashOperations backed by sandbox-runtime', ({ assert }) => {
    const ops = createSandboxedBashOperations({ enabledSkills: [], timeoutMs: 5_000 })
    assert.isFunction(ops.exec)
  })
})
