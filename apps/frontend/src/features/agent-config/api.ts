import {
  ApiError,
  apiRequest,
  apiRequestCredentials,
  apiRequestHeaders,
  apiUrl,
  notifyUnauthorized,
} from '@api-starter-kit/api-client/api'
import type { ApiEnvelope } from '@api-starter-kit/api-client/api-types'
import { readItem } from '@api-starter-kit/api-client/api-types'
import { tuyau, tuyauAuthHeaders, unwrapTuyau } from '@api-starter-kit/api-client/tuyau'

export interface LlmConfiguration {
  chat: {
    baseUrl: string | null
    model: string
    contextWindow: number
    maxTokens: number
    reasoningLevel: 'off' | 'minimal' | 'low' | 'medium' | 'high' | 'xhigh' | 'max'
    apiKeyConfigured: boolean
  }
  asr: { baseUrl: string | null; model: string; apiKeyConfigured: boolean }
  tts: {
    baseUrl: string | null
    model: string
    referenceAudioConfigured: boolean
    referenceTextConfigured: boolean
    referenceText: string | null
    apiKeyConfigured: boolean
  }
  embedding: {
    baseUrl: string | null
    model: string
    dimensions: number
    apiKeyConfigured: boolean
    reindexRequired?: boolean
    staleDocumentCount?: number
  }
  updatedAt: string | null
}

export type UpdateLlmConfigurationInput =
  | {
      service: 'chat'
      chatApiKey?: string
      chatBaseUrl: string | null
      chatModel: string
      chatContextWindow: number
      chatMaxTokens: number
      chatReasoningLevel: LlmConfiguration['chat']['reasoningLevel']
    }
  | {
      service: 'asr'
      asrApiKey?: string
      asrBaseUrl: string | null
      asrModel: string
    }
  | {
      service: 'embedding'
      embeddingApiKey?: string
      embeddingBaseUrl: string | null
      embeddingModel: string
      embeddingDimensions: number
    }

export interface UpdateTtsConfigurationInput {
  apiKey?: string
  baseUrl: string
  model: string
  referenceText?: string
  referenceAudio?: File
}

export type LlmServiceName = 'chat' | 'asr' | 'tts' | 'embedding'

export interface LlmConnectionTestResult {
  ok: boolean
  failedServices: LlmServiceName[]
  embedding?: {
    nativeDimensions: number
    supportedDimensions: number[]
  }
}

export async function getLlmConfiguration(token: string | null) {
  const response = await unwrapTuyau(
    tuyau.api.agentConfig.llm.show({ headers: tuyauAuthHeaders(token) })
  )
  return readItem(response as unknown as ApiEnvelope<LlmConfiguration>)
}

export async function getTtsReferenceAudio(token: string | null, signal?: AbortSignal) {
  const path = tuyau.urlFor('agent-config.llm.tts-reference-audio')
  const headers = apiRequestHeaders(path)
  headers.set('Accept', 'audio/*, application/json')
  if (token) headers.set('Authorization', `Bearer ${token}`)
  const response = await fetch(apiUrl(path), {
    credentials: apiRequestCredentials(path),
    headers,
    signal,
  })
  if (!response.ok) {
    if (response.status === 401) {
      notifyUnauthorized(path, token)
    }
    const payload = (await response.json().catch(() => null)) as { message?: string } | null
    throw new ApiError(payload?.message ?? 'Unable to load reference audio', response.status)
  }
  return response.blob()
}

export async function updateLlmConfiguration(
  token: string | null,
  payload: UpdateLlmConfigurationInput
) {
  return readItem(
    await apiRequest<ApiEnvelope<LlmConfiguration>>(tuyau.urlFor('agent-config.llm.update'), {
      method: 'PUT',
      token,
      body: JSON.stringify(payload),
    })
  )
}

export async function updateTtsConfiguration(
  token: string | null,
  payload: UpdateTtsConfigurationInput
) {
  const body = new FormData()
  if (payload.apiKey) body.append('ttsApiKey', payload.apiKey)
  if (payload.baseUrl) body.append('ttsBaseUrl', payload.baseUrl)
  body.append('ttsModel', payload.model)
  if (payload.referenceText) body.append('referenceText', payload.referenceText)
  if (payload.referenceAudio) body.append('referenceAudio', payload.referenceAudio)

  return readItem(
    await apiRequest<ApiEnvelope<LlmConfiguration>>(tuyau.urlFor('agent-config.llm.update-tts'), {
      method: 'PUT',
      token,
      body,
    })
  )
}

