import { test } from '@japa/runner'

import { createAiChatConversationTitle } from '#ai/chat/ai_chat_conversation_title'

test.group('AI chat conversation titles', () => {
  test('builds a bounded title from the first message text', ({ assert }) => {
    assert.equal(
      createAiChatConversationTitle('  查一下现在的\n磁盘空间  '),
      '查一下现在的 磁盘空间'
    )
    assert.equal(createAiChatConversationTitle('a'.repeat(80)), `${'a'.repeat(57)}...`)
    assert.equal(createAiChatConversationTitle('  '), 'New chat')
  })
})
