import { randomUUID } from 'node:crypto'

import type { AgentEvent, AgentModelConfig, AgentModelUsage, AgentSession } from '#ai/agent'
import { createPiAgentSession } from '#ai/agent/pi'
import { getPiAgentPath } from '#ai/agent/pi/paths'
import { AiPrivacySession } from '#ai/agent/pi/privacy_boundary'
import { createPiModels } from '#ai/agent/pi/provider'
import { restoreAgentSessionState } from '#ai/agent/session_state'
import { type AiAgentThinkingLevel, getAiAgentSummarizationOptions } from '#ai/core/ai_agent_config'
import type { AiAgentToolRequestContext } from '#ai/core/ai_agent_tool_context'
import type { AiAgentMessage } from '#ai/core/ai_agent_types'
import type { AiAgentPageContext } from '#ai/policy/ai_agent_prompt_policy'
import type { AiAgentAvailableSkill } from '#ai/policy/ai_agent_prompt_policy'
import {
  aiAgentImageOnlyPrompt,
  createAiAgentSystemPrompt,
} from '#ai/policy/ai_agent_prompt_policy'
import { listEnabledOpenApiToolDomains } from '#ai/registry/ai_agent_openapi_tool_registry'
import { createConfiguredAiAgentTools } from '#ai/registry/ai_agent_tool_registry'
import { isAiTelemetryEnabled } from '#ai/runtime/ai_agent_telemetry_exporter'
import { isSameOrigin } from '#security/outbound_url_guard'
import { listEnabledAiAgentMcpServers } from '#services/ai_agent_mcp_configuration_service'
import { listEnabledAiAgentSkills } from '#services/ai_agent_skill_service'
import {
  type AiModelCandidate,
  type AiModelTaskTier,
  resolveTaskModelCandidates,
  withModelFallback,
} from '#services/ai_model_routing_service'
import {
  formatUserMemoriesForPrompt,
  readEnabledUserMemoriesForPrompt,
} from '#services/ai_user_memory_service'
import { readRuntimeLlmConfiguration } from '#services/llm_configuration_service'
import { resolveModelsDevPricing } from '#services/models_dev_pricing_service'
import { isSuperAdminUserId } from '#services/super_admin_access'
import env from '#start/env'

const MAX_SEEDED_CATALOG_DOCUMENT_IDS = 50

/**
 * Seed the per-turn catalog allow-set with document IDs returned by prior
 * `search_knowledge_catalog` calls in the current conversation so follow-up
 * turns do not fail before re-checking the catalog. Every read still enforces
 * full user RBAC and `publicOnly` filtering in `searchKnowledge()`.
 */
