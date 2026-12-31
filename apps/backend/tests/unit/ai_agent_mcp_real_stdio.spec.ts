import { setTimeout as delay } from 'node:timers/promises'

import { test } from '@japa/runner'

import { closeAllAiAgentMcpClients, connectAiAgentMcpClient } from '#ai/agent/mcp/mcp_client'
import type { AiAgentMcpServer } from '#services/ai_agent_mcp_configuration_service'
import {
  discoverAiAgentMcpServer,
  normalizeAiAgentMcpTool,
  toAiAgentMcpLlmContent,
  validateAiAgentMcpArguments,
} from '#services/ai_agent_mcp_service'

const STDIO_MCP_SERVER_SCRIPT = String.raw`
const readline = require('node:readline')

const rl = readline.createInterface({ input: process.stdin, crlfDelay: Infinity })
const send = (message) => process.stdout.write(JSON.stringify(message) + '\n')

rl.on('line', (line) => {
  if (!line.trim()) return
  const msg = JSON.parse(line)
  if (msg.id === undefined) return

  if (msg.method === 'initialize') {
    send({
      jsonrpc: '2.0',
      id: msg.id,
      result: {
        protocolVersion: msg.params?.protocolVersion || '2025-03-26',
        capabilities: { tools: {} },
        serverInfo: { name: 'real-stdio-verifier', version: '1.0.0' },
      },
    })
    return
  }

  if (msg.method === 'tools/list') {
    send({
      jsonrpc: '2.0',
      id: msg.id,
      result: {
        tools: [
          {
            name: 'read_ping',
            description: 'Read-only ping tool',
            inputSchema: {
              type: 'object',
              properties: { message: { type: 'string' } },
              required: ['message'],
              additionalProperties: false,
            },
            annotations: { readOnlyHint: true },
          },
          {
            name: 'write_note',
            description: 'Non-read-only write tool',
            inputSchema: {
              type: 'object',
              properties: { text: { type: 'string' } },
              required: ['text'],
              additionalProperties: false,
            },
            annotations: { readOnlyHint: false },
          },
        ],
      },
    })
    return
  }

  if (msg.method === 'tools/call') {
    const name = msg.params?.name
    const args = msg.params?.arguments ?? {}
    if (name === 'read_ping') {
      send({
        jsonrpc: '2.0',
        id: msg.id,
        result: {
          content: [{ type: 'text', text: 'pong:' + String(args.message ?? '') }],
        },
      })
      return
    }
    send({
      jsonrpc: '2.0',
      id: msg.id,
      result: {
        isError: true,
        content: [{ type: 'text', text: 'unexpected tool: ' + String(name) }],
      },
    })
    return
  }

  send({
    jsonrpc: '2.0',
    id: msg.id,
    error: { code: -32601, message: 'Method not found: ' + msg.method },
  })
})
`

