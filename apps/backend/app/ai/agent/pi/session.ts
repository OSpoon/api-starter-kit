import { mkdir, realpath } from 'node:fs/promises'
import { relative, sep } from 'node:path'

import type { Agent, AgentMessage } from '@earendil-works/pi-agent-core'
import type { Message } from '@earendil-works/pi-ai'
import {
  AgentSession as PiSdkAgentSession,
  createBashToolDefinition,
  createReadToolDefinition,
  createToolSearchExtension,
  DefaultResourceLoader,
  type ModelRuntime,
  SessionManager,
  SettingsManager,
  type ToolDefinition,
} from '@earendil-works/pi-coding-agent'

import { loadAiAgentSkill } from '#services/ai_agent_skill_service'

import { getPiAgentPath } from './paths.js'
import { createSandboxedBashOperations } from './sandbox_bash.js'

const MAX_PREACTIVATED_DEFERRED_TOOLS = 8

/**
 * Keep deferred tools inactive until `tool_search` loads them, except for a small
 * bounded set of most-recently-used tools from the current conversation history
 * that are still present in `allowedToolNames` (still enabled and authorized).
 */
export function resolveInitialActiveToolNames(
  allowedToolNames: string[],
  deferred: Set<string>,
  messages: AgentMessage[]
): string[] {
  const allowed = new Set(allowedToolNames)
  const reactivated = new Set<string>()
  for (
    let i = messages.length - 1;
    i >= 0 && reactivated.size < MAX_PREACTIVATED_DEFERRED_TOOLS;
    i--
  ) {
    const message = messages[i] as {
      role?: string
      toolName?: unknown
      content?: unknown
    }
    if (message.role === 'toolResult' && typeof message.toolName === 'string') {
      if (deferred.has(message.toolName) && allowed.has(message.toolName)) {
        reactivated.add(message.toolName)
      }
      continue
    }
    if (message.role === 'assistant' && Array.isArray(message.content)) {
      for (let j = message.content.length - 1; j >= 0; j--) {
        const part = message.content[j] as { type?: string; name?: unknown } | null
        if (part?.type === 'toolCall' && typeof part.name === 'string') {
          if (deferred.has(part.name) && allowed.has(part.name)) {
            reactivated.add(part.name)
            if (reactivated.size >= MAX_PREACTIVATED_DEFERRED_TOOLS) break
          }
        }
      }
    }
  }
  return allowedToolNames.filter((name) => !deferred.has(name) || reactivated.has(name))
}

export async function createPiSdkSession(input: {
  summary?: string
  compaction: { enabled: boolean; reserveTokens: number; keepRecentTokens: number }
  enableNativeSkills?: boolean
  enabledSkillNames?: string[]
  sandboxWorkspace?: {
    cwd: string
    allowedToolNames?: string[]
  }
  cwd: string
  systemPrompt: string
  agent: Agent
  tools: ToolDefinition[]
  modelRuntime: ModelRuntime
  messages: AgentMessage[]
}) {
  const configuredAgentDir = getPiAgentPath('agent')
  await mkdir(configuredAgentDir, { recursive: true, mode: 0o700 })
  const agentDir = await realpath(configuredAgentDir)
  const settingsManager = SettingsManager.inMemory(
    {
      compaction: input.compaction,
      retry: { enabled: true, maxRetries: 2 },
    },
    { projectTrusted: false }
  )

  const enableNativeSkills = input.enableNativeSkills === true
  const managedSkillsDir = getPiAgentPath('skills', '.agents', 'skills')
  const allowedSkills = input.enabledSkillNames ? new Set(input.enabledSkillNames) : undefined
  const deferred = new Set(
    input.tools.filter((tool) => tool.exposure === 'deferred').map((tool) => tool.name)
  )
  const resourceLoader = new DefaultResourceLoader({
    cwd: input.cwd,
    agentDir,
    settingsManager,
    systemPrompt: input.systemPrompt,
    noExtensions: true,
    extensionFactories: deferred.size ? [createToolSearchExtension()] : [],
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
  const sessionManager = SessionManager.inMemory(input.cwd)
  for (const message of input.messages) {
    sessionManager.appendMessage(message as Message)
    // Pi records the active system message on the compaction entry.
    if (message.role === 'system' && input.summary) {
      sessionManager.appendCompaction(input.summary, null, 0)
    }
  }
  input.agent.state.messages = sessionManager.buildSessionContext().messages
  const toolNames = input.tools.map((tool) => tool.name)
  const sandboxWorkspace = input.sandboxWorkspace
  const readSkill = async (path: string) => {
    const [code, ...segments] = relative(managedSkillsDir, path).split(sep)
    if (!code || !allowedSkills?.has(code) || !segments.length) throw new Error('技能资源无效')
    return Buffer.from(await loadAiAgentSkill(code, segments.join('/')))
  }
  const customTools: ToolDefinition[] = [
    ...input.tools,
    ...(sandboxWorkspace
      ? [
          createReadToolDefinition(sandboxWorkspace.cwd, {
            operations: {
              access: async (path) => {
                await readSkill(path)
              },
              readFile: readSkill,
            },
          }) as unknown as ToolDefinition,
          createBashToolDefinition(sandboxWorkspace.cwd, {
            operations: createSandboxedBashOperations({
              enabledSkills: input.enabledSkillNames ?? [],
            }),
            exposeSessionEnvironment: false,
          }) as unknown as ToolDefinition,
        ]
      : []),
  ]
  const allowedToolNames = [
    ...new Set([
      ...toolNames,
      ...(deferred.size ? ['tool_search'] : []),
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
    initialActiveToolNames: resolveInitialActiveToolNames(
      allowedToolNames,
      deferred,
      input.messages
    ),
  })
  try {
    await session.bindExtensions({ mode: 'rpc' })
  } catch (error) {
    session.dispose()
    throw error
  }
  return session
}
