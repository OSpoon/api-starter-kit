import { test } from '@japa/runner'

import { evaluateBudgetQuota, resolveEffectiveBudgetLimits } from '#services/ai_budget_service'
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

  test('does not leak primary apiKey to a cross-origin lightweight baseUrl', ({ assert }) => {
    const primary = { model: 'gpt-5', baseURL: 'https://api.example.com/v1', apiKey: 'primary-key' }

    const crossOriginNoKey = resolveTaskModelCandidates('lightweight', primary, {
      lightweightModel: 'fast-model',
      lightweightBaseUrl: 'https://other.example.net/v1',
    })
    assert.equal(crossOriginNoKey[0].baseURL, 'https://other.example.net/v1')
    assert.isUndefined(crossOriginNoKey[0].apiKey)
    assert.equal(crossOriginNoKey[1].apiKey, 'primary-key')

    const crossOriginWithKey = resolveTaskModelCandidates('lightweight', primary, {
      lightweightModel: 'fast-model',
      lightweightBaseUrl: 'https://other.example.net/v1',
      lightweightApiKey: 'lw-key',
    })
    assert.equal(crossOriginWithKey[0].apiKey, 'lw-key')

    const sameOriginDifferentPath = resolveTaskModelCandidates('lightweight', primary, {
      lightweightModel: 'fast-model',
      lightweightBaseUrl: 'https://api.example.com/v2',
    })
    assert.equal(sameOriginDifferentPath[0].apiKey, 'primary-key')

    const missingPrimaryBaseUrl = resolveTaskModelCandidates(
      'lightweight',
      { model: 'gpt-5', apiKey: 'primary-key' },
      {
        lightweightModel: 'fast-model',
        lightweightBaseUrl: 'https://other.example.net/v1',
      }
    )
    assert.isUndefined(missingPrimaryBaseUrl[0].apiKey)

    const bothBaseUrlsMissing = resolveTaskModelCandidates(
      'lightweight',
      { model: 'gpt-5', apiKey: 'primary-key' },
      { lightweightModel: 'fast-model' }
    )
    assert.equal(bothBaseUrlsMissing[0].apiKey, 'primary-key')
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

  test('falls back to global quota defaults when per-user limits are unset', ({ assert }) => {
    assert.deepEqual(
      resolveEffectiveBudgetLimits(undefined, { tokenLimit: 50_000, costLimitUsd: 10 }),
      { tokenLimit: 50_000, costLimitUsd: 10 }
    )
    assert.deepEqual(
      resolveEffectiveBudgetLimits(
        { tokenLimit: 20_000, costLimitUsd: null },
        { tokenLimit: 50_000, costLimitUsd: 10 }
      ),
      { tokenLimit: 20_000, costLimitUsd: 10 }
    )
    assert.deepEqual(
      resolveEffectiveBudgetLimits(
        { tokenLimit: 20_000, costLimitUsd: 3 },
        { tokenLimit: 50_000, costLimitUsd: 10 }
      ),
      { tokenLimit: 20_000, costLimitUsd: 3 }
    )
  })

  test('triggers fallback when a model call returns a transient stopReason error inside invoke', async ({
    assert,
  }) => {
    const candidates = [{ model: 'fast' }, { model: 'primary' }]
    const resolved = await withModelFallback(candidates, async (c) => {
      const response =
        c.model === 'fast'
          ? { stopReason: 'error' as const, errorMessage: '429 rate limit exceeded' }
          : { stopReason: 'stop' as const, text: 'ok' }
      if (response.stopReason === 'error') {
        throw new Error(response.errorMessage ?? 'LLM 调用失败')
      }
      return response
    })

    assert.equal(resolved.model, 'primary')
    assert.isTrue(resolved.fallbackUsed)
    assert.deepEqual(resolved.result, { stopReason: 'stop', text: 'ok' })
  })
})