export async function testLlmConfiguration(token: string | null, service: LlmServiceName) {
  const response = await unwrapTuyau(
    tuyau.api.agentConfig.llm.test({
      body: { service },
      headers: tuyauAuthHeaders(token),
    })
  )
  return readItem(response as unknown as ApiEnvelope<LlmConnectionTestResult>)
}

export interface AgentToolSetting {
  code: string
  enabled: boolean
  mode: 'direct' | 'confirm'
  modeConfigurable: boolean
  requiresConfirmation: boolean
}

export type AgentOpenApiMethod = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'
export type AgentOpenApiMethodMode = 'direct' | 'confirm' | 'disabled'

export interface AgentOpenApiToolConfiguration {
  enabled: boolean
  methodModes: Record<AgentOpenApiMethod, AgentOpenApiMethodMode>
}

export interface AgentToolConfiguration {
  tools: AgentToolSetting[]
  openapi: AgentOpenApiToolConfiguration
  mineru: { source: 'web' | null; maskedToken: string | null }
}

export interface AgentModulePage<T> {
  items: T[]
  meta: { currentPage: number; perPage: number; lastPage: number; total: number }
}

export interface AgentSkill {
  code: string
  name: string
  description: string
  enabled: boolean
  updatedAt: string
}

export interface AgentPiExtensionPackage {
  source: string
  name: string
  version: string
  installedVersion: string | null
  installed: boolean
  updatedAt: string | null
}

export interface AgentMcpTool {
  name: string
  title?: string
  description: string
  inputSchema: Record<string, unknown>
  outputSchema?: Record<string, unknown>
  annotations?: {
    title?: string
    readOnlyHint?: boolean
    destructiveHint?: boolean
    idempotentHint?: boolean
    openWorldHint?: boolean
    [key: string]: unknown
  }
  execution?: { taskSupport?: 'forbidden' | 'optional' | 'required'; [key: string]: unknown }
  meta?: Record<string, unknown>
  readOnlyHint: boolean
  executionMode: 'direct' | 'confirm'
}

export type AgentMcpToolExecutionMode = AgentMcpTool['executionMode']

export interface AgentMcpCapabilities {
  tools: boolean
  resources: boolean
  prompts: boolean
}

export interface AgentMcpServer {
  id: string
  name: string
  description: string | null
  timeout: number | null
  type: 'stdio' | 'http'
  command: string | null
  args: string[]
  cwd: string | null
  url: string | null
  enabled: boolean
  environmentConfigured: boolean
  headersConfigured: boolean
  updatedAt: string
}

export type AgentMcpProcessConfiguration = Record<string, unknown> & {
  id?: string
  environmentKeys?: string[]
  headerNames?: string[]
  removeEnvironmentKeys?: string[]
  removeHeaderNames?: string[]
} & (
    | { type?: 'stdio'; command: string; args?: string[] }
    | { type?: 'http' | 'streamable-http'; url: string }
  )

export interface AgentMcpConfigurationDocument {
  mcpServers: Record<string, AgentMcpProcessConfiguration>
}

export async function getAgentTools(token: string | null) {
  const response = await unwrapTuyau(
    tuyau.api.agentConfigurations.show({ headers: tuyauAuthHeaders(token) })
  )
  return readItem(response as unknown as ApiEnvelope<AgentToolConfiguration>)
}

export async function updateAgentTools(
  token: string | null,
  tools: AgentToolSetting[],
  openapi: AgentOpenApiToolConfiguration
) {
  const response = await unwrapTuyau(
    tuyau.api.agentConfigurations.updateConfiguration({
      body: { tools, openapi } as Parameters<
        typeof tuyau.api.agentConfigurations.updateConfiguration
      >[0]['body'],
      headers: tuyauAuthHeaders(token),
    })
  )
  return readItem(response as unknown as ApiEnvelope<AgentToolConfiguration>)
}

export async function updateMineruToken(
  token: string | null,
  value: string | null | undefined,
  enable: boolean
) {
  const response = await unwrapTuyau(
    tuyau.api.agentConfigurations.updateMineruConfiguration({
      body: { token: value, enable },
      headers: tuyauAuthHeaders(token),
    })
  )
  return readItem(response as unknown as ApiEnvelope<AgentToolConfiguration>)
}

export async function listAgentSkills(token: string | null, page: number) {
  const response = await unwrapTuyau(
    tuyau.api.agentSkills.skills({
      query: { page, limit: 100 },
      headers: tuyauAuthHeaders(token),
    })
  )
  return readItem(response as unknown as ApiEnvelope<AgentModulePage<AgentSkill>>)
}

export async function listAgentPiExtensions(token: string | null, page: number) {
  const response = await unwrapTuyau(
    tuyau.api.agentExtensions.extensions({
      query: { page, limit: 100 },
      headers: tuyauAuthHeaders(token),
    })
  )
  return readItem(response as unknown as ApiEnvelope<AgentModulePage<AgentPiExtensionPackage>>)
}