export function extractCatalogDocumentIdsFromSessionState(agentContext: unknown): Set<number> {
  const ids = new Set<number>()
  const state = restoreAgentSessionState(agentContext)
  for (
    let i = state.messages.length - 1;
    i >= 0 && ids.size < MAX_SEEDED_CATALOG_DOCUMENT_IDS;
    i--
  ) {
    const message = state.messages[i]
    if (
      !message ||
      message.role !== 'toolResult' ||
      message.toolName !== 'search_knowledge_catalog'
    )
      continue
    if ('isError' in message && message.isError) continue

    const sources: unknown[] = []
    const details = 'details' in message ? message.details : undefined
    if (
      details &&
      typeof details === 'object' &&
      'sources' in details &&
      Array.isArray((details as { sources?: unknown }).sources)
    ) {
      sources.push(...(details as { sources: unknown[] }).sources)
    } else if (Array.isArray(message.content)) {
      for (const part of message.content) {
        if (
          part &&
          typeof part === 'object' &&
          part.type === 'text' &&
          typeof part.text === 'string'
        ) {
          try {
            const parsed = JSON.parse(part.text) as { sources?: unknown }
            if (Array.isArray(parsed?.sources)) sources.push(...parsed.sources)
          } catch {
            // Ignore non-JSON tool result text.
          }
        }
      }
    }

    for (const source of sources) {
      const docId =
        source && typeof source === 'object' && 'documentId' in source
          ? Number((source as { documentId?: unknown }).documentId)
          : Number.NaN
      if (Number.isSafeInteger(docId) && docId > 0) {
        ids.add(docId)
        if (ids.size >= MAX_SEEDED_CATALOG_DOCUMENT_IDS) break
      }
    }
  }
  return ids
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

export function matchesPrimaryModelConfig(
  candidate: AiModelCandidate,
  primary: Pick<AgentModelConfig, 'modelId' | 'baseUrl' | 'apiKey'>
): boolean {
  const candidateBaseUrl = candidate.baseURL?.trim() || primary.baseUrl
  const candidateApiKey = candidate.apiKey?.trim() || undefined
  return (
    candidate.model === primary.modelId &&
    candidateBaseUrl === primary.baseUrl &&
    candidateApiKey === primary.apiKey
  )
}

export async function getAiAgentModelConfig(overrides?: {
  modelId?: string
  baseUrl?: string | null
  apiKey?: string | null
  contextWindow?: number
  maxTokens?: number
  reasoningLevel?: AiAgentThinkingLevel
}): Promise<AgentModelConfig> {
  const config = await readRuntimeLlmConfiguration()
  const modelId = overrides?.modelId?.trim() || config.chat.model
  const primaryBaseUrl = config.chat.baseURL || 'https://api.openai.com/v1'
  const overrideBaseUrl = overrides?.baseUrl?.trim()
  const baseUrl = overrideBaseUrl || primaryBaseUrl
  const canReusePrimaryApiKey = !overrideBaseUrl || isSameOrigin(baseUrl, primaryBaseUrl)
  const apiKey =
    overrides?.apiKey?.trim() ||
    (canReusePrimaryApiKey ? config.chat.apiKey || undefined : undefined)
  const contextWindow = overrides?.contextWindow ?? config.chat.contextWindow
  const maxTokens = overrides?.maxTokens ?? config.chat.maxTokens
  const reasoningLevel = overrides?.reasoningLevel ?? config.chat.reasoningLevel
  const pricing = await resolveModelsDevPricing(modelId, baseUrl)
  return {
    providerId: config.chat.providerId,
    api: config.chat.api,
    modelId,
    baseUrl,
    apiKey,
    contextWindow,
    maxTokens,
    reasoning: reasoningLevel !== 'off',
    reasoningLevel,
    cost: pricing?.cost ?? { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
  }
}

export async function completeConfiguredAiChat(input: {
  sessionScope: string
  systemPrompt?: string
  prompt: string
  modelId?: string
  tier?: AiModelTaskTier
  maxTokens?: number
  temperature?: number
  responseFormat?: 'text' | 'json'
  signal?: AbortSignal
}): Promise<{
  content: string
  usage: { promptTokens: number; completionTokens: number; totalTokens: number }
}> {
  const runtimeConfig = await readRuntimeLlmConfiguration()
  const primaryConfig = await getAiAgentModelConfig({ modelId: input.modelId })
  const candidates =
    input.tier === 'lightweight' && !input.modelId
      ? resolveTaskModelCandidates(
          'lightweight',
          {
            model: primaryConfig.modelId,
            baseURL: primaryConfig.baseUrl,
            apiKey: primaryConfig.apiKey,
          },
          {
            lightweightModel: runtimeConfig.lightweight.model,
            lightweightBaseUrl: runtimeConfig.lightweight.baseURL,
            lightweightApiKey: runtimeConfig.lightweight.apiKey ?? null,
          }
        )
      : [
          {
            model: primaryConfig.modelId,
            baseURL: primaryConfig.baseUrl,
            apiKey: primaryConfig.apiKey,
          },
        ]

  const { result: response } = await withModelFallback(candidates, async (candidate) => {
    const modelConfig = matchesPrimaryModelConfig(candidate, primaryConfig)
      ? primaryConfig
      : await getAiAgentModelConfig({
          modelId: candidate.model,
          baseUrl: candidate.baseURL,
          apiKey: candidate.apiKey,
          reasoningLevel: 'off',
          contextWindow: Math.min(primaryConfig.contextWindow, 32_768),
          maxTokens: input.maxTokens ?? Math.min(primaryConfig.maxTokens || 2048, 4096),
        })
    const models = await createPiModels(
      modelConfig,
      new AiPrivacySession(`${input.sessionScope}:${randomUUID()}`, env.get('APP_KEY').release())
    )
    const model = models.getModel(modelConfig.providerId, modelConfig.modelId)
    if (!model) {
      throw new Error(`Configured chat model is unavailable: ${modelConfig.modelId}`)
    }

    const result = await models.completeSimple(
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
    if (result.stopReason === 'aborted') {
      throw new DOMException('AI request was cancelled', 'AbortError')
    }
    if (result.stopReason === 'error') {
      throw new Error(result.errorMessage ?? 'LLM 调用失败')
    }
    return result
  })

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
  const allowSuperAdminTools =
    (input.capabilityMode === undefined || input.capabilityMode === 'full') &&
    input.enabledToolNames?.length !== 0 &&
    (await isSuperAdminUserId(input.userId))
  const loadUserMemories =
    input.capabilityMode !== 'knowledge-only' &&
    input.capabilityMode !== 'automation-readonly' &&
    input.userId > 0
  const [availableSkills, availableMcpServers, availableOpenApiDomains, userMemories, model] =
    await Promise.all([
      allowSuperAdminTools ? listEnabledAiAgentSkills() : Promise.resolve([]),
      allowSuperAdminTools
        ? listEnabledAiAgentMcpServers().then((servers) =>
            servers.map((server) => ({
              name: server.name,
              description: server.description ?? '',
            }))
          )
        : Promise.resolve([]),
      listEnabledOpenApiToolDomains(input).catch(() => []),
      loadUserMemories
        ? readEnabledUserMemoriesForPrompt(input.userId).catch(() => [])
        : Promise.resolve([]),
      getAiAgentModelConfig(),
    ])
  const userMemoriesContext = formatUserMemoriesForPrompt(userMemories)
  const selectedSkills =
    allowSuperAdminTools && lastMessage?.role === 'user'
      ? getAiAgentMentionedSkills(lastMessage.content, availableSkills)
      : []

  return createPiAgentSession({
    model,
    systemPrompt: createAiAgentSystemPrompt(
      input.context,
      '',
      input.capabilityMode,
      availableSkills,
      input.finalResponseOnly,
      selectedSkills,
      availableMcpServers,
      userMemoriesContext,
      availableOpenApiDomains
    ),
    tools: async (emit: (event: AgentEvent) => void) => {
      const knowledgeCatalogDocumentIds = new Set<number>([
        ...extractCatalogDocumentIdsFromSessionState(input.agentContext),
        ...(input.knowledgeCatalogDocumentIds ?? []),
      ])
      return createConfiguredAiAgentTools({
        ...input,
        knowledgeCatalogDocumentIds,
        agentRunId: input.agentRunId,
        onTaskPlanUpdate: (steps) => emit({ type: 'task_plan_updated', steps }),
      })
    },
    messages: history,
    sessionState: input.agentContext,
    enableNativeSkills: allowSuperAdminTools,
    enabledSkillNames: allowSuperAdminTools ? availableSkills.map((skill) => skill.code) : [],
    expandPromptTemplates: allowSuperAdminTools,
    sandboxWorkspace:
      allowSuperAdminTools && availableSkills.length > 0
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
    telemetry: { enabled: isAiTelemetryEnabled(), agentRunId: input.agentRunId },
  })
}
