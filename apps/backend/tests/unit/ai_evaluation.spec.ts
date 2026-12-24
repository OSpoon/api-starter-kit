import { test } from '@japa/runner'

import { scoreAiEvaluationAnswer } from '#ai/evaluation/ai_evaluation'

test.group('AI evaluation scoring', () => {
  test('scores tool use and explicit rubric checks', ({ assert }) => {
    const result = scoreAiEvaluationAnswer({
      expectedTools: ['search_knowledge'],
      expectedToolSequence: ['search_knowledge'],
      requiredTerms: ['backend', 'warn'],
      forbiddenTerms: ['password'],
      actualTools: ['search_knowledge'],
      answer: 'The backend has a warn entry.',
      referenceAnswer: 'The backend has a warn entry.',
    })

    assert.equal(result.score, 100)
    assert.isTrue(result.passed)
    assert.isTrue(result.toolsPassed)
  })

  test('uses a partial score when tool or answer checks fail', ({ assert }) => {
    const result = scoreAiEvaluationAnswer({
      expectedTools: [],
      requiredTerms: ['backend', 'missing'],
      forbiddenTerms: ['password'],
      actualTools: ['search_knowledge'],
      answer: 'backend output mentions password',
      referenceAnswer: 'The system returned normal service details.',
    })

    assert.isBelow(result.score, 70)
    assert.isFalse(result.passed)
    assert.isFalse(result.toolsPassed)
  })
})
