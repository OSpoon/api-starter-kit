import { getEventListeners } from 'node:events'

import type { McpClient, Tool as McpTool } from '@earendil-works/pi-mcp'
import { test } from '@japa/runner'

import {
  acquireAiAgentMcpClient,
  closeAllAiAgentMcpClients,
  invalidateAiAgentMcpClient,
} from '#ai/agent/mcp/mcp_client'
import type { AiAgentMcpServer } from '#services/ai_agent_mcp_configuration_service'

function createFakeMcpClient(initialTools: McpTool[]) {
  let tools = initialTools
  let listToolsCalls = 0
  let closed = false
  const notificationListeners = new Map<string, Array<(params: unknown) => void>>()
  const closeListeners: Array<() => void> = []

  const client = {
    get connectionState() {
      return closed ? 'closed' : 'connected'
    },
    async listTools() {
      listToolsCalls += 1
      return tools
    },
    onNotification(method: string, listener: (params: unknown) => void) {
      const list = notificationListeners.get(method) ?? []
      list.push(listener)
      notificationListeners.set(method, list)
      return () => undefined
    },
    onClose(listener: () => void) {
      closeListeners.push(listener)
      return () => undefined
    },
    async close() {
      if (closed) return
      closed = true
      for (const listener of closeListeners) listener()
    },
  } as unknown as McpClient

  return {
    client,
    getListToolsCalls: () => listToolsCalls,
    isClosed: () => closed,
    setTools: (next: McpTool[]) => {
      tools = next
    },
    emitNotification: (method: string, params?: unknown) => {
      for (const listener of notificationListeners.get(method) ?? []) listener(params)
    },
  }
}

function makeServer(overrides: Partial<AiAgentMcpServer> = {}): AiAgentMcpServer {
  return {
    id: 'server-pool-test',
    name: 'pool-test',
    transport: 'http',
    url: 'http://127.0.0.1:9999/mcp',
    enabled: true,
    updatedAt: new Date().toISOString(),
    ...overrides,
  }
}

