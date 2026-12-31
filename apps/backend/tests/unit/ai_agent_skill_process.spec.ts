import { getEventListeners } from 'node:events'
import { setTimeout as delay } from 'node:timers/promises'

import { test } from '@japa/runner'

import {
  resetAiAgentSkillSandbox,
  runSandboxedChildProcess,
} from '#services/ai_agent_skill_execution_service'

async function hasExited(pid: number) {
  for (let attempt = 0; attempt < 40; attempt++) {
    try {
      process.kill(pid, 0)
    } catch {
      return true
    }
    await delay(25)
  }
  return false
}

test.group('AI skill process lifecycle', () => {
  for (const ignoreTerm of [false, true]) {
    test(`reaps background children holding inherited pipes (ignore TERM: ${ignoreTerm})`, async ({
      assert,
    }) => {
      let output = ''
      const startedAt = Date.now()
      const result = await runSandboxedChildProcess({
        argv: ['/bin/bash', '-c', `${ignoreTerm ? "trap '' TERM; " : ''}sleep 30 & echo $!`],
        cwd: '/tmp',
        timeoutMs: 3_000,
        onStdout: (chunk) => (output += chunk.toString()),
      })
      assert.equal(result.exitCode, 0)
      assert.isFalse(result.timedOut)
      assert.isBelow(Date.now() - startedAt, 2_000)
      assert.isTrue(await hasExited(Number(output.trim())))
    }).timeout(5_000)
  }

  for (const cancel of [false, true]) {
    test(`reaps a running process on ${cancel ? 'abort' : 'timeout'}`, async ({ assert }) => {
      const controller = new AbortController()
      let output = ''
      const result = await runSandboxedChildProcess({
        argv: ['/bin/bash', '-c', "trap '' TERM; echo $$; exec sleep 30"],
        cwd: '/tmp',
        timeoutMs: cancel ? 3_000 : 100,
        signal: controller.signal,
        onStdout: (chunk) => {
          output += chunk.toString()
          if (cancel) controller.abort()
        },
      })
      assert.equal(result.exitCode, cancel ? 143 : 124)
      assert.equal(result.aborted, cancel)
      assert.equal(result.timedOut, !cancel)
      assert.isTrue(await hasExited(Number(output.trim())))
      assert.isEmpty(getEventListeners(controller.signal, 'abort'))
    }).timeout(5_000)
  }

  test('does not spawn an already cancelled command and handles spawn errors', async ({
    assert,
  }) => {
    const input = { argv: ['/missing-ai-skill-command'], cwd: '/tmp' }
    const result = await runSandboxedChildProcess({ ...input, signal: AbortSignal.abort() })
    assert.isTrue(result.aborted)
    await assert.rejects(() => runSandboxedChildProcess(input), /ENOENT/)
  })

  test('sandbox shutdown waits for running commands to be reaped', async ({ assert }) => {
    const ready = Promise.withResolvers<void>()
    let pid = 0
    const pending = runSandboxedChildProcess({
      argv: ['/bin/bash', '-c', 'echo $$; exec sleep 30'],
      cwd: '/tmp',
      timeoutMs: 3_000,
      onStdout: (chunk) => {
        pid = Number(chunk.toString().trim())
        ready.resolve()
      },
    })
    await ready.promise
    await resetAiAgentSkillSandbox()
    const result = await pending
    assert.isTrue(result.aborted)
    assert.isTrue(await hasExited(pid))
  }).timeout(5_000)
})
