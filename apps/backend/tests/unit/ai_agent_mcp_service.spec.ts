import { mkdir, rm, truncate, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

import { test } from '@japa/runner'

import {
  createAiAgentMcpSavedOutputTool,
  MAX_SAVED_OUTPUT_READ_BYTES,
} from '#ai/agent/mcp/mcp_protocol_tools'
import { redactMcpCallResult } from '#ai/agent/mcp/mcp_result_content'
import { getPiAgentPath } from '#ai/agent/pi/paths'
import { assertAiAgentMcpConfiguration } from '#services/ai_agent_mcp_configuration_service'
import {
  createConfiguredMcpAgentTools,
  normalizeAiAgentMcpTool,
  resolveAiAgentMcpToolExecutionMode,
  toAiAgentMcpLlmContent,
  validateAiAgentMcpArguments,
} from '#services/ai_agent_mcp_service'

test.group('AI agent MCP tool support', () => {
  test('uses the read-only hint exclusively to determine direct execution', ({ assert }) => {
    assert.equal(resolveAiAgentMcpToolExecutionMode(true), 'direct')
    assert.equal(resolveAiAgentMcpToolExecutionMode(false), 'confirm')
  })

  test('accepts Pi transport settings beyond the former application limits', ({ assert }) => {
    const http = assertAiAgentMcpConfiguration({
      type: 'http',
      url: `https://mcp.example/${'x'.repeat(3_000)}`,
      reconnect: { initialDelayMs: 30_001, maxDelayMs: 120_001, maxRetries: 21 },
      maxMessageBytes: 2_147_483_648,
    })
    assert.equal(http.type, 'http')

    const stdio = assertAiAgentMcpConfiguration({
      type: 'stdio',
      command: 'node',
      args: [],
      maxStderrBytes: 1_048_577,
      closeTimeoutMs: 60_001,
    })
    assert.equal(stdio.type, 'stdio')
  })

  test('preserves full tool metadata and descriptions', ({ assert }) => {
    const description = 'description '.repeat(300)
    const outputSchema = { type: 'object', properties: { count: { type: 'integer' } } }
    const tool = normalizeAiAgentMcpTool({
      name: 'inspect_records',
      title: 'Inspect records',
      description,
      inputSchema: { properties: { query: { type: 'string' } } },
      outputSchema,
      annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
      execution: { taskSupport: 'optional' },
      _meta: { vendor: { revision: 3 } },
    })

    assert.equal(tool.description, description)
    assert.deepEqual(tool.outputSchema, outputSchema)
    assert.deepEqual(tool.annotations, {
      readOnlyHint: true,
      idempotentHint: true,
      openWorldHint: false,
    })
    assert.deepEqual(tool.execution, { taskSupport: 'optional' })
    assert.deepEqual(tool.meta, { vendor: { revision: 3 } })
  })

  test('validates complete JSON Schema keywords and permits omitted object type', ({ assert }) => {
    const tool = normalizeAiAgentMcpTool({
      name: 'advanced_input',
      inputSchema: {
        $schema: 'https://json-schema.org/draft/2020-12/schema',
        properties: { code: { type: 'string', minLength: 3 } },
        required: ['code'],
        allOf: [{ properties: { code: { pattern: '^A' } } }],
        additionalProperties: false,
      },
    })

    assert.deepEqual(validateAiAgentMcpArguments(tool, { code: 'ABC' }), { code: 'ABC' })
    assert.throws(() => validateAiAgentMcpArguments(tool, { code: 'abc' }))
    assert.throws(() => validateAiAgentMcpArguments(tool, { code: 'ABC', extra: true }))
  })

  test('passes full structured and long text output while redacting secrets', async ({
    assert,
  }) => {
    const text = 'x'.repeat(25_000)
    const content = await toAiAgentMcpLlmContent('records', {
      content: [{ type: 'text', text: `${text} token=secret-value` }],
      structuredContent: { count: 1, apiKey: 'secret-value' },
      isError: false,
    })
    const serialized = JSON.stringify(content)
    const structuredResult = content.find(
      (item) => item.type === 'text' && item.text.startsWith('Structured result:')
    )

    assert.include(serialized, text)
    assert.include(serialized, 'Structured result')
    assert.isDefined(structuredResult)
    if (structuredResult?.type === 'text') {
      assert.deepEqual(JSON.parse(structuredResult.text.slice('Structured result:\n'.length)), {
        count: 1,
        apiKey: '[redacted]',
      })
    }
    assert.notInclude(serialized, 'secret-value')
  })

  test('preserves raw base64 payloads without regex-scanning them while redacting metadata', ({
    assert,
  }) => {
    const fakeBase64 = 'token=not_a_real_secret_just_binary_payload'
    const redacted = redactMcpCallResult({
      content: [
        { type: 'image', data: fakeBase64, mimeType: 'image/png' },
        {
          type: 'resource',
          resource: {
            uri: 'https://example.com/file?token=secret-uri',
            blob: fakeBase64,
            mimeType: 'application/octet-stream',
          },
        },
        { type: 'text', text: 'apiKey=should-be-redacted' },
      ],
      structuredContent: { secret: 'hide-me' },
    })
    assert.equal((redacted.content[0] as { data: string }).data, fakeBase64)
    assert.equal(
      (redacted.content[1] as { resource: { blob: string; uri: string } }).resource.blob,
      fakeBase64
    )
    assert.notInclude(
      (redacted.content[1] as { resource: { uri: string } }).resource.uri,
      'secret-uri'
    )
    assert.notInclude((redacted.content[2] as { text: string }).text, 'should-be-redacted')
    assert.deepEqual(redacted.structuredContent, { secret: '[redacted]' })
  })

  test('isolates failing MCP servers instead of throwing during tool loading', async ({
    assert,
  }) => {
    const tools = await createConfiguredMcpAgentTools(
      [
        {
          id: 'broken-server',
          name: 'broken',
          enabled: true,
          updatedAt: new Date().toISOString(),
          transport: 'stdio',
          command: 'nonexistent-mcp-binary-for-unit-test',
          args: [],
        },
      ],
      {
        userId: 1,
        conversationId: 999_999_991,
        agentRunId: 'test-run',
      }
    )
    // Only the saved output helper tool should be returned; broken server must not throw.
    assert.isTrue(tools.some((tool) => tool.name.includes('read_saved_output')))
  })

  test('rejects oversized saved MCP output files', async ({ assert, cleanup }) => {
    const conversationId = 999_999_992
    const dir = getPiAgentPath('mcp', 'outputs', String(conversationId))
    await mkdir(dir, { recursive: true })
    cleanup(() => rm(dir, { recursive: true, force: true }))
    const outputUuid = '11111111-1111-4111-8111-111111111111'
    const filePath = join(dir, `${outputUuid}.txt`)
    await writeFile(filePath, '')
    await truncate(filePath, MAX_SAVED_OUTPUT_READ_BYTES + 1)

    const tool = createAiAgentMcpSavedOutputTool({
      userId: 1,
      conversationId,
      agentRunId: 'test-run',
    })
    const result = await tool.execute('call-1', { outputId: `mcp-output://${outputUuid}.txt` })
    assert.equal((result.details as { kind?: string }).kind, 'action_error')
    assert.include((result.content[0] as { text: string }).text, '读取上限')
  })
})
