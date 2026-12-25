import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import type { BashOperations } from '@earendil-works/pi-coding-agent'

import { runSandboxedChildProcess, wrapSkillBash } from '#services/ai_agent_skill_execution_service'

/**
 * Pi-native `BashOperations` backed by `@anthropic-ai/sandbox-runtime`.
 * Prevents arbitrary network access and restricts filesystem writes when
 * Pi's built-in `bash` tool is enabled in an isolated workspace session.
 * Runs commands from an empty readable temp directory so scripts calling
 * `process.cwd()` do not fail with EPERM while disabled skills stay hidden.
 */
export function createSandboxedBashOperations(options: {
  enabledSkills: readonly string[]
  timeoutMs?: number
}): BashOperations {
  return {
    async exec(command, cwd, execOptions) {
      const sandboxCwd = await mkdtemp(join(tmpdir(), 'ai-agent-skill-bash-'))
      try {
        const { argv } = await wrapSkillBash(
          command,
          cwd,
          options.enabledSkills,
          execOptions.signal,
          sandboxCwd
        )
        const effectiveTimeoutMs =
          execOptions.timeout !== undefined ? execOptions.timeout * 1_000 : options?.timeoutMs
        const result = await runSandboxedChildProcess({
          argv,
          cwd: sandboxCwd,
          timeoutMs: effectiveTimeoutMs,
          signal: execOptions.signal,
          onStdout: execOptions.onData,
          onStderr: execOptions.onData,
        })
        return { exitCode: result.exitCode }
      } finally {
        await rm(sandboxCwd, { recursive: true, force: true })
      }
    },
  }
}
