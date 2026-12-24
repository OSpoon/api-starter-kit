import { spawn } from 'node:child_process'

import { SandboxManager } from '@anthropic-ai/sandbox-runtime'
import type { BashOperations } from '@earendil-works/pi-coding-agent'

let sandboxInitPromise: Promise<void> | undefined

function ensureSandboxInitialized() {
  sandboxInitPromise ??= SandboxManager.initialize({
    network: { allowedDomains: [], deniedDomains: [], strictAllowlist: true },
    filesystem: { denyRead: [], allowWrite: [], denyWrite: [] },
    enableWeakerNestedSandbox: false,
  }).catch((error: unknown) => {
    sandboxInitPromise = undefined
    throw error
  })
  return sandboxInitPromise
}

/**
 * Pi-native `BashOperations` backed by `@anthropic-ai/sandbox-runtime`.
 * Prevents arbitrary network access and restricts filesystem writes when
 * Pi's built-in `bash` tool is enabled in an isolated workspace session.
 */
export function createSandboxedBashOperations(options?: { timeoutMs?: number }): BashOperations {
  return {
    async exec(command, cwd, execOptions) {
      await ensureSandboxInitialized()
      const wrappedCommand = await SandboxManager.wrapWithSandbox(command)
      const effectiveTimeoutMs =
        execOptions.timeout !== undefined ? execOptions.timeout * 1_000 : options?.timeoutMs

      return new Promise<{ exitCode: number | null }>((resolve, reject) => {
        const child = spawn('/bin/bash', ['-lc', wrappedCommand], {
          cwd,
          env: execOptions.env ?? { PATH: process.env.PATH ?? '/usr/bin:/bin' },
          stdio: ['ignore', 'pipe', 'pipe'],
        })

        let settled = false
        const finish = (exitCode: number | null) => {
          if (settled) return
          settled = true
          if (timer) clearTimeout(timer)
          execOptions.signal?.removeEventListener('abort', onAbort)
          resolve({ exitCode })
        }

        const onAbort = () => {
          child.kill('SIGTERM')
          finish(143)
        }

        const timer =
          effectiveTimeoutMs && effectiveTimeoutMs > 0
            ? setTimeout(() => {
                child.kill('SIGTERM')
                finish(124)
              }, effectiveTimeoutMs)
            : undefined

        if (execOptions.signal?.aborted) {
          onAbort()
          return
        }
        execOptions.signal?.addEventListener('abort', onAbort, { once: true })

        child.stdout.on('data', (chunk: Buffer) => execOptions.onData(chunk))
        child.stderr.on('data', (chunk: Buffer) => execOptions.onData(chunk))
        child.once('error', (error) => {
          if (settled) return
          settled = true
          if (timer) clearTimeout(timer)
          execOptions.signal?.removeEventListener('abort', onAbort)
          reject(error)
        })
        child.once('close', (code, signal) => {
          if (code !== null) {
            finish(code)
            return
          }
          finish(signal ? 128 : null)
        })
      })
    },
  }
}
