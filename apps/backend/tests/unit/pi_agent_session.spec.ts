import { getEventListeners } from 'node:events'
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
import { streamAiAgentTurnEvents } from '#ai/chat/ai_chat_sse_adapter'
import env from '#start/env'

type ToolCall = { id: string; name: string; args: Record<string, unknown> }

type MockReply =
  | { kind: 'failure' }
  | { kind: 'batch'; calls: ToolCall[] }
  | { kind: 'busy' }
  | { kind: 'text'; text: string; truncated?: boolean }
  | ({ kind: 'tool_call' } & ToolCall)

function writeSseReply(res: import('node:http').ServerResponse, reply: MockReply) {
  if (reply.kind === 'failure') {
    res.writeHead(400, { 'content-type': 'application/json' })
    res.end(JSON.stringify({ error: { message: 'Invalid request' } }))
    return
  }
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
      `data: ${JSON.stringify({ choices: [{ index: 0, delta: {}, finish_reason: reply.truncated ? 'length' : 'stop' }] })}\n\n`
    )
  } else {
    res.write(
      `data: ${JSON.stringify({
        choices: [
          {
            index: 0,
            delta: {
              role: 'assistant',
              tool_calls: (reply.kind === 'batch' ? reply.calls : [reply]).map((call, index) => ({
                index,
                id: call.id,
                type: 'function',
                function: { name: call.name, arguments: JSON.stringify(call.args) },
              })),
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
    reasoningLevel: 'off' as const,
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
    assert.equal(events.at(-1)?.type, 'agent_settled')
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

  test('falls back to recent turns without persisting an incomplete summary or dropping history', async ({
    assert,
  }) => {
    const server = await startMockOpenAiServer([
      { kind: 'text', text: 'partial checkpoint', truncated: true },
      { kind: 'text', text: 'answered' },
      { kind: 'text', text: 'partial checkpoint', truncated: true },
    ])
    servers.push(server)
    const session = await createPiAgentSession({
      model: { ...modelConfig(server.baseUrl), contextWindow: 4096, maxTokens: 1024 },
      tools: [],
      systemPrompt: 'retain-policy',
      sessionId: crypto.randomUUID(),
      messages: [
        { role: 'user', id: 1, content: 'old-detail '.repeat(1500) },
        { role: 'assistant', id: 2, content: 'ok' },
        { role: 'user', id: 7, content: 'middle '.repeat(200) },
        { role: 'assistant', id: 8, content: 'ack' },
        { role: 'user', id: 3, content: 'recent detail' },
        { role: 'assistant', id: 4, content: 'ack' },
      ],
      initialPrompt: 'current request',
      initialPromptMessageId: 5,
      summary: { enabled: true, keepRecentTokens: 256 },
    })
    await session.completion
    const request = server.requests[1]!
    assert.include(request, 'retain-policy')
    assert.include(request, 'current request')
    assert.include(request, 'recent detail')
    assert.notInclude(request, 'old-detail')
    assert.notInclude(request, 'partial checkpoint')
    const state = session.getSessionState()
    assert.isUndefined(state.summary)
    assert.include(JSON.stringify(state.messages), 'old-detail')
    assert.include(JSON.stringify(state.messages), 'answered')
  })

  test('reserves Pi output headroom when there is no viable compaction boundary', async ({
    assert,
  }) => {
    const server = await startMockOpenAiServer([{ kind: 'text', text: 'answered' }])
    servers.push(server)
    const session = await createPiAgentSession({
      model: { ...modelConfig(server.baseUrl), contextWindow: 8192, maxTokens: 2048 },
      tools: [],
      systemPrompt: 'policy',
      sessionId: crypto.randomUUID(),
      messages: [
        { role: 'user', id: 1, content: 'old-detail '.repeat(2100) },
        { role: 'assistant', id: 2, content: 'ok' },
      ],
      initialPrompt: 'current request',
      initialPromptMessageId: 3,
      summary: { enabled: true, keepRecentTokens: 256 },
    })
    await session.completion
    assert.include(server.requests[0]!, 'current request')
    assert.notInclude(server.requests[0]!, 'old-detail')
    assert.include(JSON.stringify(session.getSessionState().messages), 'old-detail')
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
      session.dispose()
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
      telemetry: { enabled: true, agentRunId: 'test-run' },
    })

    try {
      await session.prompt('turn 1')
      await session.prompt('turn 2')
      session.dispose()
      const events = await Array.fromAsync(session.events)
      assert.equal(
        events
          .filter((event) => event.type === 'text_delta')
          .map((event) => event.delta)
          .join(''),
        'first-turnsecond-turn'
      )
      assert.lengthOf(
        events.filter((event) => event.type === 'agent_settled'),
        2
      )
      const traces = await session.traceStore!.findTraces({ limit: 5 })
      assert.lengthOf(traces.traces, 2)
      for (const trace of traces.traces) {
        assert.sameMembers(
          trace.spans.map((span) => span.name),
          ['api-starter.ai.agent_run', 'api-starter.ai.model_call']
        )
        const generation = trace.spans.find((span) => span.name === 'api-starter.ai.model_call')
        assert.equal(generation?.attributes.model, 'mock-model')
        const root = trace.spans.find((span) => span.name === 'api-starter.ai.agent_run')
        assert.equal(root?.attributes['app.ai.agent_run_id'], 'test-run')
      }
      const state = session.getSessionState()
      const userCount = state.messages.filter((message) => message.role === 'user').length
      const assistantCount = state.messages.filter((message) => message.role === 'assistant').length

      assert.equal(server.getRequestCount(), 2)
      assert.equal(userCount, 2)
      assert.equal(assistantCount, 2)
    } finally {
      session.dispose()
      session.dispose()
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

  test('streams a single confirmation between running and done without executing the tool', async ({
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

    const frames = []
    for await (const event of streamAiAgentTurnEvents(session, new AbortController().signal)) {
      if (event.source === 'frame') frames.push(event.value)
    }
    await session.completion
    assert.isFalse(executed)
    assert.equal(server.getRequestCount(), 1)
    assert.deepEqual(
      frames.map((frame) => frame.event),
      ['agent_status', 'agent_confirmation', 'agent_status']
    )
    assert.deepInclude(frames[0]!.data, { callId: 'call-confirm-1', state: 'running' })
    assert.deepInclude(frames[1]!.data, { id: 'prop-1' })
    assert.deepInclude(frames[2]!.data, { callId: 'call-confirm-1', state: 'done' })
  })

  test('does not start a cancelled run', async ({ assert }) => {
    const server = await startMockOpenAiServer([])
    servers.push(server)
    await assert.rejects(
      () =>
        createPiAgentSession({
          model: modelConfig(server.baseUrl),
          systemPrompt: 'Test',
          tools: [],
          messages: [],
          sessionId: crypto.randomUUID(),
          initialPrompt: 'run',
          signal: AbortSignal.abort(),
        }),
      /abort/i
    )
    assert.equal(server.getRequestCount(), 0)
  })

  for (const reason of ['error', 'aborted'] as const) {
    test(`ends a Pi run after ${reason}`, async ({ assert }) => {
      const controller = new AbortController()
      const server = await startMockOpenAiServer([{ kind: 'failure' }], async () => {
        if (reason === 'aborted') controller.abort()
      })
      servers.push(server)
      const session = await createPiAgentSession({
        model: modelConfig(server.baseUrl),
        systemPrompt: 'Test',
        tools: [],
        messages: [],
        sessionId: crypto.randomUUID(),
        initialPrompt: 'run',
        signal: controller.signal,
      })
      const events = await Array.fromAsync(session.events)
      await session.completion
      assert.isEmpty(getEventListeners(controller.signal, 'abort'))
      assert.equal(server.getRequestCount(), 1)
      assert.isTrue(
        events.some((event) => event.type === 'message_end' && event.message.stopReason === reason)
      )
      assert.equal(events.at(-1)?.type, 'agent_settled')
    })
  }

  for (const scenario of ['all terminal', 'mixed', 'queued', 'recoverable'] as const) {
    test(`handles ${scenario} tool results in the Pi loop`, async ({ assert }) => {
      const read = { id: 'read-id', name: 'read_record', args: {} }
      const change = { id: 'change-id', name: 'change_record', args: {} }
      const calls = scenario === 'recoverable' ? [read] : [change, read]
      const server = await startMockOpenAiServer(
        [
          { kind: 'batch', calls },
          { kind: 'text', text: 'continued' },
        ],
        async () => {
          if (scenario === 'queued') await session.control.followUp('next', 42)
        }
      )
      servers.push(server)
      const denied = scenario === 'all terminal' || scenario === 'queued'
      const tools: AgentTool[] = [
        {
          name: change.name,
          description: 'Change a record',
          parameters: { type: 'object' },
          prepareConfirmation: async () => ({ id: 'proposal' }),
          execute: async () => assert.fail('must wait for confirmation'),
        },
        {
          name: read.name,
          description: 'Read a record',
          parameters: { type: 'object' },
          execute: async () => ({
            content: [],
            details: { kind: 'query_error', code: denied ? 'permission_denied' : 'failed' },
          }),
        },
      ]
      const session = await createPiAgentSession({
        model: modelConfig(server.baseUrl),
        systemPrompt: 'Test',
        tools,
        messages: [],
        sessionId: crypto.randomUUID(),
        initialPrompt: 'run',
      })
      const events = await Array.fromAsync(session.events)
      await session.completion
      assert.equal(server.getRequestCount(), scenario === 'all terminal' ? 1 : 2)
      assert.lengthOf(
        events.filter((event) => event.type === 'confirmation_requested'),
        calls.length - 1
      )
      const results = events.filter((event) => event.type === 'tool_execution_end')
      assert.lengthOf(results, calls.length)
      assert.isTrue(results.every((event) => !event.isError))
      if (scenario === 'queued') assert.include(server.requests[1]!, 'next')
    })
  }

  test('stops after a permission denial using native tool termination', async ({ assert }) => {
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
        return {
          content: [{ type: 'text', text: 'done' }],
          details: { kind: 'action_error', code: 'permission_denied' },
        }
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
    })

    const events: AgentEvent[] = []
    for await (const event of session.events) {
      events.push(event)
    }
    await session.completion

    assert.isTrue(executed)
    assert.equal(server.getRequestCount(), 1)
    assert.isTrue(
      events.some((event) => event.type === 'tool_execution_end' && event.toolName === 'stop_tool')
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
      session.dispose()
    }
  })
})
