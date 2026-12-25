import { test } from '@japa/runner'

import { getPiAgentPath } from '#ai/agent/pi/paths'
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
  test('runs commands from an isolated readable temp cwd so process.cwd() succeeds', async ({
    assert,
  }) => {
    const skillsRoot = getPiAgentPath('skills', '.agents', 'skills')
    const ops = createSandboxedBashOperations({ enabledSkills: ['sample'], timeoutMs: 10_000 })
    const chunks: Buffer[] = []
    const result = await ops.exec(`node -e "console.log(process.cwd())"`, skillsRoot, {
      onData: (chunk) => chunks.push(chunk),
    })
    const output = Buffer.concat(chunks).toString('utf8').trim()
    assert.equal(result.exitCode, 0)
    assert.isNotEmpty(output)
    assert.notInclude(output, skillsRoot)
  })
})
