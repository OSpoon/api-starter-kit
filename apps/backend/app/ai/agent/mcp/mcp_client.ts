import { createHash } from 'node:crypto'

import logger from '@adonisjs/core/services/logger'
import {
  McpClient,
  StdioTransport,
  StreamableHttpTransport,
  type Tool as McpTool,
} from '@earendil-works/pi-mcp'

import {
  type AiAgentMcpProcessConfiguration,
  type AiAgentMcpServer,
  assertAiAgentMcpConfiguration,
  decryptAiAgentMcpSecrets,
} from '#services/ai_agent_mcp_configuration_service'

export type AiAgentMcpPooledClient = {
  client: McpClient
  listTools(options?: { signal?: AbortSignal }): Promise<McpTool[]>
  invalidateTools(): void
}

type PoolEntry = {
  fingerprint: string
  promise: Promise<McpClient>
  client?: McpClient
  toolsCache?: McpTool[]
  toolsPromise?: Promise<McpTool[]>
  toolsVersion: number
  closed: boolean
  connectionAbort: AbortController
  waiters: number
}

const mcpClientPool = new Map<string, PoolEntry>()
let shutdownHookRegistered = false

function ensureShutdownHook() {
  if (shutdownHookRegistered) return
  shutdownHookRegistered = true
  const shutdown = () => {
    void closeAllAiAgentMcpClients()
  }
  process.once('SIGTERM', shutdown)
  process.once('SIGINT', shutdown)
}

function fingerprintConfiguration(config: AiAgentMcpProcessConfiguration) {
  return createHash('sha256').update(JSON.stringify(config)).digest('hex')
}

export function configurationForAiAgentMcpServer(
  server: AiAgentMcpServer
): AiAgentMcpProcessConfiguration {
  if ((server.transport ?? 'stdio') === 'http') {
    return {
      type: 'http',
      url: server.url ?? '',
      description: server.description,
      timeout: server.timeout,
      enabled: server.enabled,
      headers: decryptAiAgentMcpSecrets(server.headers),
      openGetStream: server.openGetStream,
      maxMessageBytes: server.maxMessageBytes,
      reconnect: server.reconnect,
    }
  }
  return {
    type: 'stdio',
    command: server.command ?? '',
    description: server.description,
    timeout: server.timeout,
    enabled: server.enabled,
    args: server.args ?? [],
    cwd: server.cwd,
    environment: decryptAiAgentMcpSecrets(server.environment),
    inheritEnv: server.inheritEnv,
    stderr: server.stderr,
    maxMessageBytes: server.maxMessageBytes,
    maxStderrBytes: server.maxStderrBytes,
    closeTimeoutMs: server.closeTimeoutMs,
  }
}

