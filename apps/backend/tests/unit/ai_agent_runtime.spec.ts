import { test } from '@japa/runner'

import { getAiAgentMentionedSkills } from '#ai/runtime/ai_agent_runtime'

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
})
