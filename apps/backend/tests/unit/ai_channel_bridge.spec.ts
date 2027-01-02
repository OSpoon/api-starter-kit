import { test } from '@japa/runner'

import { AiChannelBridge, getAssistantContentFromDoneEvent } from '#channels/ai_channel_bridge'
import type { ChannelAdapter } from '#channels/channel_types'

test.group('AI channel bridge', () => {
  test('reads the persisted final assistant response from a done event', ({ assert }) => {
    assert.equal(
      getAssistantContentFromDoneEvent({ message: { content: '磁盘可用空间为 20 GiB。' } }),
      '磁盘可用空间为 20 GiB。'
    )
    assert.isNull(getAssistantContentFromDoneEvent({ message: null }))
  })

  test('rejects group-chat visitor messages without invoking an LLM or binding flow', async ({
    assert,
  }) => {
    const adapter: ChannelAdapter = {
      channel: 'wecom',
      identityScopeId: 'test-tenant',
      async start() {},
      async stop() {},
      async send() {},
    }
    const bridge = new AiChannelBridge(adapter)

    const reply = await bridge.handleMessage({
      channel: 'wecom',
      messageId: 'msg-group-1',
      messageType: 'text',
      conversationType: 'group',
      conversationKey: 'group-chat',
      externalTenantId: 'test-tenant',
      externalUserId: 'external-user',
      content: '你好',
      receivedAt: new Date(),
    })

    assert.deepEqual(reply, {
      kind: 'text',
      content: '暂不支持群聊访客使用，请私聊机器人并绑定系统账号后使用。',
    })
  })
})