export async function installAgentPiExtension(token: string | null, source: string) {
  const response = await unwrapTuyau(
    tuyau.api.agentExtensions.installExtension({
      body: { source },
      headers: tuyauAuthHeaders(token),
    })
  )
  return readItem(
    response as unknown as ApiEnvelope<{ source: string; name: string; version: string }>
  )
}

export async function removeAgentPiExtension(token: string | null, source: string) {
  const response = await unwrapTuyau(
    tuyau.api.agentExtensions.removeExtension({
      body: { source },
      headers: tuyauAuthHeaders(token),
    })
  )
  return readItem(
    response as unknown as ApiEnvelope<{
      source: string
      name: string
      version: string
      removed: true
    }>
  )
}

export async function listAgentMcpServers(token: string | null, page: number) {
  const response = await unwrapTuyau(
    tuyau.api.agentMcpConfigurations.mcpServers({
      query: { page, limit: 100 },
      headers: tuyauAuthHeaders(token),
    })
  )
  return readItem(response as unknown as ApiEnvelope<AgentModulePage<AgentMcpServer>>)
}

export async function getAgentMcpConfiguration(token: string | null) {
  const response = await unwrapTuyau(
    tuyau.api.agentMcpConfigurations.mcpConfiguration({ headers: tuyauAuthHeaders(token) })
  )
  return readItem(response as unknown as ApiEnvelope<AgentMcpConfigurationDocument>)
}

export async function saveAgentMcpConfiguration(
  token: string | null,
  configuration: AgentMcpConfigurationDocument
) {
  return readItem(
    await apiRequest<ApiEnvelope<{ items: AgentMcpServer[] }>>(
      tuyau.urlFor('agent_mcp_configurations.update_mcp_configuration'),
      { method: 'PUT', token, body: JSON.stringify(configuration) }
    )
  )
}

export async function updateAgentMcpServer(token: string | null, id: string, enabled: boolean) {
  const response = await unwrapTuyau(
    tuyau.api.agentMcpConfigurations.updateMcpServer({
      params: { id },
      body: { enabled },
      headers: tuyauAuthHeaders(token),
    })
  )
  return readItem(response as unknown as ApiEnvelope<AgentMcpServer>)
}

export async function discoverAgentMcpTools(token: string | null, id: string) {
  const response = await unwrapTuyau(
    tuyau.api.agentMcpTools.discoverMcpTools({
      params: { id },
      body: { id },
      headers: tuyauAuthHeaders(token),
    })
  )
  return readItem(
    response as unknown as ApiEnvelope<{
      tools: AgentMcpTool[]
      capabilities: AgentMcpCapabilities
      server: AgentMcpServer
    }>
  )
}

export async function updateAgentMcpToolExecutionMode(
  token: string | null,
  id: string,
  toolName: string,
  mode: AgentMcpToolExecutionMode
) {
  const response = await unwrapTuyau(
    tuyau.api.agentMcpTools.updateMcpToolExecutionMode({
      params: { id },
      body: { toolName, mode },
      headers: tuyauAuthHeaders(token),
    })
  )
  return readItem(
    response as unknown as ApiEnvelope<{ toolName: string; mode: AgentMcpToolExecutionMode }>
  )
}

export async function installAgentSkills(token: string | null, source: string | File) {
  const zip = new FormData()
  if (typeof source !== 'string') zip.append('file', source)
  const body = typeof source === 'string' ? JSON.stringify({ source }) : zip
  return readItem(
    await apiRequest<ApiEnvelope<{ installed: Array<Pick<AgentSkill, 'code' | 'name'>> }>>(
      typeof source === 'string'
        ? tuyau.urlFor('agent_skills.install_skills')
        : tuyau.urlFor('agent_skills.install_skill_zip'),
      { method: 'POST', token, body }
    )
  )
}

export async function updateAgentSkill(token: string | null, code: string, enabled: boolean) {
  const response = await unwrapTuyau(
    tuyau.api.agentSkills.updateSkill({
      params: { code },
      body: { enabled },
      headers: tuyauAuthHeaders(token),
    })
  )
  return readItem(response as unknown as ApiEnvelope<AgentSkill>)
}

export async function removeAgentSkill(token: string | null, code: string) {
  const response = await unwrapTuyau(
    tuyau.api.agentSkills.removeSkill({
      params: { code },
      body: { code },
      headers: tuyauAuthHeaders(token),
    })
  )
  return readItem(response as unknown as ApiEnvelope<{ code: string; removed: boolean }>)
}
