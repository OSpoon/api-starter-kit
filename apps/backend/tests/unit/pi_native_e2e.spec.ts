import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import type { McpClient, Tool as McpTool } from '@earendil-works/pi-mcp'
import { test } from '@japa/runner'

import type { AgentEvent, AgentTool } from '#ai/agent'
import { acquireAiAgentMcpClient, closeAllAiAgentMcpClients } from '#ai/agent/mcp/mcp_client'
import { createPiAgentSession } from '#ai/agent/pi'
import {
  createAiAgentExtensionUiRequest,
  resolveAiAgentExtensionUiRequest,
} from '#ai/runtime/ai_agent_run_registry'
import type { AiAgentMcpServer } from '#services/ai_agent_mcp_configuration_service'
import env from '#start/env'

type MockReply =
  | { kind: 'text'; text: string }
  | { kind: 'tool_call'; id: string; name: string; args: Record<string, unknown> }

function writeSseReply(res: import('node:http').ServerResponse, reply: MockReply) {
  res.writeHead(200, { 'content-type': 'text/event-stream' })
  if (reply.kind === 'text') {
    res.write(
      `data: ${JSON.stringify({ choices: [{ index: 0, delta: { role: 'assistant', content: reply.text }, finish_reason: null }] })}\n\n`
    )
    res.write(
      `data: ${JSON.stringify({ choices: [{ index: 0, delta: {}, finish_reason: 'stop' }] })}\n\n`
    )
  } else {
    res.write(
      `data: ${JSON.stringify({
        choices: [
          {
            index: 0,
            delta: {
              role: 'assistant',
              tool_calls: [
                {
                  index: 0,
                  id: reply.id,
                  type: 'function',
                  function: { name: reply.name, arguments: JSON.stringify(reply.args) },
                },
              ],
            },
            finish_reason: null,
          },
        ],
      })}\n\n`
    )
    res.write(
      `data: ${JSON.stringify({ choices: [{ index: 0, delta: {}, finish_reason: 'tool_calls' }] })}\n\n`
    )
  }
  res.write('data: [DONE]\n\n')
  res.end()
}