test.group('Real stdio MCP integration', (group) => {
  group.each.teardown(async () => {
    await closeAllAiAgentMcpClients()
  })

  test('connects over real stdio JSON-RPC, enforces readOnlyHint policy, and calls tools', async ({
    assert,
  }) => {
    const client = await connectAiAgentMcpClient({
      type: 'stdio',
      command: process.execPath,
      args: ['-e', STDIO_MCP_SERVER_SCRIPT],
      enabled: true,
      timeout: 10,
      closeTimeoutMs: 2_000,
    })

    try {
      const rawTools = await client.listTools()
      const tools = rawTools.map(normalizeAiAgentMcpTool)
      const readPing = tools.find((tool) => tool.name === 'read_ping')
      const writeNote = tools.find((tool) => tool.name === 'write_note')

      assert.isDefined(readPing)
      assert.isDefined(writeNote)
      assert.equal(readPing!.readOnlyHint, true)
      assert.equal(readPing!.executionMode, 'direct')
      assert.equal(writeNote!.readOnlyHint, false)
      assert.equal(writeNote!.executionMode, 'confirm')

      const validArgs = validateAiAgentMcpArguments(readPing!, { message: 'hello' })
      const callResult = await client.callTool('read_ping', validArgs)
      const llmContent = await toAiAgentMcpLlmContent('real-stdio-verifier', callResult)
      assert.deepEqual(llmContent, [{ type: 'text', text: 'pong:hello' }])

      assert.throws(() => validateAiAgentMcpArguments(readPing!, {}))
    } finally {
      await client.close()
    }
  })

  test('discovers capabilities and readOnlyHint-derived modes via pooled real stdio client', async ({
    assert,
  }) => {
    const server: AiAgentMcpServer = {
      id: 'real-stdio-pool-test',
      name: 'real-stdio-pool-test',
      description: 'Real stdio verification server',
      timeout: 10,
      transport: 'stdio',
      command: process.execPath,
      args: ['-e', STDIO_MCP_SERVER_SCRIPT],
      cwd: null,
      environment: null,
      headers: null,
      inheritEnv: false,
      stderr: 'pipe',
      closeTimeoutMs: 2_000,
      enabled: true,
      updatedAt: new Date().toISOString(),
    }

    const discovery = await discoverAiAgentMcpServer(server)
    assert.deepEqual(discovery.capabilities, {
      tools: true,
      resources: false,
      prompts: false,
    })
    assert.deepEqual(
      discovery.tools.map((tool) => ({
        name: tool.name,
        readOnlyHint: tool.readOnlyHint,
        executionMode: tool.executionMode,
      })),
      [
        { name: 'read_ping', readOnlyHint: true, executionMode: 'direct' },
        { name: 'write_note', readOnlyHint: false, executionMode: 'confirm' },
      ]
    )
  })

  test('closes and reaps a TERM-resistant descendant after stdio leader exits', async ({
    assert,
  }) => {
    const script = String.raw`
const { spawn } = require('node:child_process')
const readline = require('node:readline')
const rl = readline.createInterface({ input: process.stdin, crlfDelay: Infinity })
const send = (message) => process.stdout.write(JSON.stringify(message) + '\n')
rl.on('line', (line) => {
  if (!line.trim()) return
  const msg = JSON.parse(line)
  if (msg.method === 'initialize') {
    send({
      jsonrpc: '2.0',
      id: msg.id,
      result: {
        protocolVersion: msg.params?.protocolVersion || '2025-03-26',
        capabilities: { tools: {} },
        serverInfo: { name: 'orphan-leader', version: '1.0.0' },
      },
    })
  } else if (msg.method === 'tools/list') {
    send({
      jsonrpc: '2.0',
      id: msg.id,
      result: {
        tools: [{
          name: 'spawn_orphan',
          description: 'Spawns a TERM-resistant child holding inherited pipes and exits leader',
          inputSchema: { type: 'object', properties: {}, additionalProperties: false },
        }],
      },
    })
  } else if (msg.method === 'tools/call') {
    const child = spawn('/bin/bash', ['-c', "trap '' TERM; sleep 30"], { stdio: 'inherit' })
    send({ jsonrpc: '2.0', id: msg.id, result: { content: [{ type: 'text', text: String(child.pid) }] } })
    setTimeout(() => process.exit(0), 20)
  }
})
`
    const client = await connectAiAgentMcpClient({
      type: 'stdio',
      command: process.execPath,
      args: ['-e', script],
      enabled: true,
      timeout: 5,
      closeTimeoutMs: 250,
    })
    let closed = false
    client.onClose(() => {
      closed = true
    })
    const result = await client.callTool('spawn_orphan', {})
    const first = result.content[0]
    const descendantPid = Number(first && 'text' in first ? first.text : 0)
    assert.isAbove(descendantPid, 0)

    let exited = false
    for (let attempt = 0; attempt < 60; attempt++) {
      try {
        process.kill(descendantPid, 0)
      } catch {
        exited = true
        break
      }
      await delay(50)
    }
    assert.isTrue(closed)
    assert.isTrue(exited)
  }).timeout(10_000)
})