export async function connectAiAgentMcpClient(
  input: AiAgentMcpProcessConfiguration,
  signal?: AbortSignal
) {
  if (signal?.aborted) {
    throw signal.reason ?? new DOMException('MCP request was cancelled', 'AbortError')
  }
  const configuration = assertAiAgentMcpConfiguration(input)
  const connectionAbort = new AbortController()
  const connectionSignal = signal
    ? AbortSignal.any([signal, connectionAbort.signal])
    : connectionAbort.signal
  const client = new McpClient({
    name: 'api-starter-agent',
    version: '1.0.0',
    requestTimeoutMs: (configuration.timeout ?? 60) * 1_000,
  })
  const transport =
    configuration.type === 'http'
      ? new StreamableHttpTransport({
          url: configuration.url,
          headers: configuration.headers,
          openGetStream: configuration.openGetStream,
          maxMessageBytes: configuration.maxMessageBytes,
          reconnect: configuration.reconnect,
          fetch: (url, init) => fetch(url, { ...init, redirect: 'manual' }),
        })
      : new StdioTransport({
          command: configuration.command,
          args: configuration.args,
          cwd: configuration.cwd,
          env: { PATH: process.env.PATH ?? '', ...configuration.environment },
          inheritEnv: configuration.inheritEnv ?? false,
          stderr: configuration.stderr,
          maxMessageBytes: configuration.maxMessageBytes,
          maxStderrBytes: configuration.maxStderrBytes,
          closeTimeoutMs: configuration.closeTimeoutMs,
        })
  let closing: Promise<void> | undefined
  const closeClient = () => (closing ??= client.close())
  const closeOnAbort = () => void closeClient().catch(() => undefined)
  const timeout = setTimeout(
    () => connectionAbort.abort(new DOMException('MCP connection timed out', 'TimeoutError')),
    (configuration.timeout ?? 60) * 1_000
  )
  timeout.unref()
  connectionSignal.addEventListener('abort', closeOnAbort, { once: true })
  try {
    await client.connect(transport)
    connectionSignal.throwIfAborted()
    if (transport instanceof StdioTransport && transport.pid !== undefined) {
      const pid = transport.pid
      // A dead group leader may leave descendants holding pipes, preventing transport close events.
      const monitor = setInterval(() => {
        try {
          process.kill(pid, 0)
        } catch (error) {
          if ((error as NodeJS.ErrnoException).code === 'ESRCH') {
            void closeClient().catch(() => undefined)
          }
        }
      }, 1_000)
      monitor.unref()
      client.onClose(() => {
        clearInterval(monitor)
        if (process.platform === 'win32') return
        // Pipes may close before TERM-resistant descendants exit; preserve a bounded grace period.
        const closeTimeoutMs = Math.min(
          configuration.type === 'stdio' ? (configuration.closeTimeoutMs ?? 2_000) : 2_000,
          5_000
        )
        const deadline = Date.now() + Math.min(500, closeTimeoutMs) + closeTimeoutMs
        const poll = setInterval(() => {
          try {
            process.kill(-pid, 0)
          } catch {
            clearInterval(poll)
            return
          }
          if (Date.now() >= deadline) {
            clearInterval(poll)
            try {
              process.kill(-pid, 'SIGKILL')
            } catch {
              // The process group has already exited.
            }
          }
        }, 50)
        poll.unref()
      })
    }
    return client
  } catch (error) {
    await closeClient().catch(() => undefined)
    connectionSignal.throwIfAborted()
    throw error
  } finally {
    // Once connected, individual MCP requests receive the signal themselves.
    clearTimeout(timeout)
    connectionSignal.removeEventListener('abort', closeOnAbort)
  }
}

function invalidateEntryTools(entry: PoolEntry) {
  entry.toolsVersion += 1
  entry.toolsCache = undefined
  entry.toolsPromise = undefined
}

async function invalidatePoolEntry(serverId: string, entry: PoolEntry) {
  if (mcpClientPool.get(serverId) === entry) {
    mcpClientPool.delete(serverId)
  }
  entry.closed = true
  invalidateEntryTools(entry)
  entry.connectionAbort.abort()
  const client = entry.client ?? (await entry.promise.catch(() => undefined))
  await client?.close().catch(() => undefined)
}

export async function invalidateAiAgentMcpClient(serverId: string) {
  const entry = mcpClientPool.get(serverId)
  if (!entry) return
  await invalidatePoolEntry(serverId, entry)
}

export async function closeAllAiAgentMcpClients() {
  const serverIds = [...mcpClientPool.keys()]
  await Promise.all(serverIds.map((serverId) => invalidateAiAgentMcpClient(serverId)))
}

