import type { AgentMessage } from '@earendil-works/pi-agent-core'
import { test } from '@japa/runner'

import { resolveInitialActiveToolNames } from '#ai/agent/pi/session'
import {
  extractCatalogDocumentIdsFromSessionState,
  getAiAgentMentionedSkills,
  matchesPrimaryModelConfig,
} from '#ai/runtime/ai_agent_runtime'

test.group('AI agent runtime policy', () => {
  test('resolves only explicitly mentioned enabled skills', ({ assert }) => {
    const skills = [
      { code: 'archify', name: 'Archify', description: 'Build diagrams.' },
      { code: 'review', name: 'Review', description: 'Review changes.' },
    ]

    assert.deepEqual(getAiAgentMentionedSkills('Use @review for this. @missing later.', skills), [
      skills[1],
    ])
    assert.deepEqual(getAiAgentMentionedSkills('mail me@example.com', skills), [])
  })

  test('compares baseUrl and apiKey when deciding whether to reuse primary model config', ({
    assert,
  }) => {
    const primary = {
      modelId: 'gpt-5-mini',
      baseUrl: 'https://primary.example/v1',
      apiKey: 'primary-key',
    }

    assert.isTrue(
      matchesPrimaryModelConfig(
        { model: 'gpt-5-mini', baseURL: 'https://primary.example/v1', apiKey: 'primary-key' },
        primary
      )
    )
    assert.isFalse(
      matchesPrimaryModelConfig(
        { model: 'gpt-5-mini', baseURL: 'https://other.example/v1', apiKey: 'primary-key' },
        primary
      )
    )
    assert.isFalse(
      matchesPrimaryModelConfig(
        { model: 'gpt-5-mini', baseURL: 'https://primary.example/v1', apiKey: 'other-key' },
        primary
      )
    )
  })

  test('reactivates up to 8 recently used authorized deferred tools from history', ({ assert }) => {
    const allowed = [
      'search_knowledge',
      'tool_search',
      ...Array.from({ length: 10 }, (_, i) => `mcp__srv__tool_${i}`),
    ]
    const deferred = new Set(allowed.filter((name) => name.startsWith('mcp__')))
    const messages = [
      {
        role: 'assistant',
        content: [
          { type: 'toolCall', name: 'mcp__srv__tool_0' },
          { type: 'toolCall', name: 'mcp__srv__removed_tool' },
        ],
      },
      ...Array.from({ length: 9 }, (_, i) => ({
        role: 'toolResult',
        toolName: `mcp__srv__tool_${i + 1}`,
        content: [],
      })),
    ] as unknown as AgentMessage[]

    const active = resolveInitialActiveToolNames(allowed, deferred, messages)

    assert.includeMembers(active, ['search_knowledge', 'tool_search'])
    assert.notInclude(active, 'mcp__srv__removed_tool')
    assert.notInclude(active, 'mcp__srv__tool_0')
    assert.notInclude(active, 'mcp__srv__tool_1')
    assert.sameMembers(
      active.filter((name) => name.startsWith('mcp__')),
      Array.from({ length: 8 }, (_, i) => `mcp__srv__tool_${i + 2}`)
    )
  })

  test('seeds knowledge catalog document IDs from prior successful catalog results in session state', ({
    assert,
  }) => {
    const sessionState = {
      version: 1,
      messages: [
        {
          role: 'toolResult',
          toolCallId: 'old-err',
          toolName: 'search_knowledge_catalog',
          isError: true,
          timestamp: 1,
          content: [{ type: 'text', text: JSON.stringify({ sources: [{ documentId: 999 }] }) }],
        },
        {
          role: 'toolResult',
          toolCallId: 'cat-1',
          toolName: 'search_knowledge_catalog',
          timestamp: 2,
          content: [
            {
              type: 'text',
              text: JSON.stringify({
                sources: [{ documentId: 12 }, { documentId: 34 }, { documentId: -1 }],
              }),
            },
          ],
        },
        {
          role: 'toolResult',
          toolCallId: 'cat-2',
          toolName: 'search_knowledge_catalog',
          timestamp: 3,
          details: { sources: [{ documentId: 56 }] },
          content: [{ type: 'text', text: 'ignored' }],
        },
        {
          role: 'toolResult',
          toolCallId: 'cat-3',
          toolName: 'search_knowledge_catalog',
          timestamp: 4,
          details: { sources: null },
          content: [
            {
              type: 'text',
              text: JSON.stringify({ sources: [{ documentId: 78 }] }),
            },
          ],
        },
      ],
    }

    const seeded = extractCatalogDocumentIdsFromSessionState(sessionState)
    assert.sameMembers([...seeded], [12, 34, 56, 78])
    assert.isEmpty([...extractCatalogDocumentIdsFromSessionState(undefined)])
  })
})
