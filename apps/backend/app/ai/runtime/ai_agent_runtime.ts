import { randomUUID } from 'node:crypto'

import type { AgentEvent, AgentModelConfig, AgentModelUsage, AgentSession } from '#ai/agent'
import { createPiAgentSession } from '#ai/agent/pi'
import { getPiAgentPath } from '#ai/agent/pi/paths'
import { createAiPrivacySession } from '#ai/agent/pi/privacy_boundary'
import { createPiModels } from '#ai/agent/pi/provider'
import { getAiAgentSummarizationOptions } from '#ai/core/ai_agent_config'
import type { AiAgentToolRequestContext } from '#ai/core/ai_agent_tool_context'
import { isAiAgentTerminalToolResult } from '#ai/core/ai_agent_tool_errors'
import type { AiAgentMessage } from '#ai/core/ai_agent_types'
import type { AiAgentPageContext } from '#ai/policy/ai_agent_prompt_policy'
import type { AiAgentAvailableSkill } from '#ai/policy/ai_agent_prompt_policy'
import {
  aiAgentImageOnlyPrompt,
  createAiAgentSystemPrompt,
} from '#ai/policy/ai_agent_prompt_policy'
import { createConfiguredAiAgentTools } from '#ai/registry/ai_agent_tool_registry'
import { isAiTelemetryEnabled } from '#ai/runtime/ai_agent_telemetry_exporter'
import AiWorkflow from '#models/ai_workflow'
import { listEnabledAiAgentMcpServers } from '#services/ai_agent_mcp_configuration_service'
import { listEnabledAiAgentSkills } from '#services/ai_agent_skill_service'
import { readRuntimeLlmConfiguration } from '#services/llm_configuration_service'
import { resolveModelsDevPricing } from '#services/models_dev_pricing_service'

export function shouldStopAgentAfterTurn(input: {
  stopReason: string
  toolResults: Array<{ toolName: string; details?: unknown }>
  hasQueuedMessages: boolean
}) {
  if (input.stopReason === 'error' || input.stopReason === 'aborted') return true
  if (input.hasQueuedMessages) return false
  return (
    input.toolResults.length > 0 &&
    input.toolResults.every((result) =>
      isAiAgentTerminalToolResult(result.toolName, result.details)
    )
  )
}

export function getAiAgentMentionedSkills(
  content: string,
  availableSkills: AiAgentAvailableSkill[]
) {
  const mentionedCodes = new Set(
    [...content.matchAll(/(?:^|\s)@([^\s@]+)/g)].map(([, code]) => code)
  )
  return availableSkills.filter((skill) => mentionedCodes.has(skill.code))
}

