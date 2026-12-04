import { test } from '@japa/runner'

import { assertAiAgentMcpConfiguration } from '#services/ai_agent_mcp_configuration_service'
import {
  normalizeAiAgentMcpTool,
  resolveAiAgentMcpToolExecutionMode,
  toAiAgentMcpLlmContent,
  validateAiAgentMcpArguments,
} from '#services/ai_agent_mcp_service'

test.group('AI agent MCP tool support', () => {
  test('uses the read-only hint as the default and never enables direct execution for other tools', ({
    assert,
  }) => {
    assert.equal(resolveAiAgentMcpToolExecutionMode(true), 'direct')
    assert.equal(resolveAiAgentMcpToolExecutionMode(true, 'confirm'), 'confirm')
    assert.equal(resolveAiAgentMcpToolExecutionMode(false), 'confirm')
    assert.equal(resolveAiAgentMcpToolExecutionMode(false, 'direct'), 'direct')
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
})
