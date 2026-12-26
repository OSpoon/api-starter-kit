import { test } from '@japa/runner'

import {
  createFinalResponseState,
  restoreAgentSessionState,
  snapshotAgentSessionState,
  upsertAgentToolResult,
} from '#ai/agent'

test.group('agent session state', () => {
  test('requires versioned Pi session messages', ({ assert }) => {
    const messages = [{ role: 'user', content: 'hello', timestamp: 1, sourceMessageId: 10 }]
    assert.deepEqual(restoreAgentSessionState(messages).messages, [])
    assert.deepEqual(restoreAgentSessionState({ version: 1, messages }).messages, messages)
  })

  test('redacts tool metadata as well as model-facing text in persisted snapshots', ({
    assert,
  }) => {
    const state = snapshotAgentSessionState(
      {
        version: 1,
        messages: [
          {
            role: 'toolResult',
            toolCallId: 'call',
            toolName: 'test',
            timestamp: 1,
            content: [],
            details: { password: 'private-value', count: 2 },
            structuredContent: { nested: { apiKey: 'private-value' } },
          },
        ],
      },
      12
    )
    assert.notInclude(JSON.stringify(state), 'private-value')
    assert.deepEqual(state.messages[0].details, { password: '[redacted]', count: 2 })
  })

  test('upserts a complete tool result and redacts sensitive output', ({ assert }) => {
    const state = upsertAgentToolResult(
      {
        version: 1,
        messages: [
          {
            role: 'toolResult',
            toolCallId: 'call-1',
            toolName: 'search_knowledge',
            content: [{ type: 'text', text: 'Waiting for confirmation.' }],
            isError: true,
            timestamp: 1,
          },
        ],
      },
      {
        assistantMessageId: 12,
        toolCallId: 'call-1',
        toolName: 'search_knowledge',
        text: JSON.stringify({ password: 'sensitive', available: 82 }),
        isError: false,
      }
    )

    assert.equal(state.messages.length, 1)
    assert.equal(state.messages[0].sourceMessageId, 12)
    assert.deepEqual(state.messages[0].content, [
      { type: 'text', text: '{"password":"[redacted]","available":82}' },
    ])

    const largeOutput = 'x'.repeat(20_010)
    const oversized = upsertAgentToolResult(null, {
      assistantMessageId: 12,
      toolCallId: 'call-2',
      toolName: 'large_result',
      text: largeOutput,
      isError: false,
    }).messages[0]
    const storedText = oversized.content[0] as { type: 'text'; text: string }
    assert.equal(storedText.text, largeOutput)
  })

  test('removes the latest user message and final draft while retaining tool results', ({
    assert,
  }) => {
    const state = createFinalResponseState(
      {
        version: 1,
        messages: [
          { role: 'user', content: 'check disk', timestamp: 1, sourceMessageId: 42 },
          {
            role: 'assistant',
            content: [{ type: 'toolCall', id: 'call-1', name: 'get_disk_info', arguments: {} }],
            timestamp: 2,
          },
          {
            role: 'toolResult',
            toolCallId: 'call-1',
            toolName: 'get_disk_info',
            content: [{ type: 'text', text: 'available: 72 GiB' }],
            isError: false,
            timestamp: 3,
          },
          {
            role: 'assistant',
            content: [{ type: 'text', text: 'Intermediate draft.' }],
            timestamp: 4,
          },
        ],
      },
      42
    )

    assert.deepEqual(
      state.messages.map((message) => message.role),
      ['assistant', 'toolResult']
    )
    assert.deepEqual(state.messages[1].content, [{ type: 'text', text: 'available: 72 GiB' }])
  })
})
