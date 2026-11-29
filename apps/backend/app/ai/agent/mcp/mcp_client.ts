import { McpClient, StdioTransport, StreamableHttpTransport } from '@earendil-works/pi-mcp'

import {
  type AiAgentMcpProcessConfiguration,
  type AiAgentMcpServer,
  assertAiAgentMcpConfiguration,
  decryptAiAgentMcpSecrets,
} from '#services/ai_agent_mcp_configuration_service'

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

export async function connectAiAgentMcpClient(input: AiAgentMcpProcessConfiguration) {
  const configuration = assertAiAgentMcpConfiguration(input)
  const client = new McpClient({
    name: 'api-starter-agent',
    version: '1.0.0',
    requestTimeoutMs: (configuration.timeout ?? 15) * 1_000,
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
  try {
    await client.connect(transport)
    return client
  } catch (error) {
    await client.close()
    throw error
  }
}
