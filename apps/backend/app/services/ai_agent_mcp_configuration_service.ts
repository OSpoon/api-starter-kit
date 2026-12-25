import { randomUUID } from 'node:crypto'
import { isAbsolute } from 'node:path'

import encryption from '@adonisjs/core/services/encryption'
import db from '@adonisjs/lucid/services/db'
import { validateMcpServerConfig } from '@earendil-works/pi-mcp'

import { closeAllAiAgentMcpClients, invalidateAiAgentMcpClient } from '#ai/agent/mcp/mcp_client'
import { builtInAiAgentToolNames } from '#ai/core/ai_agent_tool_catalog'
import AiAgentConfiguration, {
  type AiAgentMcpServerConfiguration,
} from '#models/ai_agent_configuration'
import { paginateItems } from '#support/pagination'

export type AiAgentMcpServer = AiAgentMcpServerConfiguration & { name: string }
export type AiAgentMcpToolExecutionMode = 'direct' | 'confirm'

export type AiAgentMcpReconnectConfiguration = {
  initialDelayMs?: number
  maxDelayMs?: number
  maxRetries?: number
}

export type AiAgentMcpProcessConfiguration =
  | {
      id?: string
      type?: 'stdio'
      description?: string
      enabled?: boolean
      timeout?: number
      command: string
      args: string[]
      cwd?: string | null
      environment?: Record<string, string>
      removeEnvironmentKeys?: string[]
      removeHeaderNames?: string[]
      inheritEnv?: boolean
      stderr?: 'pipe' | 'inherit'
      maxMessageBytes?: number
      maxStderrBytes?: number
      closeTimeoutMs?: number
    }
  | {
      id?: string
      type?: 'http' | 'streamable-http'
      description?: string
      enabled?: boolean
      timeout?: number
      url: string
      headers?: Record<string, string>
      removeEnvironmentKeys?: string[]
      removeHeaderNames?: string[]
      openGetStream?: boolean
      maxMessageBytes?: number
      reconnect?: AiAgentMcpReconnectConfiguration
    }

export class AiAgentMcpServerNotFoundError extends Error {
  code = 'E_ROW_NOT_FOUND'
  status = 404

  constructor() {
    super('MCP 服务不存在')
    this.name = 'AiAgentMcpServerNotFoundError'
  }
}

function assertIntegerOption(value: number | undefined, name: string, min: number) {
  if (value !== undefined && (!Number.isSafeInteger(value) || value < min)) {
    throw new Error(`MCP ${name} 无效`)
  }
}