export async function acquireAiAgentMcpClient(
  server: AiAgentMcpServer,
  signal?: AbortSignal,
  connector: typeof connectAiAgentMcpClient = connectAiAgentMcpClient
): Promise<AiAgentMcpPooledClient> {
  if (signal?.aborted) {
    throw signal.reason ?? new DOMException('MCP request was cancelled', 'AbortError')
  }
  const configuration = configurationForAiAgentMcpServer(server)
  const fingerprint = fingerprintConfiguration(configuration)
  let entry = mcpClientPool.get(server.id)

  if (
    entry &&
    (entry.closed ||
      entry.fingerprint !== fingerprint ||
      entry.client?.connectionState === 'closed')
  ) {
    await invalidateAiAgentMcpClient(server.id)
    entry = mcpClientPool.get(server.id)
    if (entry && entry.fingerprint !== fingerprint) {
      throw new DOMException('MCP configuration changed while reconnecting', 'AbortError')
    }
  }

  if (!entry) {
    const newEntry: PoolEntry = {
      fingerprint,
      promise: Promise.resolve(undefined as unknown as McpClient),
      toolsVersion: 0,
      closed: false,
      connectionAbort: new AbortController(),
      waiters: 0,
    }
    ensureShutdownHook()
    newEntry.promise = connector(configuration, newEntry.connectionAbort.signal)
      .then(async (connected) => {
        if (newEntry.closed) {
          await connected.close().catch(() => undefined)
          throw new DOMException('MCP client was invalidated while connecting', 'AbortError')
        }
        newEntry.client = connected
        connected.onNotification('notifications/tools/list_changed', () => {
          invalidateEntryTools(newEntry)
        })
        connected.onNotification('notifications/resources/list_changed', () => {
          logger.debug({ serverId: server.id }, 'MCP resources list changed')
        })
        connected.onNotification('notifications/resources/updated', (params) => {
          logger.debug({ serverId: server.id, params }, 'MCP resource updated')
        })
        connected.onNotification('notifications/prompts/list_changed', () => {
          logger.debug({ serverId: server.id }, 'MCP prompts list changed')
        })
        connected.onNotification('notifications/message', (params) => {
          logger.debug({ serverId: server.id, params }, 'MCP server log notification')
        })
        connected.onClose(() => {
          if (mcpClientPool.get(server.id) === newEntry) {
            mcpClientPool.delete(server.id)
          }
          newEntry.closed = true
          invalidateEntryTools(newEntry)
        })
        return connected
      })
      .catch((error) => {
        if (mcpClientPool.get(server.id) === newEntry) {
          mcpClientPool.delete(server.id)
        }
        newEntry.closed = true
        throw error
      })
    mcpClientPool.set(server.id, newEntry)
    entry = newEntry
  }

  const activeEntry = entry
  activeEntry.waiters += 1
  let abortWait: (() => void) | undefined
  let client: McpClient
  try {
    client = await new Promise<McpClient>((resolve, reject) => {
      abortWait = () =>
        reject(signal?.reason ?? new DOMException('MCP request was cancelled', 'AbortError'))
      signal?.addEventListener('abort', abortWait, { once: true })
      activeEntry.promise.then(resolve, reject)
      if (signal?.aborted) abortWait()
    })
    signal?.throwIfAborted()
  } finally {
    if (abortWait) signal?.removeEventListener('abort', abortWait)
    activeEntry.waiters -= 1
    if (!activeEntry.client && !activeEntry.closed && activeEntry.waiters === 0) {
      await invalidatePoolEntry(server.id, activeEntry)
    }
  }
  return {
    client,
    invalidateTools: () => invalidateEntryTools(activeEntry),
    listTools: async (options) => {
      if (activeEntry.toolsCache) return activeEntry.toolsCache
      if (activeEntry.toolsPromise) return activeEntry.toolsPromise
      const version = activeEntry.toolsVersion
      const request = client.listTools(options).then((tools) => {
        if (activeEntry.toolsVersion === version && !activeEntry.closed) {
          activeEntry.toolsCache = tools
        }
        return tools
      })
      activeEntry.toolsPromise = request
      try {
        return await request
      } finally {
        if (activeEntry.toolsPromise === request) {
          activeEntry.toolsPromise = undefined
        }
      }
    },
  }
}
