import { test } from '@japa/runner'

import { buildAiChatHistoryQuery } from '#ai/chat/turn/ai_chat_turn_context'
import {
  ensureTerminalAssistantContent,
  getTerminalToolAssistantContent,
} from '#ai/chat/turn/ai_chat_turn_service'

test.group('AI chat terminal tool response', () => {
  test('fills empty completed assistant responses but keeps confirmation waits empty', ({
    assert,
  }) => {
    assert.equal(ensureTerminalAssistantContent('', false), '本次回复未能完成，请稍后重试。')
    assert.equal(ensureTerminalAssistantContent('', true), '')
    assert.equal(ensureTerminalAssistantContent('已完成。', false), '已完成。')
  })

  test('omits the summary boundary filter when a new conversation has no boundary yet', ({
    assert,
  }) => {
    const { sql, bindings } = buildAiChatHistoryQuery(12, undefined).toSQL()

    assert.notInclude(sql, '"id" =')
    assert.deepEqual(bindings, [12])
  })

  test('filters history after an existing summary boundary', ({ assert }) => {
    const { sql, bindings } = buildAiChatHistoryQuery(12, 34).toSQL()

    assert.include(sql, '"id" >')
    assert.deepEqual(bindings, [12, 34])
  })

  test('does not put a recoverable managed action error in the reply body', ({ assert }) => {
    assert.isNull(
      getTerminalToolAssistantContent(
        { kind: 'action_error', message: '该 API Key 已被吊销，请改用删除操作' },
        'revoke_api_key'
      )
    )
  })
})
