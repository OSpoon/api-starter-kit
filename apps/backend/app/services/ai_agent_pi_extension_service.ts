import { mkdir, realpath } from 'node:fs/promises'
import { resolve } from 'node:path'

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

  constructor(operation: 'install' | 'remove' | 'update', cause?: unknown) {
    const label = operation === 'install' ? '安装' : operation === 'remove' ? '移除' : '更新'
    const detail =
      cause instanceof Error && cause.message.trim() ? cause.message.trim() : '未知错误'
    super(`Pi 扩展包${label}失败（${detail}）`)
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

async function runPiPackageOperation(operation: 'install' | 'remove' | 'update', source?: string) {
  const { agentDir, packageManager } = createPackageManager()
  await mkdir(agentDir, { recursive: true, mode: 0o700 })
  const previousOffline = process.env.PI_OFFLINE
  delete process.env.PI_OFFLINE
  try {
    if (operation === 'install') {
      await packageManager.installAndPersist(source!)
    } else if (operation === 'remove') {
      await packageManager.removeAndPersist(source!)
    } else {
      await packageManager.update(source)
    }
  } catch (error) {
    throw new AiAgentPiExtensionPackageOperationError(operation, error)
  } finally {
    if (previousOffline === undefined) delete process.env.PI_OFFLINE
    else process.env.PI_OFFLINE = previousOffline
  }
}

export async function updateAiAgentPiExtensionPackage(source?: string) {
  const normalized = source ? parsePinnedAiAgentPiExtensionSource(source).source : undefined
  await serializePackageMutation(() => runPiPackageOperation('update', normalized))
}

export async function installAiAgentPiExtensionPackage(source: string) {
  const packageSource = parsePinnedAiAgentPiExtensionSource(source)
  await serializePackageMutation(() => runPiPackageOperation('install', packageSource.source))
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
    await runPiPackageOperation('remove', packageSource.source)
    return packageSource
  })
}