export async function getAiAgentModelConfig(overrides?: {
  modelId?: string
}): Promise<AgentModelConfig> {
  const config = await readRuntimeLlmConfiguration()
  const modelId = overrides?.modelId?.trim() || config.chat.model
  const baseUrl = config.chat.baseURL ?? 'https://api.openai.com/v1'
  const pricing = await resolveModelsDevPricing(modelId, baseUrl)
  return {
    providerId: config.chat.providerId,
    api: config.chat.api,
    modelId,
    baseUrl,
    apiKey: config.chat.apiKey ?? undefined,
    contextWindow: config.chat.contextWindow,
    maxTokens: config.chat.maxTokens,
    reasoning: config.chat.reasoningLevel !== 'off',
    reasoningLevel: config.chat.reasoningLevel,
    cost: pricing?.cost ?? { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
  }
}

export async function completeConfiguredAiChat(input: {
  sessionScope: string
  systemPrompt?: string
  prompt: string
  modelId?: string
  maxTokens?: number
  temperature?: number
  responseFormat?: 'text' | 'json'
  signal?: AbortSignal
}): Promise<{
  content: string
  usage: { promptTokens: number; completionTokens: number; totalTokens: number }
}> {
  const modelConfig = await getAiAgentModelConfig({ modelId: input.modelId })
  const models = await createPiModels(
    modelConfig,
    createAiPrivacySession(`${input.sessionScope}:${randomUUID()}`)
  )
  const model = models.getModel(modelConfig.providerId, modelConfig.modelId)
  if (!model) {
    throw new Error(`Configured chat model is unavailable: ${modelConfig.modelId}`)
  }

  const response = await models.completeSimple(
    model,
    {
      ...(input.systemPrompt?.trim() ? { systemPrompt: input.systemPrompt.trim() } : {}),
      messages: [{ role: 'user', content: input.prompt, timestamp: Date.now() }],
    },
    {
      maxTokens: input.maxTokens ?? (modelConfig.maxTokens || 2048),
      ...(typeof input.temperature === 'number' &&
      !Number.isNaN(input.temperature) &&
      input.temperature >= 0 &&
      input.temperature <= 2
        ? { temperature: input.temperature }
        : {}),
      ...(input.responseFormat === 'json'
        ? { samplingParams: { response_format: { type: 'json_object' } } }
        : {}),
      ...(input.signal ? { signal: input.signal } : {}),
    }
  )

  if (response.stopReason === 'aborted') {
    throw new DOMException('AI request was cancelled', 'AbortError')
  }
  if (response.stopReason === 'error') {
    throw new Error(response.errorMessage ?? 'LLM 调用失败')
  }

  const content = response.content
    .filter((part): part is { type: 'text'; text: string } => part.type === 'text')
    .map((part) => part.text)
    .join('')
    .trim()
  const promptTokens = Number(response.usage.input ?? 0) || 0
  const completionTokens = Number(response.usage.output ?? 0) || 0
  const totalTokens = Number(response.usage.totalTokens ?? promptTokens + completionTokens) || 0
  return {
    content,
    usage: { promptTokens, completionTokens, totalTokens },
  }
}

export async function createAiAgentRuntime(
  input: AiAgentToolRequestContext & {
    messages: AiAgentMessage[]
    agentContext?: unknown
    context?: AiAgentPageContext
    liveSessionContext?: string
    contextSummary?: string | null
    getLiveSessionContext?: () => Promise<string | undefined>
    agentRunId: string
    finalResponseOnly?: boolean
    onCompactionUsage?: (usage: AgentModelUsage) => void | Promise<void>
  }
): Promise<AgentSession> {
  const lastMessage = input.messages.at(-1)
  const history = lastMessage?.role === 'user' ? input.messages.slice(0, -1) : input.messages
  const summaryOptions = getAiAgentSummarizationOptions()
  const [availableSkills, availableWorkflows, availableMcpServers, model] = await Promise.all([
    input.capabilityMode === 'knowledge-only' ||
    input.capabilityMode === 'automation-readonly' ||
    input.enabledToolNames?.length === 0
      ? Promise.resolve([])
      : listEnabledAiAgentSkills(),
    input.capabilityMode === 'knowledge-only' ||
    input.capabilityMode === 'automation-readonly' ||
    input.enabledToolNames?.length === 0
      ? Promise.resolve([])
      : AiWorkflow.query()
          .where('status', 'enabled')
          .whereNull('deleted_at')
          .orderBy('updated_at', 'desc')
          .limit(20)
          .select('code', 'name', 'description', 'graph', 'published_graph')
          .then((rows) =>
            rows.map((wf) => {
              const rawSchema = (wf.publishedGraph ?? wf.graph)?.nodes?.find(
                (node) => node.type === 'start'
              )?.data?.inputSchema
              return {
                code: wf.code,
                name: wf.name,
                description: wf.description ?? '',
                inputSchema: Array.isArray(rawSchema) ? rawSchema : [],
              }
            })
          ),
    (input.capabilityMode === undefined || input.capabilityMode === 'full') &&
    input.enabledToolNames?.length !== 0
      ? listEnabledAiAgentMcpServers().then((servers) =>
          servers.map((server) => ({
            name: server.name,
            description: server.description ?? '',
          }))
        )
      : Promise.resolve([]),
    getAiAgentModelConfig(),
  ])
  const selectedSkills =
    input.capabilityMode === 'knowledge-only' ||
    input.capabilityMode === 'automation-readonly' ||
    lastMessage?.role !== 'user'
      ? []
      : getAiAgentMentionedSkills(lastMessage.content, availableSkills)
  const selectedWorkflows =
    input.capabilityMode === 'knowledge-only' ||
    input.capabilityMode === 'automation-readonly' ||
    lastMessage?.role !== 'user'
      ? []
      : getAiAgentMentionedSkills(lastMessage.content, availableWorkflows)

  return createPiAgentSession({
    model,
    systemPrompt: createAiAgentSystemPrompt(
      input.context,
      '',
      input.capabilityMode,
      availableSkills,
      input.finalResponseOnly,
      selectedSkills,
      selectedWorkflows,
      availableWorkflows,
      availableMcpServers
    ),
    tools: async (emit: (event: AgentEvent) => void) =>
      createConfiguredAiAgentTools({
        ...input,
        agentRunId: input.agentRunId,
        onTaskPlanUpdate: (steps) => emit({ type: 'task_plan_updated', steps }),
      }),
    messages: history,
    sessionState: input.agentContext,
    enableNativeSkills: input.capabilityMode === undefined || input.capabilityMode === 'full',
    enabledSkillNames: availableSkills.map((skill) => skill.code),
    expandPromptTemplates: input.capabilityMode === undefined || input.capabilityMode === 'full',
    sandboxWorkspace:
      (input.capabilityMode === undefined || input.capabilityMode === 'full') &&
      availableSkills.length > 0
        ? {
            cwd: getPiAgentPath('skills', '.agents', 'skills'),
            allowedToolNames: ['read', 'bash'],
          }
        : undefined,
    ...(lastMessage?.role === 'user'
      ? {
          initialPrompt: lastMessage.content || (lastMessage.image ? aiAgentImageOnlyPrompt : ''),
          initialPromptMessageId: lastMessage.id,
          ...(lastMessage.image ? { initialImage: lastMessage.image } : {}),
        }
      : {}),
    sessionId: `ai-chat:${input.conversationId}`,
    signal: input.signal,
    runtimeContext: {
      initialValue: input.liveSessionContext,
      refresh: input.getLiveSessionContext,
    },
    summary: {
      text: input.contextSummary,
      ...summaryOptions,
      onUsage: input.onCompactionUsage,
    },
    telemetry: { enabled: isAiTelemetryEnabled() },
    shouldStopAfterTurn: ({ stopReason, toolResults, hasQueuedMessages }) =>
      shouldStopAgentAfterTurn({ stopReason, toolResults, hasQueuedMessages }),
    afterToolCall: ({ toolName, result }) => {
      return {
        terminate: isAiAgentTerminalToolResult(toolName, result.details),
      }
    },
  })
}
