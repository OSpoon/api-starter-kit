import { execFile } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { promisify } from 'node:util'

import { test } from '@japa/runner'

import type { AgentEvent, AgentTool } from '#ai/agent'
import { createPiAgentSession } from '#ai/agent/pi'
import {
  AiAgentPiExtensionPackageNotFoundError,
  AiAgentPiExtensionPackageOperationError,
  installAiAgentPiExtensionPackage,
  listAiAgentPiExtensionPackages,
  removeAiAgentPiExtensionPackage,
} from '#services/ai_agent_pi_extension_service'
import env from '#start/env'

const execFileAsync = promisify(execFile)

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
  let requestCount = 0
  const server: Server = createServer((req, res) => {
    req.resume()
    req.on('end', () => {
      requestCount += 1
      const reply = replies[index++] ?? { kind: 'text', text: `reply-${requestCount}` }
      writeSseReply(res, reply)
    })
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  const { port } = server.address() as AddressInfo
  return {
    baseUrl: `http://127.0.0.1:${port}/v1`,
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

  test('preserves error detail in AiAgentPiExtensionPackageOperationError and rejects missing package', async ({
    assert,
  }) => {
    const error = new AiAgentPiExtensionPackageOperationError('install', new Error('registry 404'))
    assert.include(error.message, 'registry 404')
    assert.equal(error.status, 502)

    const agentHome = await mkdtemp(join(tmpdir(), 'api-pi-ext-test-'))
    tempDirs.push(agentHome)
    process.env.PI_AGENT_HOME = agentHome

    await assert.rejects(
      () => removeAiAgentPiExtensionPackage('npm:@scope/missing@1.0.0'),
      AiAgentPiExtensionPackageNotFoundError
    )
  })

  test('installs, lists, and removes a pinned extension package via DefaultPackageManager', async ({
    assert,
  }) => {
    const workDir = await mkdtemp(join(tmpdir(), 'api-pi-ext-e2e-'))
    tempDirs.push(workDir)
    const agentHome = join(workDir, 'pi-home')
    const pkgDir = join(workDir, 'package')
    const tgzPath = join(workDir, 'mock-pi-ext-1.0.0.tgz')
    await mkdir(pkgDir, { recursive: true })
    await writeFile(
      join(pkgDir, 'package.json'),
      JSON.stringify({ name: 'mock-pi-ext', version: '1.0.0', main: 'index.js' })
    )
    await writeFile(join(pkgDir, 'index.js'), 'export default function () {}\n')
    await execFileAsync('tar', ['-czf', tgzPath, '-C', workDir, 'package'])
    const tarball = await readFile(tgzPath)
    const shasum = createHash('sha1').update(tarball).digest('hex')
    const integrity = `sha512-${createHash('sha512').update(tarball).digest('base64')}`

    const registry: Server = createServer((req, res) => {
      if (req.url === '/mock-pi-ext-1.0.0.tgz') {
        res.writeHead(200, { 'content-type': 'application/gzip' })
        res.end(tarball)
        return
      }
      if (req.url === '/mock-pi-ext') {
        const { port } = registry.address() as AddressInfo
        const base = `http://127.0.0.1:${port}`
        res.writeHead(200, { 'content-type': 'application/json' })
        res.end(
          JSON.stringify({
            name: 'mock-pi-ext',
            'dist-tags': { latest: '1.0.0' },
            versions: {
              '1.0.0': {
                name: 'mock-pi-ext',
                version: '1.0.0',
                main: 'index.js',
                dist: { tarball: `${base}/mock-pi-ext-1.0.0.tgz`, shasum, integrity },
              },
            },
          })
        )
        return
      }
      res.writeHead(404)
      res.end()
    })
    await new Promise<void>((resolve) => registry.listen(0, '127.0.0.1', resolve))
    servers.push({
      close: () =>
        new Promise<void>((resolve, reject) => registry.close((e) => (e ? reject(e) : resolve()))),
    })

    const { port } = registry.address() as AddressInfo
    const previousRegistry = process.env.npm_config_registry
    process.env.PI_AGENT_HOME = agentHome
    process.env.npm_config_registry = `http://127.0.0.1:${port}`
    try {
      const source = 'npm:mock-pi-ext@1.0.0'
      const installed = await installAiAgentPiExtensionPackage(source)
      assert.equal(installed.source, source)

      const listedAfterInstall = await listAiAgentPiExtensionPackages(1, 20)
      assert.lengthOf(listedAfterInstall.items, 1)
      assert.equal(listedAfterInstall.items[0]?.source, source)
      assert.isTrue(listedAfterInstall.items[0]?.installed)
      assert.equal(listedAfterInstall.items[0]?.installedVersion, '1.0.0')

      await removeAiAgentPiExtensionPackage(source)
      const listedAfterRemove = await listAiAgentPiExtensionPackages(1, 20)
      assert.lengthOf(listedAfterRemove.items, 0)
    } finally {
      if (previousRegistry === undefined) delete process.env.npm_config_registry
      else process.env.npm_config_registry = previousRegistry
    }
  })
})
