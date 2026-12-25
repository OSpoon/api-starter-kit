import { test } from '@japa/runner'

import { createRequestContextSectionPreparer } from '#ai/agent/pi/engine'
import type { PiAgentMessage } from '#ai/agent/pi/types'

test.group('Pi context preparation', () => {
  test('refreshes runtime context without changing the conversation transcript', async ({
    assert,
  }) => {
    let refreshCount = 0
    const prepareRequest = createRequestContextSectionPreparer({
      initialValue: 'initial context',
      refresh: async () => `refreshed context ${++refreshCount}`,
    })
    const context: { messages: PiAgentMessage[] } = {
      messages: [
        {
          role: 'system',
          content: 'System policy',
          sections: { runtime_context: 'stale context' },
          timestamp: 0,
        },
        { role: 'user', content: 'Current request', timestamp: 1 },
        {
          role: 'toolResult',
          toolCallId: 'call-1',
          toolName: 'read_profile',
          content: [{ type: 'text', text: 'Tool result' }],
          details: {},
          isError: false,
          timestamp: 2,
        },
      ],
    }
    const request = (requestContext: typeof context) => ({
      context: requestContext,
      model: {} as never,
      thinkingLevel: 'off' as const,
    })
    const getRuntimeContext = (value: typeof context | undefined) => {
      const systemMessage = value?.messages.find((message) => message.role === 'system')
      return systemMessage?.role === 'system' ? systemMessage.sections?.runtime_context : undefined
    }

    const first = await prepareRequest(request(context))
    assert.equal(refreshCount, 0)
    assert.equal(getRuntimeContext(first?.context), 'initial context')
    assert.deepEqual(first?.context?.messages.slice(1), context.messages.slice(1))

    const second = await prepareRequest(request(first?.context ?? context))
    assert.equal(refreshCount, 1)
    assert.equal(getRuntimeContext(second?.context), 'refreshed context 1')
    assert.deepEqual(second?.context?.messages.slice(1), context.messages.slice(1))

    const third = await prepareRequest(request(second?.context ?? context))
    assert.equal(refreshCount, 2)
    assert.equal(getRuntimeContext(third?.context), 'refreshed context 2')
    assert.equal(getRuntimeContext(context), 'stale context')
  })
})