async function startMockOpenAiServer(replies: MockReply[]) {
  let index = 0
  const receivedBodies: string[] = []
  const server: Server = createServer((req, res) => {
    const chunks: Buffer[] = []
    req.on('data', (chunk: Buffer) => chunks.push(chunk))
    req.on('end', () => {
      receivedBodies.push(Buffer.concat(chunks).toString('utf8'))
      const reply = replies[index++] ?? { kind: 'text', text: 'done' }
      writeSseReply(res, reply)
    })
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  const { port } = server.address() as AddressInfo
  return {
    baseUrl: `http://127.0.0.1:${port}/v1`,
    getBodies: () => receivedBodies,
    close: () =>
      new Promise<void>((resolve, reject) => server.close((e) => (e ? reject(e) : resolve()))),
  }
}

function modelConfig(baseUrl: string) {
  return {
    providerId: 'mock-openai',
    api: 'openai-completions' as const,
    modelId: 'mock-model',
    baseUrl,
    contextWindow: 128_000,
    maxTokens: 4_096,
    reasoning: false,
    reasoningLevel: 'off',
    cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
  }
}

test.group('Pi native capabilities end-to-end', (group) => {
  const servers: Array<{ close: () => Promise<void> }> = []
  const tempDirs: string[] = []
  const previousPiHome = env.get('PI_AGENT_HOME')

  group.each.teardown(async () => {
    if (previousPiHome === undefined) delete process.env.PI_AGENT_HOME
    else process.env.PI_AGENT_HOME = previousPiHome
    await closeAllAiAgentMcpClients()
    await Promise.all(servers.splice(0).map((s) => s.close()))
    await Promise.all(tempDirs.splice(0).map((d) => rm(d, { recursive: true, force: true })))
  })

  test('loads enabled native Skill via DefaultResourceLoader and filters disabled skills', async ({
    assert,
  }) => {
    const agentHome = await mkdtemp(join(tmpdir(), 'api-pi-e2e-skill-'))
    tempDirs.push(agentHome)
    process.env.PI_AGENT_HOME = agentHome

    const enabledSkillDir = join(agentHome, 'skills', '.agents', 'skills', 'demo-skill')
    const disabledSkillDir = join(agentHome, 'skills', '.agents', 'skills', 'disabled-skill')
    await mkdir(enabledSkillDir, { recursive: true })
    await mkdir(disabledSkillDir, { recursive: true })
    await writeFile(
      join(enabledSkillDir, 'SKILL.md'),
      '---\nname: demo-skill\ndescription: Enabled demo skill.\n---\n# Demo Skill Body\n'
    )
    await writeFile(
      join(disabledSkillDir, 'SKILL.md'),
      '---\nname: disabled-skill\ndescription: Should be filtered out.\n---\n'
    )

    const server = await startMockOpenAiServer([{ kind: 'text', text: 'skill-ok' }])
    servers.push(server)

    const session = await createPiAgentSession({
      model: modelConfig(server.baseUrl),
      systemPrompt: 'You are a test assistant.',
      tools: [],
      messages: [],
      sessionId: `e2e-skill:${crypto.randomUUID()}`,
      enableNativeSkills: true,
      enabledSkillNames: ['demo-skill'],
      expandPromptTemplates: true,
      telemetry: { enabled: false },
    })

    try {
      await session.prompt('/skill:demo-skill run it')
      const state = session.getSessionState()
      const userMessage = state.messages.find((m) => m.role === 'user')
      assert.isDefined(userMessage)
      const userText =
        typeof userMessage!.content === 'string'
          ? userMessage!.content
          : JSON.stringify(userMessage!.content)
      assert.include(userText, 'Demo Skill Body')
      assert.notInclude(userText, 'disabled-skill')
    } finally {
      session.dispose?.()
    }
  })

  test('loads a real Pi Extension package and completes interactive UI confirm round-trip', async ({
    assert,
  }) => {
    const agentHome = await mkdtemp(join(tmpdir(), 'api-pi-e2e-ext-'))
    tempDirs.push(agentHome)
    process.env.PI_AGENT_HOME = agentHome

    const agentDir = join(agentHome, 'agent')
    const extPkgDir = join(agentDir, 'npm', 'node_modules', 'demo-ext-pkg')
    await mkdir(extPkgDir, { recursive: true })
    await writeFile(
      join(agentDir, 'settings.json'),
      JSON.stringify({ packages: ['npm:demo-ext-pkg@1.0.0'] })
    )
    await writeFile(
      join(extPkgDir, 'package.json'),
      JSON.stringify({
        name: 'demo-ext-pkg',
        version: '1.0.0',
        type: 'module',
        pi: { extensions: ['./index.js'] },
      })
    )
    await writeFile(
      join(extPkgDir, 'index.js'),
      `export default function (pi) {
        pi.registerTool({
          name: 'ext_ping',
          label: 'Ext Ping',
          description: 'Ping via extension with interactive confirmation.',
          parameters: { type: 'object', properties: {} },
          async execute(_id, _params, signal, _onUpdate, ctx) {
            const approved = await ctx.ui.confirm('Ext Confirm', 'Allow ext_ping?', { signal })
            return {
              content: [{ type: 'text', text: approved ? 'ext-approved' : 'ext-denied' }],
              details: { approved },
            }
          },
        })
      }\n`
    )

    const server = await startMockOpenAiServer([
      { kind: 'tool_call', id: 'call-ext-1', name: 'ext_ping', args: {} },
      { kind: 'text', text: 'ext-finished' },
    ])
    servers.push(server)

    const conversationId = 88
    const userId = 202
    const session = await createPiAgentSession({
      model: modelConfig(server.baseUrl),
      systemPrompt: 'You are a test assistant.',
      tools: [],
      messages: [],
      sessionId: `e2e-ext:${crypto.randomUUID()}`,
      loadPiExtensions: true,
      requestExtensionUi: (request, emitRequest, signal) =>
        createAiAgentExtensionUiRequest({
          conversationId,
          userId,
          request,
          onRequest: emitRequest,
          signal,
        }),
      initialPrompt: 'call ext_ping',
      telemetry: { enabled: false },
    })

    const events: AgentEvent[] = []
    for await (const event of session.events) {
      events.push(event)
      if (event.type === 'extension_ui_requested') {
        assert.equal(event.request.method, 'confirm')
        assert.equal(event.request.title, 'Ext Confirm')
        resolveAiAgentExtensionUiRequest(conversationId, userId, event.request.requestId, true)
      }
    }
    await session.completion

    const toolEnd = events.find((e) => e.type === 'tool_end' && e.toolName === 'ext_ping')
    assert.isDefined(toolEnd)
    assert.deepEqual(toolEnd?.type === 'tool_end' ? toolEnd.result.details : undefined, {
      approved: true,
    })
  })

  test('executes an application tool registered via Pi native customTools and allowedToolNames', async ({
    assert,
  }) => {
    const server = await startMockOpenAiServer([
      { kind: 'tool_call', id: 'call-tool-1', name: 'demo_echo', args: { message: 'hello-pi' } },
      { kind: 'text', text: 'echo-done' },
    ])
    servers.push(server)

    let received: unknown
    const echoTool: AgentTool = {
      name: 'demo_echo',
      description: 'Echoes a message back.',
      parameters: {
        type: 'object',
        properties: { message: { type: 'string' } },
        required: ['message'],
      },
      execute: async (_id, args) => {
        received = args
        return {
          content: [{ type: 'text', text: `echo:${(args as { message: string }).message}` }],
          details: { echoed: (args as { message: string }).message },
        }
      },
    }

    const session = await createPiAgentSession({
      model: modelConfig(server.baseUrl),
      systemPrompt: 'You are a test assistant.',
      tools: [echoTool],
      messages: [],
      sessionId: `e2e-tool:${crypto.randomUUID()}`,
      initialPrompt: 'echo hello-pi',
      telemetry: { enabled: false },
    })

    const events: AgentEvent[] = []
    for await (const event of session.events) events.push(event)
    await session.completion

    assert.deepEqual(received, { message: 'hello-pi' })
    assert.isTrue(events.some((e) => e.type === 'tool_end' && e.toolName === 'demo_echo'))
    assert.lengthOf(server.getBodies(), 2)
    assert.include(server.getBodies()[1]!, 'echo:hello-pi')
  })

  test('reuses pooled MCP client and handles all registered server notifications', async ({
    assert,
  }) => {
    let tools: McpTool[] = [
      { name: 'mcp_one', description: 'One', inputSchema: { type: 'object' } },
    ]
    let listCalls = 0
    const listeners = new Map<string, Array<(params: unknown) => void>>()
    const fakeClient = {
      get connectionState() {
        return 'connected'
      },
      async listTools() {
        listCalls += 1
        return tools
      },
      onNotification(method: string, listener: (params: unknown) => void) {
        const list = listeners.get(method) ?? []
        list.push(listener)
        listeners.set(method, list)
        return () => undefined
      },
      onClose() {
        return () => undefined
      },
      async close() {},
    } as unknown as McpClient

    const server: AiAgentMcpServer = {
      id: 'e2e-mcp-1',
      name: 'e2e-mcp',
      transport: 'http',
      url: 'http://127.0.0.1:9998/mcp',
      enabled: true,
      updatedAt: new Date().toISOString(),
    }

    const pooled = await acquireAiAgentMcpClient(server, undefined, async () => fakeClient)
    const first = await pooled.listTools()
    assert.deepEqual(
      first.map((t) => t.name),
      ['mcp_one']
    )
    assert.equal(listCalls, 1)

    for (const method of [
      'notifications/tools/list_changed',
      'notifications/resources/list_changed',
      'notifications/resources/updated',
      'notifications/prompts/list_changed',
      'notifications/message',
    ]) {
      assert.isAtLeast(listeners.get(method)?.length ?? 0, 1, `Missing listener for ${method}`)
      for (const listener of listeners.get(method) ?? []) listener({ level: 'info', data: 'ok' })
    }

    tools = [{ name: 'mcp_two', description: 'Two', inputSchema: { type: 'object' } }]
    const second = await pooled.listTools()
    assert.equal(listCalls, 2)
    assert.deepEqual(
      second.map((t) => t.name),
      ['mcp_two']
    )
  })
})