test.group('AI agent MCP client pool', (group) => {
  group.each.teardown(async () => {
    await closeAllAiAgentMcpClients()
  })

  test('reuses a pooled client and invalidates cached tools on tools/list_changed', async ({
    assert,
  }) => {
    let connectCalls = 0
    const fake = createFakeMcpClient([
      { name: 'tool_a', description: 'A', inputSchema: { type: 'object' } },
    ])
    const connector = async () => {
      connectCalls += 1
      return fake.client
    }
    const server = makeServer()

    const first = await acquireAiAgentMcpClient(server, undefined, connector)
    const second = await acquireAiAgentMcpClient(server, undefined, connector)
    assert.equal(connectCalls, 1)
    assert.strictEqual(first.client, second.client)

    const tools1 = await first.listTools()
    const tools2 = await second.listTools()
    assert.equal(fake.getListToolsCalls(), 1)
    assert.deepEqual(
      tools1.map((t) => t.name),
      ['tool_a']
    )
    assert.deepEqual(
      tools2.map((t) => t.name),
      ['tool_a']
    )

    fake.setTools([{ name: 'tool_b', description: 'B', inputSchema: { type: 'object' } }])
    fake.emitNotification('notifications/tools/list_changed')

    const tools3 = await second.listTools()
    assert.equal(fake.getListToolsCalls(), 2)
    assert.deepEqual(
      tools3.map((t) => t.name),
      ['tool_b']
    )
  })

  test('shares a single replacement when callers reconnect concurrently', async ({ assert }) => {
    const server = makeServer()
    let calls = 0
    const connector = async () => {
      calls++
      return createFakeMcpClient([]).client
    }
    await acquireAiAgentMcpClient(server, undefined, connector)
    const changed = { ...server, url: 'http://127.0.0.1:8888/mcp' }
    const [a, b] = await Promise.all([
      acquireAiAgentMcpClient(changed, undefined, connector),
      acquireAiAgentMcpClient(changed, undefined, connector),
    ])
    assert.strictEqual(a.client, b.client)
    assert.equal(calls, 2)
  })

  test('does not overwrite a newer configuration while closing the previous client', async ({
    assert,
  }) => {
    const server = makeServer()
    const connector = async () => createFakeMcpClient([]).client
    await acquireAiAgentMcpClient(server, undefined, connector)
    const stale = { ...server, url: 'http://127.0.0.1:8888/mcp' }
    const latest = { ...server, url: 'http://127.0.0.1:7777/mcp' }
    const [, second] = await Promise.all([
      assert.rejects(
        () => acquireAiAgentMcpClient(stale, undefined, connector),
        /configuration changed/
      ),
      acquireAiAgentMcpClient(latest, undefined, connector),
    ])
    const reused = await acquireAiAgentMcpClient(latest, undefined, connector)
    assert.strictEqual(reused.client, second.client)
  })

  test('reconnects when configuration changes or client is invalidated', async ({ assert }) => {
    const fakes = [createFakeMcpClient([]), createFakeMcpClient([]), createFakeMcpClient([])]
    let index = 0
    const connector = async () => fakes[index++]!.client

    const server = makeServer({ id: 'server-reconnect' })
    await acquireAiAgentMcpClient(server, undefined, connector)
    assert.equal(index, 1)

    await acquireAiAgentMcpClient(
      makeServer({ id: 'server-reconnect', url: 'http://127.0.0.1:8888/mcp' }),
      undefined,
      connector
    )
    assert.equal(index, 2)
    assert.isTrue(fakes[0]!.isClosed())

    await invalidateAiAgentMcpClient('server-reconnect')
    assert.isTrue(fakes[1]!.isClosed())

    await acquireAiAgentMcpClient(server, undefined, connector)
    assert.equal(index, 3)
  })

  test('cancels one waiter without closing a shared connection', async ({ assert }) => {
    const fake = createFakeMcpClient([])
    const connecting = Promise.withResolvers<McpClient>()
    const connector = async () => connecting.promise
    const controller = new AbortController()
    const cancelled = acquireAiAgentMcpClient(makeServer(), controller.signal, connector)
    const other = acquireAiAgentMcpClient(makeServer(), undefined, connector)
    const rejection = assert.rejects(() => cancelled, /cancelled/)
    controller.abort(new Error('cancelled'))
    await rejection
    assert.isEmpty(getEventListeners(controller.signal, 'abort'))
    connecting.resolve(fake.client)
    const acquired = await other
    assert.strictEqual(acquired.client, fake.client)
    assert.isFalse(fake.isClosed())
  })

  test('aborts initialization when its last waiter cancels and permits retry', async ({
    assert,
  }) => {
    let connectionSignal: AbortSignal | undefined
    const connector = async (_configuration: unknown, signal?: AbortSignal) => {
      connectionSignal = signal
      return new Promise<McpClient>((_resolve, reject) => {
        signal!.addEventListener('abort', () => reject(signal!.reason), { once: true })
      })
    }
    const controller = new AbortController()
    const cancelled = acquireAiAgentMcpClient(makeServer(), controller.signal, connector)
    const rejection = assert.rejects(() => cancelled, /cancelled/)
    controller.abort(new Error('cancelled'))
    await rejection
    assert.isTrue(connectionSignal?.aborted)
    assert.isEmpty(getEventListeners(controller.signal, 'abort'))
    const fake = createFakeMcpClient([])
    const acquired = await acquireAiAgentMcpClient(makeServer(), undefined, async () => fake.client)
    assert.strictEqual(acquired.client, fake.client)
  })

  test('closes a late connection invalidated during initialization', async ({ assert }) => {
    const fake = createFakeMcpClient([])
    const connecting = Promise.withResolvers<McpClient>()
    const pending = acquireAiAgentMcpClient(makeServer(), undefined, async () => connecting.promise)
    const rejection = assert.rejects(() => pending, /invalidated/)
    const closing = closeAllAiAgentMcpClients()
    connecting.resolve(fake.client)
    await Promise.all([rejection, closing])
    assert.isTrue(fake.isClosed())
  })

  test('removes failed initializations so the next request can reconnect', async ({ assert }) => {
    await assert.rejects(
      () =>
        acquireAiAgentMcpClient(makeServer(), undefined, async () => {
          throw new Error('failed')
        }),
      /failed/
    )
    const fake = createFakeMcpClient([])
    const acquired = await acquireAiAgentMcpClient(makeServer(), undefined, async () => fake.client)
    assert.strictEqual(acquired.client, fake.client)
  })
})
