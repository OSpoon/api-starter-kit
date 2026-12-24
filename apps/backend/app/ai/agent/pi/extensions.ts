import { lstat, mkdir, readFile, realpath, symlink } from 'node:fs/promises'
import { dirname, isAbsolute, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

import type { Agent, AgentMessage, AgentTool } from '@earendil-works/pi-agent-core'
import type { Message } from '@earendil-works/pi-ai'
import {
  AgentSession as PiSdkAgentSession,
  createBashToolDefinition,
  DefaultResourceLoader,
  type Extension,
  type ModelRuntime,
  SessionManager,
  SettingsManager,
  type ToolDefinition,
} from '@earendil-works/pi-coding-agent'

import { isRecord } from '#support/is_record'

import {
  createHeadlessExtensionUIContext,
  type ExtensionUiDialogHandler,
  type ExtensionUiNotification,
} from './extension_ui_context.js'
import { assertPinnedPiPackages, parsePinnedAiAgentPiExtensionSource } from './package_source.js'
import { isWithinDirectory, readVerifiedPiPackageManifest } from './package_verification.js'
import { getPiAgentPath } from './paths.js'
import { createSandboxedBashOperations } from './sandbox_bash.js'

export { assertPinnedPiPackages }

export function assertPiExtensionToolNamesDoNotConflict(
  extensions: Array<{ tools: ReadonlyMap<string, unknown> }>,
  applicationToolNames: readonly string[]
) {
  const applicationNames = new Set(applicationToolNames)
  const extensionNames = [...new Set(extensions.flatMap(({ tools }) => [...tools.keys()]))]
  const collisions = extensionNames.filter((name) => applicationNames.has(name))
  if (collisions.length > 0) {
    throw new Error(
      `Pi extension tools cannot override application tools: ${collisions.join(', ')}`
    )
  }
}

export async function assertInstalledPiPackages(packages: unknown, agentDir: string) {
  if (!Array.isArray(packages)) return
  const trustedRoot = await realpath(agentDir)
  for (const entry of packages) {
    const source = typeof entry === 'string' ? entry : isRecord(entry) ? entry.source : undefined
    if (typeof source !== 'string') throw new Error('Pi extension package source is invalid')
    const pinnedSource = parsePinnedAiAgentPiExtensionSource(source)

    const packageDir = resolve(trustedRoot, 'npm', 'node_modules', pinnedSource.name)
    const { manifest } = await readVerifiedPiPackageManifest(trustedRoot, packageDir, source)
    if (
      !manifest ||
      manifest.name !== pinnedSource.name ||
      manifest.version !== pinnedSource.version
    ) {
      throw new Error(`Pi extension package version does not match its pinned source: ${source}`)
    }
  }
}

async function findPiPackageRoot(entryPoint: string, expectedName: string) {
  let directory = dirname(fileURLToPath(entryPoint))
  while (directory !== dirname(directory)) {
    try {
      const manifest = JSON.parse(await readFile(resolve(directory, 'package.json'), 'utf8')) as {
        name?: unknown
      }
      if (manifest.name === expectedName) return realpath(directory)
    } catch {
      // Keep walking until the package manifest is found.
    }
    directory = dirname(directory)
  }
  throw new Error(`Pi host package is unavailable: ${expectedName}`)
}

async function resolvePiHostPackageAliases() {
  const packageRoot = async (name: string) => findPiPackageRoot(import.meta.resolve(name), name)
  const [agentCore, ai, codingAgent, typebox] = await Promise.all([
    packageRoot('@earendil-works/pi-agent-core'),
    packageRoot('@earendil-works/pi-ai'),
    packageRoot('@earendil-works/pi-coding-agent'),
    packageRoot('typebox'),
  ])
  const tui = await realpath(resolve(dirname(codingAgent), 'pi-tui'))
  const aliases = new Map<string, string>()
  for (const [name, target] of [
    ['pi-agent-core', agentCore],
    ['pi-ai', ai],
    ['pi-coding-agent', codingAgent],
    ['pi-tui', tui],
  ] as const) {
    aliases.set(`@earendil-works/${name}`, target)
    aliases.set(`@mariozechner/${name}`, target)
  }
  aliases.set('typebox', typebox)
  aliases.set('@sinclair/typebox', typebox)
  return aliases
}

export async function ensurePiHostPackageAliases(agentDir: string) {
  const nodeModulesDir = resolve(agentDir, 'npm/node_modules')
  const aliases = await resolvePiHostPackageAliases()
  await mkdir(nodeModulesDir, { recursive: true, mode: 0o700 })

  for (const [name, target] of aliases) {
    const aliasPath = resolve(nodeModulesDir, name)
    await mkdir(dirname(aliasPath), { recursive: true, mode: 0o700 })
    const existing = await lstat(aliasPath).catch((error: NodeJS.ErrnoException) => {
      if (error.code === 'ENOENT') return undefined
      throw error
    })
    if (existing) {
      await assertPiHostPackageAliasTarget(aliasPath, name, target)
      continue
    }
    try {
      await symlink(target, aliasPath, 'dir')
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error
      await assertPiHostPackageAliasTarget(aliasPath, name, target)
    }
  }
}

async function assertPiHostPackageAliasTarget(aliasPath: string, name: string, target: string) {
  const currentTarget = await realpath(aliasPath).catch(() => undefined)
  if (currentTarget !== target) {
    throw new Error(`Pi host package alias conflicts with an installed package: ${name}`)
  }
}

export async function assertTrustedPiExtensionPaths(
  extensions: Array<Pick<Extension, 'path'>>,
  agentDir: string
) {
  const trustedRoot = await realpath(agentDir)
  for (const extension of extensions) {
    if (!isAbsolute(extension.path)) {
      throw new Error(`Pi extension path must be absolute: ${extension.path}`)
    }
    const extensionPath = await realpath(extension.path)
    if (!isWithinDirectory(trustedRoot, extensionPath)) {
      throw new Error(`Pi extension is outside the trusted Pi agent directory: ${extension.path}`)
    }
  }
}

export async function createPiSdkSession(input: {
  loadExtensions?: boolean
  enableNativeSkills?: boolean
  enabledSkillNames?: string[]
  sandboxWorkspace?: {
    cwd: string
    allowedToolNames?: string[]
  }
  onExtensionUiEvent?: (event: ExtensionUiNotification) => void
  onExtensionUiDialog?: ExtensionUiDialogHandler
  cwd: string
  systemPrompt: string
  agent: Agent
  modelRuntime: ModelRuntime
  messages: AgentMessage[]
}) {
  const configuredAgentDir = getPiAgentPath('agent')
  await mkdir(configuredAgentDir, { recursive: true, mode: 0o700 })
  const agentDir = await realpath(resolve(configuredAgentDir))

  // Pi otherwise installs or updates configured packages while resolving resources.
  process.env.PI_OFFLINE = '1'
  const settingsManager = input.loadExtensions
    ? (() => {
        const configuredSettings = SettingsManager.create(input.cwd, agentDir, {
          projectTrusted: false,
        })
        const errors = configuredSettings.drainErrors()
        if (errors.length > 0) {
          throw new Error(
            `Invalid Pi agent settings: ${errors.map(({ error }) => error.message).join('; ')}`
          )
        }
        const settings = configuredSettings.getGlobalSettings()
        if (settings.extensions?.length) {
          throw new Error('Configure Pi extension packages through Agent configuration')
        }
        assertPinnedPiPackages(settings.packages)
        return SettingsManager.inMemory({ packages: settings.packages }, { projectTrusted: false })
      })()
    : SettingsManager.inMemory({}, { projectTrusted: false })
  if (input.loadExtensions) {
    const packages = settingsManager.getGlobalSettings().packages
    await assertInstalledPiPackages(packages, agentDir)
    if (Array.isArray(packages) && packages.length > 0) {
      await ensurePiHostPackageAliases(agentDir)
    }
  }
  settingsManager.applyOverrides({ compaction: { enabled: false }, retry: { enabled: false } })

  const enableNativeSkills = input.enableNativeSkills === true
  const managedSkillsDir = getPiAgentPath('skills', '.agents', 'skills')
  const allowedSkills = input.enabledSkillNames ? new Set(input.enabledSkillNames) : undefined
  const resourceLoader = new DefaultResourceLoader({
    cwd: input.cwd,
    agentDir,
    settingsManager,
    systemPrompt: input.systemPrompt,
    noExtensions: !input.loadExtensions,
    noSkills: !enableNativeSkills,
    additionalSkillPaths: enableNativeSkills ? [managedSkillsDir] : undefined,
    skillsOverride:
      enableNativeSkills && allowedSkills
        ? (base) => ({
            skills: base.skills.filter((skill) => allowedSkills.has(skill.name)),
            diagnostics: base.diagnostics,
          })
        : undefined,
    noPromptTemplates: !enableNativeSkills,
    noThemes: true,
    noContextFiles: !enableNativeSkills,
  })
  await resourceLoader.reload()
  const extensionSet = resourceLoader.getExtensions()
  if (extensionSet.errors.length > 0) {
    throw new Error(
      `Pi extension loading failed: ${extensionSet.errors.map(({ error }) => error).join('; ')}`
    )
  }
  if (input.loadExtensions) await assertTrustedPiExtensionPaths(extensionSet.extensions, agentDir)

  const sessionManager = SessionManager.inMemory(input.cwd)
  for (const message of input.messages) sessionManager.appendMessage(message as Message)
  const toolNames = input.agent.state.tools.map((tool) => tool.name)
  if (input.loadExtensions)
    assertPiExtensionToolNamesDoNotConflict(extensionSet.extensions, toolNames)
  const sandboxWorkspace = input.sandboxWorkspace
  const appToolDefinitions: ToolDefinition[] = input.agent.state.tools.map(
    (tool) =>
      ({
        name: tool.name,
        label: tool.label ?? tool.name,
        description: tool.description,
        parameters: tool.parameters,
        executionMode: tool.executionMode,
        execute: (toolCallId, params, signal, onUpdate) =>
          (tool as AgentTool).execute(toolCallId, params, signal, onUpdate),
      }) as ToolDefinition
  )
  const customTools: ToolDefinition[] = [
    ...appToolDefinitions,
    ...(sandboxWorkspace
      ? [
          createBashToolDefinition(sandboxWorkspace.cwd, {
            operations: createSandboxedBashOperations(),
            exposeSessionEnvironment: false,
          }) as unknown as ToolDefinition,
        ]
      : []),
  ]
  const extensionToolNames = [
    ...new Set(extensionSet.extensions.flatMap(({ tools }) => [...tools.keys()])),
  ]
  const allowedToolNames = [
    ...new Set([
      ...toolNames,
      ...extensionToolNames,
      ...(sandboxWorkspace?.allowedToolNames ?? []),
    ]),
  ]
  const session = new PiSdkAgentSession({
    agent: input.agent,
    sessionManager,
    settingsManager,
    cwd: sandboxWorkspace?.cwd ?? input.cwd,
    resourceLoader,
    modelRuntime: input.modelRuntime,
    customTools,
    allowedToolNames,
    initialActiveToolNames: allowedToolNames,
  })
  try {
    await session.bindExtensions({
      mode: 'rpc',
      uiContext: createHeadlessExtensionUIContext(
        input.onExtensionUiEvent,
        input.onExtensionUiDialog
      ),
    })
  } catch (error) {
    session.dispose()
    throw error
  }
  return session
}
