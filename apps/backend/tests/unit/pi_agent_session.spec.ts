import { mkdtemp, rm } from 'node:fs/promises'
import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'

import { test } from '@japa/runner'

import {
  type AgentEvent,
  type AgentTool,
  restoreAgentSessionState,
  snapshotAgentSessionState,
} from '#ai/agent'
import { createPiAgentSession } from '#ai/agent/pi'
import env from '#start/env'

type MockReply =
  | { kind: 'busy' }
  | { kind: 'text'; text: string }
  | { kind: 'tool_call'; id: string; name: string; args: Record<string, unknown> }

function writeSseReply(res: import('node:http').ServerResponse, reply: MockReply) {
  if (reply.kind === 'busy') {
    res.writeHead(503, { 'content-type': 'application/json' })
    res.end(JSON.stringify({ error: { message: 'Service unavailable' } }))
    return
  }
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

async function startMockOpenAiServer(replies: MockReply[], onFirstRequest?: () => Promise<void>) {
  let index = 0
  const requests: string[] = []
  let requestCount = 0
  const server: Server = createServer((req, res) => {
    let body = ''
    req.setEncoding('utf8')
    req.on('data', (chunk) => {
      body += chunk
    })
    req.on('end', async () => {
      requests.push(body)
      requestCount += 1
      if (requestCount === 1) await onFirstRequest?.()
      const reply = replies[index++] ?? { kind: 'text', text: `reply-${requestCount}` }
      writeSseReply(res, reply)
    })
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  const { port } = server.address() as AddressInfo
  return {
    baseUrl: `http://127.0.0.1:${port}/v1`,
    requests,
    getRequestCount: () => requestCount,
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

test.group('Pi agent session lifecycle', (group) => {
  const servers: Array<{ close: () => Promise<void> }> = []
  const tempDirs: string[] = []
  const previousPiHome = env.get('PI_AGENT_HOME')

  group.each.teardown(async () => {
    if (previousPiHome === undefined) delete process.env.PI_AGENT_HOME
    else process.env.PI_AGENT_HOME = previousPiHome
    await Promise.all(servers.splice(0).map((server) => server.close()))
    await Promise.all(tempDirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })))
  })

  test('settles after a transient model error without exposing a terminal failure', async ({
    assert,
  }) => {
    const server = await startMockOpenAiServer([
      { kind: 'busy' },
      { kind: 'text', text: 'recovered' },
    ])
    servers.push(server)
    const session = await createPiAgentSession({
      model: modelConfig(server.baseUrl),
      systemPrompt: 'Test',
      tools: [],
      messages: [],
      sessionId: crypto.randomUUID(),
      initialPrompt: 'hello',
    })
    const events: AgentEvent[] = []
    for await (const event of session.events) events.push(event)
    await session.completion
    assert.equal(server.getRequestCount(), 2)
    assert.equal(events.at(-1)?.type, 'agent_end')
    assert.deepEqual(
      events
        .filter((e) => e.type === 'message_end')
        .filter((e) => !e.retrying)
        .map((e) => e.message.text),
      ['recovered']
    )
  }).timeout(15000)

  test('compacts long history through Pi and restores the retained tail once', async ({
    assert,
  }) => {
    const server = await startMockOpenAiServer([{ kind: 'text', text: 'durable-goal' }])
    servers.push(server)
    const options = {
      model: { ...modelConfig(server.baseUrl), contextWindow: 4096, maxTokens: 1024 },
      systemPrompt: 'Test',
      tools: [],
      sessionId: crypto.randomUUID(),
      summary: { enabled: true, keepRecentTokens: 256 },
    }
    const session = await createPiAgentSession({
      ...options,
      messages: [
        { role: 'user', id: 1, content: 'old-detail '.repeat(1500) },
        { role: 'assistant', id: 2, content: 'ok' },
        { role: 'user', id: 3, content: 'recent '.repeat(200) },
        { role: 'assistant', id: 4, content: 'ack' },
      ],
      initialPrompt: 'continuation',
      initialPromptMessageId: 5,
    })
    await session.completion
    const state = snapshotAgentSessionState(session.getSessionState(), 6)
    assert.include(state.summary ?? '', 'durable-goal')
    const next = await createPiAgentSession({
      ...options,
      sessionState: state,
      messages: [],
      initialPrompt: 'next',
    })
    await next.completion
    const request = server.requests.at(-1)!
    assert.notInclude(request, 'old-detail')
    assert.lengthOf(request.match(/durable-goal/g) ?? [], 1)
    assert.include(request, 'continuation')
  })

  test('restores a native summary and only the retained messages', async ({ assert }) => {
    const server = await startMockOpenAiServer([])
    servers.push(server)
    const session = await createPiAgentSession({
      model: modelConfig(server.baseUrl),
      systemPrompt: 'Test',
      tools: [],
      messages: [{ role: 'user', content: 'old' }],
      sessionId: crypto.randomUUID(),
      initialPrompt: 'continue',
      initialPromptMessageId: 12,
      sessionState: {
        version: 1,
        summary: 'prior goal',
        messages: [{ role: 'user', content: 'kept', timestamp: 1, sourceMessageId: 11 }],
      },
      summary: { enabled: true, keepRecentTokens: 1000 },
    })
    await session.completion
    const state = session.getSessionState()
    assert.equal(state.summary, 'prior goal')
    assert.deepEqual(
      state.messages.filter((m) => m.role === 'user').map((m) => m.sourceMessageId),
      [11, 12]
    )
  })

  test('keeps identical queued prompts tied to their IDs in Pi delivery order', async ({
    assert,
  }) => {
    const server = await startMockOpenAiServer([], async () => {
      await session.control.followUp('same', 12)
      await session.control.steer('same', 13)
    })
    servers.push(server)
    const session = await createPiAgentSession({
      model: modelConfig(server.baseUrl),
      systemPrompt: 'Test',
      tools: [],
      messages: [],
      sessionId: crypto.randomUUID(),
      telemetry: { enabled: false },
    })
    try {
      await session.prompt('same', 10)
      const snapshot = snapshotAgentSessionState(session.getSessionState(), 11)
      assert.deepEqual(
        snapshot.messages.filter((m) => m.role === 'user').map((m) => m.sourceMessageId),
        [10, 13, 12]
      )
      assert.deepEqual(restoreAgentSessionState(snapshot).messages, snapshot.messages)
    } finally {
      session.dispose?.()
    }
  })

  test('supports multi-turn prompt() calls before explicit dispose()', async ({ assert }) => {
    const server = await startMockOpenAiServer([
      { kind: 'text', text: 'first-turn' },
      { kind: 'text', text: 'second-turn' },
    ])
    servers.push(server)

    const session = await createPiAgentSession({
      model: modelConfig(server.baseUrl),
      systemPrompt: 'You are a test assistant.',
      tools: [],
      messages: [],
      sessionId: `multi-turn:${crypto.randomUUID()}`,
      telemetry: { enabled: false },
    })

    try {
      await session.prompt('turn 1')
      await session.prompt('turn 2')
      const state = session.getSessionState()
      const userCount = state.messages.filter((message) => message.role === 'user').length
      const assistantCount = state.messages.filter((message) => message.role === 'assistant').length

      assert.equal(server.getRequestCount(), 2)
      assert.equal(userCount, 2)
      assert.equal(assistantCount, 2)
    } finally {
      session.dispose?.()
      session.dispose?.()
    }
  })

  test('discovers a deferred MCP tool without bypassing confirmation', async ({ assert }) => {
    const name = 'mcp__warehouse__dispatch'
    const server = await startMockOpenAiServer([
      { kind: 'tool_call', id: 'search', name: 'tool_search', args: { query: 'dispatch' } },
      { kind: 'tool_call', id: 'dispatch', name, args: {} },
    ])
    servers.push(server)
    const session = await createPiAgentSession({
      model: modelConfig(server.baseUrl),
      systemPrompt: 'Test',
      messages: [],
      sessionId: crypto.randomUUID(),
      initialPrompt: 'send',
      tools: [
        {
          name,
          description: 'dispatch shipments',
          exposure: 'deferred',
          parameters: { type: 'object', properties: {} },
          prepareConfirmation: async () => ({ id: 'pending' }),
          execute: async () => {
            throw new Error('unexpected execution')
          },
        },
      ],
    })
    const events: AgentEvent[] = []
    for await (const event of session.events) events.push(event)
    await session.completion
    const names = server.requests.map((body) =>
      JSON.parse(body).tools.map((tool: { function: { name: string } }) => tool.function.name)
    )
    assert.deepEqual(names[0], ['tool_search'])
    assert.include(names[1], name)
    assert.isTrue(events.some((event) => event.type === 'confirmation_requested'))
  })

  test('emits confirmation_requested and skips execute when prepareConfirmation is set', async ({
    assert,
  }) => {
    const server = await startMockOpenAiServer([
      { kind: 'tool_call', id: 'call-confirm-1', name: 'danger_op', args: { target: 'demo' } },
      { kind: 'text', text: 'should-not-run' },
    ])
    servers.push(server)

    let executed = false
    const confirmationTool: AgentTool = {
      name: 'danger_op',
      description: 'Requires confirmation.',
      parameters: {
        type: 'object',
        properties: { target: { type: 'string' } },
        required: ['target'],
      },
      prepareConfirmation: async (args) => ({ id: 'prop-1', args }),
      execute: async () => {
        executed = true
        return { content: [{ type: 'text', text: 'executed' }], details: { ok: true } }
      },
    }

    const session = await createPiAgentSession({
      model: modelConfig(server.baseUrl),
      systemPrompt: 'You are a test assistant.',
      tools: [confirmationTool],
      messages: [],
      sessionId: `confirm:${crypto.randomUUID()}`,
      initialPrompt: 'run danger_op',
      telemetry: { enabled: false },
    })

    const events: AgentEvent[] = []
    for await (const event of session.events) {
      events.push(event)
    }
    await session.completion

    assert.isFalse(executed)
    assert.equal(server.getRequestCount(), 1)
    assert.isTrue(
      events.some(
        (event) => event.type === 'confirmation_requested' && event.toolCallId === 'call-confirm-1'
      )
    )
  })

  test('terminates after tool execution when afterToolCall requests termination', async ({
    assert,
  }) => {
    const server = await startMockOpenAiServer([
      { kind: 'tool_call', id: 'call-term-1', name: 'stop_tool', args: {} },
      { kind: 'text', text: 'should-not-run' },
    ])
    servers.push(server)

    let executed = false
    const tool: AgentTool = {
      name: 'stop_tool',
      description: 'Stops the turn.',
      parameters: { type: 'object', properties: {} },
      execute: async () => {
        executed = true
        return { content: [{ type: 'text', text: 'done' }], details: { kind: 'stop' } }
      },
    }

    const session = await createPiAgentSession({
      model: modelConfig(server.baseUrl),
      systemPrompt: 'You are a test assistant.',
      tools: [tool],
      messages: [],
      sessionId: `after-tool:${crypto.randomUUID()}`,
      initialPrompt: 'run stop_tool',
      telemetry: { enabled: false },
      afterToolCall: ({ toolName }) => ({ terminate: toolName === 'stop_tool' }),
    })

    const events: AgentEvent[] = []
    for await (const event of session.events) {
      events.push(event)
    }
    await session.completion

    assert.isTrue(executed)
    assert.equal(server.getRequestCount(), 1)
    assert.isTrue(
      events.some((event) => event.type === 'tool_end' && event.toolName === 'stop_tool')
    )
  })

  test('works with an isolated PI_AGENT_HOME without extension packages', async ({ assert }) => {
    const agentHome = await mkdtemp(`${tmpdir()}/api-pi-clean-`)
    tempDirs.push(agentHome)
    process.env.PI_AGENT_HOME = agentHome
    const server = await startMockOpenAiServer([{ kind: 'text', text: 'clean-ok' }])
    servers.push(server)
    const session = await createPiAgentSession({
      model: modelConfig(server.baseUrl),
      systemPrompt: 'You are a test assistant.',
      tools: [],
      messages: [],
      sessionId: `clean:${crypto.randomUUID()}`,
      telemetry: { enabled: false },
    })
    try {
      await session.prompt('hi')
      assert.equal(server.getRequestCount(), 1)
    } finally {
      session.dispose?.()
    }
  })
})
