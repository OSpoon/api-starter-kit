import { getEventListeners } from 'node:events'
import { createServer, type ServerResponse } from 'node:http'
import type { AddressInfo } from 'node:net'
import { setTimeout as delay } from 'node:timers/promises'

import { test } from '@japa/runner'

import { connectAiAgentMcpClient } from '#ai/agent/mcp/mcp_client'

test.group('MCP HTTP resource lifecycle', () => {
  test('closes request and GET streams on cancellation and client shutdown', async ({ assert }) => {
    const streams = new Set<ServerResponse>()
    const waiting = Promise.withResolvers<void>()
    let deleted = false
    const server = createServer(async (request, response) => {
      if (request.method === 'DELETE') {
        deleted = true
        response.writeHead(204).end()
        return
      }
      if (request.method === 'GET') {
        streams.add(response)
        response.once('close', () => streams.delete(response))
        response.writeHead(200, { 'content-type': 'text/event-stream' })
        response.write(': keepalive\n\n')
        return
      }
      let body = ''
      for await (const chunk of request) body += chunk
      const message = JSON.parse(body)
      if (message.method === 'initialize') {
        response.writeHead(200, {
          'content-type': 'application/json',
          'mcp-session-id': 'local-test',
        })
        response.end(
          JSON.stringify({
            jsonrpc: '2.0',
            id: message.id,
            result: {
              protocolVersion: message.params.protocolVersion,
              capabilities: { tools: {} },
              serverInfo: { name: 'local-test', version: '1' },
            },
          })
        )
      } else if (message.method === 'tools/list') {
        streams.add(response)
        response.once('close', () => streams.delete(response))
        response.writeHead(200, { 'content-type': 'text/event-stream' })
        response.write(': waiting\n\n')
        waiting.resolve()
      } else response.writeHead(202).end()
    })
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
    const controller = new AbortController()
    const client = await connectAiAgentMcpClient({
      type: 'http',
      url: `http://127.0.0.1:${(server.address() as AddressInfo).port}/mcp`,
      enabled: true,
      openGetStream: true,
      timeout: 1,
    })
    try {
      const pending = client.listTools({ signal: controller.signal })
      const rejection = assert.rejects(() => pending)
      await waiting.promise
      controller.abort()
      await rejection
      await client.close()
      for (let attempt = 0; attempt < 100 && streams.size; attempt++) await delay(10)
      assert.equal(streams.size, 0)
      assert.isTrue(deleted)
      assert.isEmpty(getEventListeners(controller.signal, 'abort'))
    } finally {
      await client.close()
      for (const response of streams) response.destroy()
      server.closeAllConnections()
      await new Promise<void>((resolve, reject) =>
        server.close((error) => (error ? reject(error) : resolve()))
      )
    }
  }).timeout(5_000)
})
