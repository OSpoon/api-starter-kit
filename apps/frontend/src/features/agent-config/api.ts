import { ApiError, apiRequest, apiRequestCredentials, apiRequestHeaders, apiUrl } from '@/lib/api'
import type { ApiEnvelope } from '@/lib/api-types'
import { readItem } from '@/lib/api-types'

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
      embeddingDimensions: 1024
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
}

export async function getLlmConfiguration(token: string | null) {
  return readItem(
    await apiRequest<ApiEnvelope<LlmConfiguration>>('/api/v1/system/agent-config/llm', { token })
  )
}

export async function getTtsReferenceAudio(token: string | null, signal?: AbortSignal) {
  const path = '/api/v1/system/agent-config/llm/tts/reference-audio'
  const headers = apiRequestHeaders(path)
  headers.set('Accept', 'audio/*, application/json')
  if (token) headers.set('Authorization', `Bearer ${token}`)
  const response = await fetch(apiUrl(path), {
    credentials: apiRequestCredentials(path),
    headers,
    signal,
  })
  if (!response.ok) {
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
    await apiRequest<ApiEnvelope<LlmConfiguration>>('/api/v1/system/agent-config/llm', {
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
    await apiRequest<ApiEnvelope<LlmConfiguration>>('/api/v1/system/agent-config/llm/tts', {
      method: 'PUT',
      token,
      body,
    })
  )
}

export async function testLlmConfiguration(token: string | null, service: LlmServiceName) {
  return readItem(
    await apiRequest<ApiEnvelope<LlmConnectionTestResult>>('/api/v1/system/agent-config/llm/test', {
      method: 'POST',
      token,
      body: JSON.stringify({ service }),
    })
  )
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

async function getModulePage<T>(token: string | null, path: string, page: number) {
  const query = new URLSearchParams({ page: String(page), limit: '100' })
  return readItem(
    await apiRequest<ApiEnvelope<AgentModulePage<T>>>(
      `/api/v1/system/agent-config/${path}?${query}`,
      {
        token,
      }
    )
  )
}

export async function getAgentTools(token: string | null) {
  return readItem(
    await apiRequest<ApiEnvelope<AgentToolConfiguration>>('/api/v1/system/agent-config', {
      token,
    })
  )
}

export async function updateAgentTools(
  token: string | null,
  tools: AgentToolSetting[],
  openapi: AgentOpenApiToolConfiguration
) {
  return readItem(
    await apiRequest<ApiEnvelope<AgentToolConfiguration>>('/api/v1/system/agent-config', {
      method: 'PUT',
      token,
      body: JSON.stringify({ tools, openapi }),
    })
  )
}

export async function updateMineruToken(
  token: string | null,
  value: string | null | undefined,
  enable: boolean
) {
  return readItem(
    await apiRequest<ApiEnvelope<AgentToolConfiguration>>('/api/v1/system/agent-config/mineru', {
      method: 'PUT',
      token,
      body: JSON.stringify({ token: value, enable }),
    })
  )
}

export function listAgentSkills(token: string | null, page: number) {
  return getModulePage<AgentSkill>(token, 'skills', page)
}

export function listAgentPiExtensions(token: string | null, page: number) {
  return getModulePage<AgentPiExtensionPackage>(token, 'extensions', page)
}

export async function installAgentPiExtension(token: string | null, source: string) {
  return readItem(
    await apiRequest<ApiEnvelope<{ source: string; name: string; version: string }>>(
      '/api/v1/system/agent-config/extensions',
      { method: 'POST', token, body: JSON.stringify({ source }) }
    )
  )
}

export async function removeAgentPiExtension(token: string | null, source: string) {
  return readItem(
    await apiRequest<ApiEnvelope<{ source: string; name: string; version: string; removed: true }>>(
      '/api/v1/system/agent-config/extensions',
      { method: 'DELETE', token, body: JSON.stringify({ source }) }
    )
  )
}

export function listAgentMcpServers(token: string | null, page: number) {
  return getModulePage<AgentMcpServer>(token, 'mcp-servers', page)
}

export async function getAgentMcpConfiguration(token: string | null) {
  return readItem(
    await apiRequest<ApiEnvelope<AgentMcpConfigurationDocument>>(
      '/api/v1/system/agent-config/mcp-servers/configuration',
      { token }
    )
  )
}

export async function saveAgentMcpConfiguration(
  token: string | null,
  configuration: AgentMcpConfigurationDocument
) {
  return readItem(
    await apiRequest<ApiEnvelope<{ items: AgentMcpServer[] }>>(
      '/api/v1/system/agent-config/mcp-servers/configuration',
      { method: 'PUT', token, body: JSON.stringify(configuration) }
    )
  )
}

export async function updateAgentMcpServer(token: string | null, id: string, enabled: boolean) {
  return readItem(
    await apiRequest<ApiEnvelope<AgentMcpServer>>(
      `/api/v1/system/agent-config/mcp-servers/${encodeURIComponent(id)}`,
      { method: 'PUT', token, body: JSON.stringify({ enabled }) }
    )
  )
}

export async function discoverAgentMcpTools(token: string | null, id: string) {
  return readItem(
    await apiRequest<
      ApiEnvelope<{
        tools: AgentMcpTool[]
        capabilities: AgentMcpCapabilities
        server: AgentMcpServer
      }>
    >(`/api/v1/system/agent-config/mcp-servers/${encodeURIComponent(id)}/discover`, {
      method: 'POST',
      token,
    })
  )
}

export async function updateAgentMcpToolExecutionMode(
  token: string | null,
  id: string,
  toolName: string,
  mode: AgentMcpToolExecutionMode
) {
  return readItem(
    await apiRequest<ApiEnvelope<{ toolName: string; mode: AgentMcpToolExecutionMode }>>(
      `/api/v1/system/agent-config/mcp-servers/${encodeURIComponent(id)}/tool-execution-mode`,
      { method: 'PUT', token, body: JSON.stringify({ toolName, mode }) }
    )
  )
}

export async function installAgentSkills(token: string | null, source: string | File) {
  const zip = new FormData()
  if (typeof source !== 'string') zip.append('file', source)
  const body = typeof source === 'string' ? JSON.stringify({ source }) : zip
  return readItem(
    await apiRequest<ApiEnvelope<{ installed: Array<Pick<AgentSkill, 'code' | 'name'>> }>>(
      typeof source === 'string'
        ? '/api/v1/system/agent-config/skills'
        : '/api/v1/system/agent-config/skills/zip',
      { method: 'POST', token, body }
    )
  )
}

export async function updateAgentSkill(token: string | null, code: string, enabled: boolean) {
  return readItem(
    await apiRequest<ApiEnvelope<AgentSkill>>(
      `/api/v1/system/agent-config/skills/${encodeURIComponent(code)}`,
      { method: 'PUT', token, body: JSON.stringify({ enabled }) }
    )
  )
}

export async function removeAgentSkill(token: string | null, code: string) {
  return readItem(
    await apiRequest<ApiEnvelope<{ code: string; removed: boolean }>>(
      `/api/v1/system/agent-config/skills/${encodeURIComponent(code)}`,
      { method: 'DELETE', token }
    )
  )
}
