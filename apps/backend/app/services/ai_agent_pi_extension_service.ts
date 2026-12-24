import { spawn } from 'node:child_process'
import { mkdir, realpath } from 'node:fs/promises'
import { resolve } from 'node:path'

import app from '@adonisjs/core/services/app'
import { DefaultPackageManager, SettingsManager } from '@earendil-works/pi-coding-agent'

import {
  assertPinnedPiPackages,
  parsePinnedAiAgentPiExtensionSource,
} from '#ai/agent/pi/package_source'
import { readVerifiedPiPackageManifest } from '#ai/agent/pi/package_verification'
import { getPiAgentPath } from '#ai/agent/pi/paths'
import { paginateItems } from '#support/pagination'

export { parsePinnedAiAgentPiExtensionSource } from '#ai/agent/pi/package_source'

export type AiAgentPiExtensionPackage = {
  source: string
  name: string
  version: string
  installedVersion: string | null
  installed: boolean
  updatedAt: string | null
}

export class AiAgentPiExtensionPackageNotFoundError extends Error {
  code = 'E_ROW_NOT_FOUND'
  status = 404

  constructor() {
    super('Pi 扩展包不存在')
    this.name = 'AiAgentPiExtensionPackageNotFoundError'
  }
}

export class AiAgentPiExtensionPackageOperationError extends Error {
  code = 'E_PI_PACKAGE_OPERATION'
  status = 502

  constructor(operation: 'install' | 'remove', code: number | null, signal: NodeJS.Signals | null) {
    super(
      `Pi 扩展包${operation === 'install' ? '安装' : '移除'}失败（${code ?? signal ?? '未知错误'}）`
    )
    this.name = 'AiAgentPiExtensionPackageOperationError'
  }
}

function createPackageManager() {
  const agentDir = resolve(getPiAgentPath('agent'))
  const settingsManager = SettingsManager.create(agentDir, agentDir, { projectTrusted: false })
  const errors = settingsManager.drainErrors()
  if (errors.length) {
    throw new Error(
      `Pi agent settings 无效：${errors.map(({ error }) => error.message).join('; ')}`
    )
  }
  assertPinnedPiPackages(settingsManager.getGlobalSettings().packages)
  return {
    agentDir,
    packageManager: new DefaultPackageManager({
      cwd: agentDir,
      agentDir,
      settingsManager,
      commandOutput: 'capture',
    }),
  }
}

export async function listAiAgentPiExtensionPackages(page: number, limit: number) {
  const { agentDir, packageManager } = createPackageManager()
  const configured = packageManager
    .listConfiguredPackages()
    .filter(({ scope }) => scope === 'user')
    .map(({ source }) => parsePinnedAiAgentPiExtensionSource(source))
    .sort((left, right) => left.name.localeCompare(right.name))

  const items = await Promise.all(
    configured.map(async ({ source, name, version }): Promise<AiAgentPiExtensionPackage> => {
      const installedPath = packageManager.getInstalledPath(source, 'user')
      if (!installedPath) {
        return { source, name, version, installedVersion: null, installed: false, updatedAt: null }
      }
      try {
        const root = await realpath(agentDir)
        const { manifest, manifestStat } = await readVerifiedPiPackageManifest(
          root,
          installedPath,
          source
        )
        const installedVersion =
          manifest && manifest.name === name && typeof manifest.version === 'string'
            ? manifest.version
            : null
        return {
          source,
          name,
          version,
          installedVersion,
          installed: installedVersion === version,
          updatedAt: manifestStat.mtime.toISOString(),
        }
      } catch {
        return { source, name, version, installedVersion: null, installed: false, updatedAt: null }
      }
    })
  )

  return paginateItems(items, page, limit)
}

let packageMutation: Promise<unknown> = Promise.resolve()

function serializePackageMutation<T>(operation: () => Promise<T>) {
  const result = packageMutation.then(operation, operation)
  packageMutation = result.then(
    () => undefined,
    () => undefined
  )
  return result
}

async function runPiPackageCommand(operation: 'install' | 'remove', source: string) {
  const { agentDir } = createPackageManager()
  const cliPath = app.makePath('node_modules/@earendil-works/pi-coding-agent/dist/bundle/cli.js')
  await mkdir(agentDir, { recursive: true, mode: 0o700 })
  const environment: NodeJS.ProcessEnv = { ...process.env, GIT_TERMINAL_PROMPT: '0' }
  delete environment.PI_OFFLINE

  const child = spawn(process.execPath, [cliPath, '--agent-dir', agentDir, operation, source], {
    cwd: agentDir,
    env: environment,
    stdio: 'ignore',
  })
  const result = await new Promise<{ code: number | null; signal: NodeJS.Signals | null }>(
    (resolveResult, reject) => {
      child.once('error', reject)
      child.once('close', (code, signal) => resolveResult({ code, signal }))
    }
  ).catch(() => {
    throw new AiAgentPiExtensionPackageOperationError(operation, null, null)
  })
  if (result.code !== 0) {
    throw new AiAgentPiExtensionPackageOperationError(operation, result.code, result.signal)
  }
}

export async function installAiAgentPiExtensionPackage(source: string) {
  const packageSource = parsePinnedAiAgentPiExtensionSource(source)
  await serializePackageMutation(() => runPiPackageCommand('install', packageSource.source))
  return packageSource
}

export async function removeAiAgentPiExtensionPackage(source: string) {
  const packageSource = parsePinnedAiAgentPiExtensionSource(source)
  return serializePackageMutation(async () => {
    const { packageManager } = createPackageManager()
    const configured = packageManager
      .listConfiguredPackages()
      .some((entry) => entry.scope === 'user' && entry.source === packageSource.source)
    if (!configured) throw new AiAgentPiExtensionPackageNotFoundError()
    await runPiPackageCommand('remove', packageSource.source)
    return packageSource
  })
}
