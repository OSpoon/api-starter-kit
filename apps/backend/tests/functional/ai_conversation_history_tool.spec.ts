import crypto from 'node:crypto'

import testUtils from '@adonisjs/core/services/test_utils'
import { test } from '@japa/runner'

import { createAiAgentToolSupport } from '#ai/registry/ai_agent_tool_helpers'
import { createSearchConversationHistoryTool } from '#ai/tools/search_conversation_history'
import AiChatConversation from '#models/ai_chat_conversation'
import AiChatMessage from '#models/ai_chat_message'
import User from '#models/user'
import { generateInitialPassword } from '#security/user_credentials'

test.group('AI conversation history search tool', (group) => {
  group.each.setup(() => testUtils.db().wrapInGlobalTransaction())

  async function seedConversation() {
    const [owner, other] = await User.createMany(
      ['owner', 'other'].map((name) => ({
        fullName: name,
        email: `${name}-${crypto.randomUUID()}@example.com`,
        password: generateInitialPassword(),
      }))
    )
    const conversation = await AiChatConversation.create({
      userId: owner!.id,
      title: 'Long thread',
      contextSummary: 'Summary',
    })
    const m1 = await AiChatMessage.create({
      conversationId: conversation.id,
      role: 'user',
      content: '订单号 ORD-2026-001，筛选华东区，折扣 10%_off。',
    })
    const m2 = await AiChatMessage.create({
      conversationId: conversation.id,
      role: 'assistant',
      content: `已记录，Authorization: Bearer secret-token-123。${'长内容'.repeat(300)}`,
    })
    const m3 = await AiChatMessage.create({
      conversationId: conversation.id,
      role: 'user',
      content: '这是摘要边界之后的最新消息 ORD-2026-999。',
    })
    conversation.contextSummaryMessageId = m2.id
    await conversation.save()
    return { owner: owner!, other: other!, conversation, m1, m2, m3 }
  }

  test('searches compacted history for the owner, escapes LIKE wildcards, and paginates', async ({
    assert,
  }) => {
    const { owner, conversation, m1, m2 } = await seedConversation()
    const context = { userId: owner.id, conversationId: conversation.id, agentRunId: 'run-1' }
    const tool = createSearchConversationHistoryTool(context, createAiAgentToolSupport(context))

    const found = await tool.execute('call-1', { query: '10%_off', limit: 5 })
    const foundData = found.details as {
      hasSummary: boolean
      summaryBoundaryId: number | null
      matches: Array<{ id: number; snippet: string }>
      nextBeforeMessageId: number | null
    }
    assert.isTrue(foundData.hasSummary)
    assert.equal(foundData.summaryBoundaryId, m2.id)
    assert.deepEqual(
      foundData.matches.map((m) => m.id),
      [m1.id]
    )
    assert.include(foundData.matches[0]!.snippet, 'ORD-2026-001')

    const wildcard = await tool.execute('call-2', { query: '%', limit: 5 })
    const wildcardData = wildcard.details as { matches: Array<{ id: number }> }
    assert.deepEqual(
      wildcardData.matches.map((m) => m.id),
      [m1.id]
    )

    const page1 = await tool.execute('call-3', { limit: 1 })
    const page1Data = page1.details as {
      matches: Array<{ id: number; snippet: string }>
      nextBeforeMessageId: number | null
    }
    assert.deepEqual(
      page1Data.matches.map((m) => m.id),
      [m2.id]
    )
    assert.equal(page1Data.nextBeforeMessageId, m2.id)
    assert.notInclude(page1Data.matches[0]!.snippet, 'secret-token-123')
    assert.include(page1Data.matches[0]!.snippet, '[redacted]')
    assert.isAtMost(page1Data.matches[0]!.snippet.length, 602)

    const page2 = await tool.execute('call-4', { beforeMessageId: m2.id, limit: 1 })
    const page2Data = page2.details as { matches: Array<{ id: number }> }
    assert.deepEqual(
      page2Data.matches.map((m) => m.id),
      [m1.id]
    )
  })

  test('denies access to another user conversation', async ({ assert }) => {
    const { other, conversation } = await seedConversation()
    const context = { userId: other.id, conversationId: conversation.id, agentRunId: 'run-2' }
    const tool = createSearchConversationHistoryTool(context, createAiAgentToolSupport(context))

    const result = await tool.execute('call-1', { limit: 5 })
    const details = result.details as { kind: string; message?: string }
    assert.equal(details.kind, 'action_error')
    assert.include(details.message ?? '', '无法读取当前会话的历史消息')
  })
})
