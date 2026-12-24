import { test } from '@japa/runner'

import { advanceWorkflowLoop, parseWorkflowJson } from '#services/ai_workflow_expressions'

test.group('Workflow structured output and bounded loop', () => {
  test('validates JSON output without converting field types', ({ assert }) => {
    const schema = {
      type: 'object',
      properties: { id: { type: 'integer', minimum: 1 } },
      required: ['id'],
      additionalProperties: false,
    }
    assert.deepEqual(parseWorkflowJson('{"id":1}', schema), { id: 1 })
    assert.throws(() => parseWorkflowJson('{"id":"1"}', schema))
    assert.throws(() => parseWorkflowJson('{"id":0}', schema))
    assert.throws(() => parseWorkflowJson('not-json', schema))
  })
  test('allows exactly the configured entries and rejects invalid bounds', ({ assert }) => {
    assert.deepEqual(advanceWorkflowLoop(undefined, 2), { iteration: 1, passed: true })
    assert.deepEqual(advanceWorkflowLoop(1, 2), { iteration: 2, passed: true })
    assert.deepEqual(advanceWorkflowLoop(2, 2), { iteration: 3, passed: false })
    for (const limit of [0, 11, 1.5, 'invalid', Infinity])
      assert.throws(() => advanceWorkflowLoop(0, limit))
  })
})
