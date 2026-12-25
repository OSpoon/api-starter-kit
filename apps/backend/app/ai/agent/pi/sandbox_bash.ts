import type { BashOperations } from '@earendil-works/pi-coding-agent'

import { runSandboxedChildProcess, wrapSkillBash } from '#services/ai_agent_skill_execution_service'

/**
 * Pi-native `BashOperations` backed by `@anthropic-ai/sandbox-runtime`.
 * Prevents arbitrary network access and restricts filesystem writes when
 * Pi's built-in `bash` tool is enabled in an isolated workspace session.
 */
export function createSandboxedBashOperations(options: {
  enabledSkills: readonly string[]
  timeoutMs?: number
}): BashOperations {
  return {
    async exec(command, cwd, execOptions) {
      const { argv } = await wrapSkillBash(command, cwd, options.enabledSkills, execOptions.signal)
      const effectiveTimeoutMs =
        execOptions.timeout !== undefined ? execOptions.timeout * 1_000 : options?.timeoutMs
      const result = await runSandboxedChildProcess({
        argv,
        cwd,
        timeoutMs: effectiveTimeoutMs,
        signal: execOptions.signal,
        onStdout: execOptions.onData,
        onStderr: execOptions.onData,
      })
      return { exitCode: result.exitCode }
    },
  }
}
