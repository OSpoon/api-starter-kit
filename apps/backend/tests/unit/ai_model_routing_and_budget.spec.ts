import { test } from '@japa/runner'

import { evaluateBudgetQuota } from '#services/ai_budget_service'
import { resolveTaskModelCandidates, withModelFallback } from '#services/ai_model_routing_service'

test.group('AI model routing and budget', () => {
  test('prefers lightweight model for lightweight tasks and falls back to primary', ({
    assert,
  }) => {
    const primary = { model: 'gpt-5', baseURL: 'https://api.example.com/v1', apiKey: 'pk' }
    const candidates = resolveTaskModelCandidates('lightweight', primary, {
      lightweightModel: 'gpt-5-mini',
    })
    assert.deepEqual(
      candidates.map((c) => c.model),
      ['gpt-5-mini', 'gpt-5']
    )
    assert.equal(candidates[0].baseURL, primary.baseURL)

    const primaryOnly = resolveTaskModelCandidates('primary', primary, {
      lightweightModel: 'gpt-5-mini',
    })
    assert.deepEqual(
      primaryOnly.map((c) => c.model),
      ['gpt-5']
    )
  })

  test('falls back on transient errors and rethrows permanent errors immediately', async ({
    assert,
  }) => {
    const candidates = [{ model: 'fast' }, { model: 'primary' }]
    const ok = await withModelFallback(candidates, async (c) => {
      if (c.model === 'fast') throw Object.assign(new Error('rate limit'), { status: 429 })
      return `answered-by-${c.model}`
    })
    assert.equal(ok.result, 'answered-by-primary')
    assert.equal(ok.model, 'primary')
    assert.isTrue(ok.fallbackUsed)

    let calls = 0
    await assert.rejects(
      () =>
        withModelFallback(candidates, async () => {
          calls += 1
          throw Object.assign(new Error('invalid api key'), { status: 401 })
        }),
      /invalid api key/
    )
    assert.equal(calls, 1)
  })

  test('enforces monthly token and cost quotas cleanly', ({ assert }) => {
    assert.isTrue(
      evaluateBudgetQuota({
        usedTokens: 1000,
        usedCostUsd: 0.5,
        tokenLimit: 10_000,
        costLimitUsd: 5,
      }).allowed
    )

    const tokenBlocked = evaluateBudgetQuota({
      usedTokens: 10_000,
      usedCostUsd: 0.5,
      tokenLimit: 10_000,
      costLimitUsd: 5,
    })
    assert.isFalse(tokenBlocked.allowed)
    assert.include(tokenBlocked.reason ?? '', 'Token')

    const costBlocked = evaluateBudgetQuota({
      usedTokens: 100,
      usedCostUsd: 5.1,
      tokenLimit: 10_000,
      costLimitUsd: 5,
    })
    assert.isFalse(costBlocked.allowed)
    assert.include(costBlocked.reason ?? '', '费用')
  })
})