export function assertAiAgentMcpConfiguration(input: AiAgentMcpProcessConfiguration) {
  assertIntegerOption(input.maxMessageBytes, '消息大小限制', 1)
  if (input.timeout !== undefined && !Number.isFinite(input.timeout)) {
    throw new Error('MCP 请求超时无效')
  }
  if (input.type === 'http' || input.type === 'streamable-http' || 'url' in input) {
    const validated = validateMcpServerConfig('mcp-server', {
      type: input.type,
      url: input.url,
      headers: input.headers,
      enabled: input.enabled,
      description: input.description,
      timeout: input.timeout,
    })
    if (validated.kind !== 'http') {
      throw new Error(
        validated.kind === 'invalid' ? `MCP 配置无效: ${validated.error}` : 'MCP HTTP 配置无效'
      )
    }
    assertIntegerOption(input.reconnect?.initialDelayMs, '重连初始延迟', 0)
    assertIntegerOption(input.reconnect?.maxDelayMs, '重连最大延迟', 0)
    assertIntegerOption(input.reconnect?.maxRetries, '重连次数', 0)
    const url = new URL(validated.config.url)
    const headers = validated.config.headers ?? {}
    const seenHeaders = new Set<string>()
    if (
      !url.hostname ||
      url.username ||
      url.password ||
      url.hash ||
      validated.config.url.includes('#') ||
      (url.href.slice(url.protocol.length + 2).split(/[/?#]/, 1)[0] ?? '').includes('@') ||
      Object.entries(headers).some(([name, value]) => {
        const normalizedName = name.toLowerCase()
        if (
          !/^[!#$%&'*+.^_`|~0-9A-Za-z-]+$/.test(name) ||
          seenHeaders.has(normalizedName) ||
          /[\r\n\0]/.test(value)
        ) {
          return true
        }
        seenHeaders.add(normalizedName)
        return false
      })
    ) {
      throw new Error('MCP HTTP URL 或请求头无效')
    }
    return {
      type: 'http' as const,
      description: input.description,
      enabled: input.enabled,
      timeout: input.timeout,
      url: url.toString(),
      headers,
      openGetStream: input.openGetStream,
      maxMessageBytes: input.maxMessageBytes,
      reconnect: input.reconnect,
    }
  }

  const validated = validateMcpServerConfig('mcp-server', {
    type: input.type,
    command: input.command.trim(),
    args: input.args,
    cwd: input.cwd?.trim() || undefined,
    env: input.environment,
    enabled: input.enabled,
    description: input.description,
    timeout: input.timeout,
  })
  if (validated.kind !== 'stdio') {
    throw new Error(
      validated.kind === 'invalid' ? `MCP 配置无效: ${validated.error}` : 'MCP stdio 配置无效'
    )
  }
  assertIntegerOption(input.maxStderrBytes, '错误输出大小限制', 1)
  assertIntegerOption(input.closeTimeoutMs, '关闭超时', 0)
  const command = validated.config.command
  const cwd = validated.config.cwd
  const args = validated.config.args ?? []
  const environment = validated.config.env ?? {}
  if (
    (!isAbsolute(command) && !/^[A-Za-z0-9][A-Za-z0-9._+-]*$/.test(command)) ||
    command.includes('\0')
  ) {
    throw new Error('MCP 命令必须是服务器上的绝对路径或 PATH 中的命令名')
  }
  if (cwd && (!isAbsolute(cwd) || cwd.includes('\0'))) {
    throw new Error('MCP 工作目录必须是服务器上的绝对路径')
  }
  if (args.some((argument) => argument.includes('\0'))) {
    throw new Error('MCP 参数包含无效字符')
  }
  if (
    Object.entries(environment).some(
      ([key, value]) => !/^[A-Za-z_][A-Za-z0-9_]*$/.test(key) || value.includes('\0')
    )
  ) {
    throw new Error('MCP 环境变量无效')
  }
  return {
    type: 'stdio' as const,
    description: input.description,
    enabled: input.enabled,
    timeout: input.timeout,
    command,
    args,
    cwd,
    environment,
    inheritEnv: input.inheritEnv,
    stderr: input.stderr,
    maxMessageBytes: input.maxMessageBytes,
    maxStderrBytes: input.maxStderrBytes,
    closeTimeoutMs: input.closeTimeoutMs,
  }
}

export function encryptAiAgentMcpSecrets(secrets?: Record<string, string>) {
  return secrets && Object.keys(secrets).length ? encryption.encrypt(JSON.stringify(secrets)) : null
}

export function decryptAiAgentMcpSecrets(encryptedSecrets: string | null | undefined) {
  if (!encryptedSecrets) return undefined
  try {
    const decrypted = encryption.decrypt<string>(encryptedSecrets)
    if (!decrypted) throw new Error()
    const secrets = JSON.parse(decrypted) as unknown
    if (
      !secrets ||
      typeof secrets !== 'object' ||
      Array.isArray(secrets) ||
      Object.entries(secrets).some(([key, value]) => typeof value !== 'string' || !key)
    ) {
      throw new Error()
    }
    return secrets as Record<string, string>
  } catch {
    throw new Error('MCP 密钥配置无法解密，请重新配置')
  }
}

function updateAiAgentMcpSecrets(
  stored: string | null | undefined,
  updates: Record<string, string>,
  removeKeys: string[],
  supplied: boolean
) {
  if (!supplied && !removeKeys.length) return stored ?? null
  if (supplied && !Object.keys(updates).length && !removeKeys.length) return null
  const secrets = { ...decryptAiAgentMcpSecrets(stored) }
  for (const key of removeKeys) delete secrets[key]
  Object.assign(secrets, updates)
  return encryptAiAgentMcpSecrets(secrets)
}

export function serializeAiAgentMcpServer(server: AiAgentMcpServer) {
  const transport = server.transport ?? 'stdio'
  return {
    id: server.id,
    name: server.name,
    description: server.description ?? null,
    timeout: server.timeout ?? null,
    type: transport,
    command: transport === 'stdio' ? (server.command ?? '') : null,
    args: transport === 'stdio' ? (server.args ?? []) : [],
    cwd: transport === 'stdio' ? (server.cwd ?? null) : null,
    url: transport === 'http' ? (server.url ?? null) : null,
    enabled: server.enabled,
    environmentConfigured: Boolean(server.environment),
    headersConfigured: Boolean(server.headers),
    updatedAt: server.updatedAt,
  }
}

async function mutateMcpServers<T>(
  mutate: (servers: Record<string, AiAgentMcpServerConfiguration>) => T
) {
  return db.transaction(async (trx) => {
    const now = new Date()
    await trx
      .table('ai_agent_configurations')
      .insert({
        id: 1,
        enabled_tools: JSON.stringify(builtInAiAgentToolNames),
        tool_modes: JSON.stringify({}),
        mcp_servers: JSON.stringify({}),
        created_at: now,
        updated_at: now,
      })
      .onConflict('id')
      .ignore()
    const configuration = await AiAgentConfiguration.query({ client: trx })
      .where('id', 1)
      .forUpdate()
      .firstOrFail()
    const servers = structuredClone(configuration.mcpServers ?? {})
    const result = mutate(servers)
    configuration.mcpServers = servers
    await configuration.save()
    return result
  })
}

function serverFromConfiguration(
  servers: Record<string, AiAgentMcpServerConfiguration>,
  id: string
): AiAgentMcpServer {
  const entry = Object.entries(servers).find(([, server]) => server.id === id)
  if (!entry) throw new AiAgentMcpServerNotFoundError()
  return { name: entry[0], ...entry[1] }
}

async function readMcpServers() {
  const configuration = await AiAgentConfiguration.find(1)
  return configuration?.mcpServers ?? {}
}

export async function listAiAgentMcpServers(page: number, limit: number) {
  const servers = Object.entries(await readMcpServers())
    .map(([name, configuration]) => ({ name, ...configuration }))
    .sort(
      (left, right) =>
        right.updatedAt.localeCompare(left.updatedAt) || left.name.localeCompare(right.name)
    )
  const { items, meta } = paginateItems(servers, page, limit)
  return {
    items: items.map(serializeAiAgentMcpServer),
    meta,
  }
}

export async function listEnabledAiAgentMcpServers() {
  return Object.entries(await readMcpServers())
    .filter(([, server]) => server.enabled)
    .map(([name, server]) => ({ name, ...server }))
    .sort((left, right) => left.id.localeCompare(right.id))
}

export async function getAiAgentMcpConfiguration() {
  const servers = await readMcpServers()
  return {
    mcpServers: Object.fromEntries(
      Object.entries(servers).map(([name, server]) => {
        if ((server.transport ?? 'stdio') === 'http') {
          return [
            name,
            {
              id: server.id,
              type: 'http',
              url: server.url ?? '',
              description: server.description,
              timeout: server.timeout,
              enabled: server.enabled,
              environmentKeys: Object.keys(decryptAiAgentMcpSecrets(server.environment) ?? {}),
              headerNames: Object.keys(decryptAiAgentMcpSecrets(server.headers) ?? {}),
              openGetStream: server.openGetStream,
              maxMessageBytes: server.maxMessageBytes,
              reconnect: server.reconnect,
            },
          ]
        }
        return [
          name,
          {
            id: server.id,
            type: 'stdio',
            command: server.command ?? '',
            description: server.description,
            timeout: server.timeout,
            enabled: server.enabled,
            environmentKeys: Object.keys(decryptAiAgentMcpSecrets(server.environment) ?? {}),
            headerNames: Object.keys(decryptAiAgentMcpSecrets(server.headers) ?? {}),
            args: server.args ?? [],
            cwd: server.cwd ?? null,
            inheritEnv: server.inheritEnv ?? false,
            stderr: server.stderr ?? 'pipe',
            maxMessageBytes: server.maxMessageBytes,
            maxStderrBytes: server.maxStderrBytes,
            closeTimeoutMs: server.closeTimeoutMs,
          },
        ]
      })
    ),
  }
}

export async function replaceAiAgentMcpConfiguration(
  entries: Record<string, AiAgentMcpProcessConfiguration>
) {
  const result = await mutateMcpServers((servers) => {
    const now = new Date().toISOString()
    const next: Record<string, AiAgentMcpServerConfiguration> = {}
    for (const [name, input] of Object.entries(entries)) {
      if (!name.trim()) throw new Error('MCP 服务名称无效')
      const processConfiguration = assertAiAgentMcpConfiguration(input)
      const existing = input.id
        ? Object.values(servers).find((server) => server.id === input.id)
        : servers[name]
      if (input.id && !existing) throw new AiAgentMcpServerNotFoundError()
      const existingTransport = existing?.transport ?? 'stdio'
      if (processConfiguration.type === 'http') {
        const headersSupplied = 'headers' in input && input.headers !== undefined
        const launchChanged =
          !existing ||
          existingTransport !== 'http' ||
          headersSupplied ||
          Boolean(input.removeHeaderNames?.length) ||
          existing.url !== processConfiguration.url ||
          existing.timeout !== processConfiguration.timeout ||
          existing.openGetStream !== processConfiguration.openGetStream ||
          existing.maxMessageBytes !== processConfiguration.maxMessageBytes ||
          JSON.stringify(existing.reconnect ?? {}) !==
            JSON.stringify(processConfiguration.reconnect ?? {})
        next[name] = {
          id: launchChanged ? randomUUID() : (existing?.id ?? randomUUID()),
          transport: 'http',
          description: processConfiguration.description,
          timeout: processConfiguration.timeout,
          url: processConfiguration.url,
          openGetStream: processConfiguration.openGetStream,
          maxMessageBytes: processConfiguration.maxMessageBytes,
          reconnect: processConfiguration.reconnect,
          toolExecutionModes: existing?.toolExecutionModes,
          headers: updateAiAgentMcpSecrets(
            existing?.headers,
            processConfiguration.headers,
            input.removeHeaderNames ?? [],
            headersSupplied
          ),
          environment: updateAiAgentMcpSecrets(
            existing?.environment,
            {},
            input.removeEnvironmentKeys ?? [],
            false
          ),
          enabled: processConfiguration.enabled ?? existing?.enabled ?? false,
          updatedAt: now,
        }
      } else {
        const environmentSupplied = 'environment' in input && input.environment !== undefined
        const launchChanged =
          !existing ||
          existingTransport !== 'stdio' ||
          environmentSupplied ||
          Boolean(input.removeEnvironmentKeys?.length) ||
          existing.command !== processConfiguration.command ||
          existing.timeout !== processConfiguration.timeout ||
          existing.cwd !== (processConfiguration.cwd ?? null) ||
          JSON.stringify(existing.args ?? []) !== JSON.stringify(processConfiguration.args) ||
          existing.maxMessageBytes !== processConfiguration.maxMessageBytes ||
          (existing.inheritEnv ?? false) !== (processConfiguration.inheritEnv ?? false) ||
          (existing.stderr ?? 'pipe') !== (processConfiguration.stderr ?? 'pipe') ||
          existing.maxStderrBytes !== processConfiguration.maxStderrBytes ||
          existing.closeTimeoutMs !== processConfiguration.closeTimeoutMs
        next[name] = {
          id: launchChanged ? randomUUID() : (existing?.id ?? randomUUID()),
          transport: 'stdio',
          description: processConfiguration.description,
          timeout: processConfiguration.timeout,
          command: processConfiguration.command,
          args: processConfiguration.args,
          cwd: processConfiguration.cwd ?? null,
          inheritEnv: processConfiguration.inheritEnv ?? false,
          stderr: processConfiguration.stderr ?? 'pipe',
          maxMessageBytes: processConfiguration.maxMessageBytes,
          maxStderrBytes: processConfiguration.maxStderrBytes,
          closeTimeoutMs: processConfiguration.closeTimeoutMs,
          toolExecutionModes: existing?.toolExecutionModes,
          environment: updateAiAgentMcpSecrets(
            existing?.environment,
            processConfiguration.environment,
            input.removeEnvironmentKeys ?? [],
            environmentSupplied
          ),
          headers: updateAiAgentMcpSecrets(
            existing?.headers,
            {},
            input.removeHeaderNames ?? [],
            false
          ),
          enabled: processConfiguration.enabled ?? existing?.enabled ?? false,
          updatedAt: now,
        }
      }
    }
    for (const name of Object.keys(servers)) delete servers[name]
    Object.assign(servers, next)
    return Object.keys(next)
      .map((name) => ({ name, ...next[name]! }))
      .map(serializeAiAgentMcpServer)
  })
  await closeAllAiAgentMcpClients()
  return result
}

export async function updateAiAgentMcpServer(id: string, input: { enabled: boolean }) {
  const result = await mutateMcpServers((servers) => {
    const server = serverFromConfiguration(servers, id)
    const configuration = servers[server.name]!
    configuration.enabled = input.enabled
    configuration.updatedAt = new Date().toISOString()
    return serializeAiAgentMcpServer(serverFromConfiguration(servers, id))
  })
  await invalidateAiAgentMcpClient(id)
  return result
}

export async function getAiAgentMcpServer(id: string) {
  return serverFromConfiguration(await readMcpServers(), id)
}

export async function setAiAgentMcpToolExecutionMode(
  serverId: string,
  toolName: string,
  mode: AiAgentMcpToolExecutionMode
) {
  return mutateMcpServers((servers) => {
    const server = serverFromConfiguration(servers, serverId)
    const configuration = servers[server.name]!
    configuration.toolExecutionModes = {
      ...(configuration.toolExecutionModes ?? {}),
      [toolName]: mode,
    }
    configuration.updatedAt = new Date().toISOString()
    return { toolName, mode }
  })
}
