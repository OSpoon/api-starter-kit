import { spawn } from 'node:child_process'
import { constants } from 'node:fs'
import { access, lstat, mkdtemp, readdir, realpath, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { extname, join, relative, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

import { SandboxManager } from '@anthropic-ai/sandbox-runtime'

import { getPiAgentPath } from '#ai/agent/pi/paths'

const maxOutputBytes = 64 * 1024
const defaultSandboxTimeoutMs = 60_000
const maxSkillContextJsonBytes = 64 * 1024
const supportedScriptExtensions = new Set(['.js', '.mjs', '.cjs', '.py', '.sh', '.bash'])
const runnerPath = '/opt/homebrew/bin:/opt/local/bin:/usr/local/bin:/usr/bin:/bin'
const seccompHelperPath =
  process.platform === 'linux' && (process.arch === 'x64' || process.arch === 'arm64')
    ? fileURLToPath(
        new URL(
          `../vendor/seccomp/${process.arch}/apply-seccomp`,
          import.meta.resolve('@anthropic-ai/sandbox-runtime')
        )
      )
    : undefined
let sandboxInitialization: Promise<void> | undefined
const activeProcesses = new Set<{ stop: () => void; finished: Promise<void> }>()

function getSandboxInitialization() {
  sandboxInitialization ??= SandboxManager.initialize({
    network: { allowedDomains: [], deniedDomains: [], strictAllowlist: true },
    filesystem: { denyRead: [], allowWrite: [], denyWrite: [] },
    enableWeakerNestedSandbox: false,
  }).catch((error: unknown) => {
    sandboxInitialization = undefined
    throw error
  })
  return sandboxInitialization
}

export async function resetAiAgentSkillSandbox() {
  try {
    const running = [...activeProcesses]
    for (const entry of running) entry.stop()
    await Promise.all(running.map((entry) => entry.finished))
    await SandboxManager.reset()
  } finally {
    sandboxInitialization = undefined
  }
}

function quoteShellArgument(value: string) {
  return `'${value.replaceAll("'", "'\\''")}'`
}

function getSkillsRoot() {
  return getPiAgentPath('skills', '.agents', 'skills')
}

export async function wrapSkillBash(
  command: string,
  cwd: string,
  enabledSkills: readonly string[],
  signal?: AbortSignal,
  sandboxCwd?: string
) {
  const root = getSkillsRoot()
  if (resolve(cwd) !== root || !enabledSkills.length) throw new Error('技能工作区无效')
  const directories = enabledSkills.map((code) => {
    const directory = resolve(root, code)
    if (
      !code ||
      code === '.' ||
      code === '..' ||
      relative(root, directory) !== code ||
      code.includes(sep)
    )
      throw new Error('技能名称无效')
    return directory
  })
  const effectiveCwd = sandboxCwd ? resolve(sandboxCwd) : root
  await getSandboxInitialization()
  return SandboxManager.wrapWithSandboxArgv(
    command,
    '/bin/bash',
    {
      filesystem: {
        denyRead: [
          resolve(process.cwd()),
          getPiAgentPath(),
          resolve(process.env.HOME ?? '/home/node'),
        ],
        allowRead: [
          ...directories,
          ...(sandboxCwd ? [effectiveCwd] : []),
          ...(seccompHelperPath ? [seccompHelperPath] : []),
        ],
        allowWrite: [],
        denyWrite: [resolve(process.cwd()), getPiAgentPath(), '/tmp/claude'],
      },
    },
    signal,
    effectiveCwd
  )
}

async function validateSkillSources(skillDirectory: string) {
  const pending = [skillDirectory]
  const scripts: string[] = []

  while (pending.length) {
    const directory = pending.pop()!
    for (const entry of await readdir(directory, { withFileTypes: true })) {
      const path = join(directory, entry.name)
      if (entry.isSymbolicLink()) throw new Error('技能目录不能包含符号链接')
      if (entry.isDirectory()) {
        pending.push(path)
        continue
      }
      if (!entry.isFile() || !supportedScriptExtensions.has(extname(entry.name).toLowerCase())) {
        continue
      }

      await lstat(path)
      scripts.push(relative(skillDirectory, path).split(sep).join('/'))
    }
  }

  return scripts.sort()
}

export async function getAiAgentSkillScriptPaths(skillDirectory: string) {
  return validateSkillSources(await realpath(skillDirectory))
}

async function getPythonPath() {
  for (const directory of runnerPath.split(':')) {
    const path = join(directory, 'python3')
    try {
      await access(path, constants.X_OK)
      const resolvedPath = await realpath(path)
      const home = resolve(process.env.HOME ?? '/home/node')
      if (resolvedPath !== home && !resolvedPath.startsWith(`${home}${sep}`)) return resolvedPath
    } catch {
      continue
    }
  }
  throw new Error('未找到可用的 Python 3 解释器')
}

function createBoundedOutput() {
  const chunks: Buffer[] = []
  let size = 0
  let truncated = false
  return {
    append(chunk: Buffer) {
      const remaining = maxOutputBytes - size
      if (remaining <= 0) {
        truncated = true
        return
      }
      const boundedChunk = chunk.subarray(0, remaining)
      chunks.push(boundedChunk)
      size += boundedChunk.length
      if (boundedChunk.length < chunk.length) truncated = true
    },
    toString() {
      const content = Buffer.concat(chunks).toString('utf8')
      return truncated ? `${content}\n[输出已截断：每个流最多保留 64 KiB]` : content
    },
    get truncated() {
      return truncated
    },
  }
}

export function runSandboxedChildProcess(input: {
  argv: string[]
  cwd: string
  env?: NodeJS.ProcessEnv
  timeoutMs?: number
  signal?: AbortSignal
  onStdout?: (chunk: Buffer) => void
  onStderr?: (chunk: Buffer) => void
}) {
  return new Promise<{
    exitCode: number | null
    errorMessage: string
    aborted: boolean
    timedOut: boolean
  }>((resolveResult, reject) => {
    if (input.signal?.aborted) {
      resolveResult({ exitCode: 143, errorMessage: '', aborted: true, timedOut: false })
      return
    }
    const child = spawn(input.argv[0]!, input.argv.slice(1), {
      cwd: input.cwd,
      detached: true,
      env: input.env ?? { PATH: runnerPath },
      stdio: ['ignore', 'pipe', 'pipe'],
    })
    let errorMessage = ''
    let settled = false
    let aborted = false
    let timedOut = false
    let termination: Promise<void> | undefined
    let resolveFinished!: () => void
    const finished = new Promise<void>((resolveCompletion) => {
      resolveFinished = resolveCompletion
    })

    const signalProcessGroup = (signal: NodeJS.Signals | 0) => {
      // shortcut: process groups miss scripts that deliberately start a new session; use cgroups if that threat becomes in scope.
      if (child.pid === undefined) return false
      try {
        process.kill(-child.pid, signal)
        return true
      } catch {
        // The process group may already have exited.
        return false
      }
    }
    const terminateProcessGroup = () => {
      termination ??= new Promise<void>((resolveTermination) => {
        if (!signalProcessGroup('SIGTERM')) {
          resolveTermination()
          return
        }
        const poll = setInterval(() => {
          if (!signalProcessGroup(0)) {
            clearInterval(poll)
            clearTimeout(forceKill)
            child.stdout.destroy()
            child.stderr.destroy()
            resolveTermination()
          }
        }, 25)
        const forceKill = setTimeout(() => {
          clearInterval(poll)
          signalProcessGroup('SIGKILL')
          child.stdout.destroy()
          child.stderr.destroy()
          resolveTermination()
        }, 500)
        poll.unref()
        forceKill.unref()
      })
      return termination
    }
    const cleanup = () => {
      if (timer) clearTimeout(timer)
      input.signal?.removeEventListener('abort', onAbort)
      SandboxManager.cleanupAfterCommand()
      activeProcesses.delete(activeProcess)
      resolveFinished()
    }
    const finish = async (exitCode: number | null) => {
      if (settled) return
      settled = true
      await terminateProcessGroup()
      cleanup()
      resolveResult({ exitCode, errorMessage, aborted, timedOut })
    }
    const onAbort = () => {
      aborted = true
      void terminateProcessGroup()
    }
    const activeProcess = { stop: onAbort, finished }
    activeProcesses.add(activeProcess)

    const timer =
      input.timeoutMs && input.timeoutMs > 0
        ? setTimeout(() => {
            timedOut = true
            void terminateProcessGroup()
          }, input.timeoutMs)
        : undefined

    input.signal?.addEventListener('abort', onAbort, { once: true })

    child.stdout.on('data', (chunk: Buffer) => input.onStdout?.(chunk))
    child.stderr.on('data', (chunk: Buffer) => input.onStderr?.(chunk))
    child.once('error', (error) => {
      errorMessage = error.message
      if (child.pid === undefined) {
        if (settled) return
        settled = true
        cleanup()
        reject(error)
      }
    })
    // Descendants can keep inherited pipes open after the parent exits.
    child.once('exit', () => void terminateProcessGroup())
    child.once('close', (code, signal) => {
      if (aborted) {
        void finish(143)
        return
      }
      if (timedOut) {
        void finish(124)
        return
      }
      void finish(code !== null ? code : signal ? 128 : null)
    })
  })
}

async function runSandboxProcess(input: {
  argv: string[]
  skillDirectory: string
  temporaryDirectory: string
  contextJson: string
  timeoutMs?: number
  signal?: AbortSignal
}) {
  const stdout = createBoundedOutput()
  const stderr = createBoundedOutput()
  const timeoutMs = input.timeoutMs ?? defaultSandboxTimeoutMs
  const result = await runSandboxedChildProcess({
    argv: input.argv,
    cwd: input.skillDirectory,
    env: {
      PATH: runnerPath,
      LANG: 'C.UTF-8',
      HOME: input.temporaryDirectory,
      TMPDIR: input.temporaryDirectory,
      ASSISTANT_SKILL_CONTEXT_JSON: input.contextJson,
    },
    timeoutMs,
    signal: input.signal,
    onStdout: (chunk) => stdout.append(chunk),
    onStderr: (chunk) => stderr.append(chunk),
  })
  if (result.aborted) {
    throw new DOMException('AI request was cancelled', 'AbortError')
  }
  const stderrText = stderr.toString() || result.errorMessage
  return {
    exitCode: result.exitCode,
    stdout: stdout.toString(),
    stderr: result.timedOut
      ? `${stderrText ? `${stderrText}\n` : ''}[执行超时：已超过 ${Math.round(timeoutMs / 1000)} 秒]`
      : stderrText,
    stdoutTruncated: stdout.truncated,
    stderrTruncated: stderr.truncated,
  }
}

export async function executeAiAgentSkillScript(input: {
  skillDirectory: string
  scriptPath: string
  runtime: 'node' | 'python' | 'bash'
  args: string[]
  context: object
  signal?: AbortSignal
}) {
  const contextJson = JSON.stringify(input.context)
  if (Buffer.byteLength(contextJson, 'utf8') > maxSkillContextJsonBytes) {
    throw new Error(`技能运行时上下文超过大小上限（最大 ${maxSkillContextJsonBytes / 1024} KiB）`)
  }
  if (input.signal?.aborted) throw new DOMException('AI request was cancelled', 'AbortError')

  const skillDirectory = await resolve(input.skillDirectory)
  const temporaryDirectory = await mkdtemp(join(tmpdir(), 'ai-agent-skill-'))
  try {
    await validateSkillSources(skillDirectory)
    await getSandboxInitialization()
    const appDirectory = resolve(process.cwd())
    const executable =
      input.runtime === 'node'
        ? process.execPath
        : input.runtime === 'python'
          ? await getPythonPath()
          : '/bin/bash'
    const scriptPath = join(skillDirectory, input.scriptPath)
    const runtimeArgs =
      input.runtime === 'node'
        ? [
            '--permission',
            '--max-old-space-size=256',
            `--allow-fs-read=${skillDirectory},${temporaryDirectory}`,
            `--allow-fs-write=${temporaryDirectory}`,
            scriptPath,
            ...input.args,
          ]
        : input.runtime === 'python'
          ? ['-I', '-B', scriptPath, ...input.args]
          : ['--noprofile', '--norc', scriptPath, ...input.args]
    const command = [
      `TMPDIR=${quoteShellArgument(temporaryDirectory)}`,
      'exec',
      quoteShellArgument(executable),
      ...runtimeArgs.map(quoteShellArgument),
    ].join(' ')
    const wrapped = await SandboxManager.wrapWithSandboxArgv(
      command,
      '/bin/bash',
      {
        filesystem: {
          denyRead: [appDirectory, getSkillsRoot(), resolve(process.env.HOME ?? '/home/node')],
          allowRead: [
            skillDirectory,
            executable,
            ...(seccompHelperPath ? [seccompHelperPath] : []),
          ],
          allowWrite: [temporaryDirectory],
          denyWrite: [appDirectory, getSkillsRoot(), '/tmp/claude'],
        },
      },
      input.signal,
      skillDirectory
    )

    return await runSandboxProcess({
      argv: wrapped.argv,
      skillDirectory,
      temporaryDirectory,
      contextJson,
      signal: input.signal,
    })
  } finally {
    await rm(temporaryDirectory, { recursive: true, force: true })
  }
}
