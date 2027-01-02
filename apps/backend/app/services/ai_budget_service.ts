import db from '@adonisjs/lucid/services/db'
import { DateTime } from 'luxon'

import { readRuntimeLlmConfiguration } from '#services/llm_configuration_service'

export type AiBudgetQuotaResult = {
  allowed: boolean
  reason?: string
  usedTokens: number
  usedCostUsd: number
  tokenLimit: number | null
  costLimitUsd: number | null
}

/**
 * Pure quota evaluator comparing current-month usage against optional limits.
 */
export function evaluateBudgetQuota(input: {
  usedTokens: number
  usedCostUsd: number
  tokenLimit?: number | null
  costLimitUsd?: number | null
}): AiBudgetQuotaResult {
  const tokenLimit =
    input.tokenLimit !== undefined && input.tokenLimit !== null && input.tokenLimit > 0
      ? input.tokenLimit
      : null
  const costLimitUsd =
    input.costLimitUsd !== undefined && input.costLimitUsd !== null && input.costLimitUsd > 0
      ? input.costLimitUsd
      : null

  if (tokenLimit !== null && input.usedTokens >= tokenLimit) {
    return {
      allowed: false,
      reason: `本月 AI Token 用量已达上限（${input.usedTokens} / ${tokenLimit}）`,
      usedTokens: input.usedTokens,
      usedCostUsd: input.usedCostUsd,
      tokenLimit,
      costLimitUsd,
    }
  }
  if (costLimitUsd !== null && input.usedCostUsd >= costLimitUsd) {
    return {
      allowed: false,
      reason: `本月 AI 费用已达上限（$${input.usedCostUsd.toFixed(4)} / $${costLimitUsd.toFixed(4)}）`,
      usedTokens: input.usedTokens,
      usedCostUsd: input.usedCostUsd,
      tokenLimit,
      costLimitUsd,
    }
  }
  return {
    allowed: true,
    usedTokens: input.usedTokens,
    usedCostUsd: input.usedCostUsd,
    tokenLimit,
    costLimitUsd,
  }
}

export function resolveEffectiveBudgetLimits(
  userLimits: { tokenLimit?: number | null; costLimitUsd?: number | null } | undefined,
  globalDefaults: { tokenLimit?: number | null; costLimitUsd?: number | null }
) {
  return {
    tokenLimit: userLimits?.tokenLimit ?? globalDefaults.tokenLimit ?? null,
    costLimitUsd: userLimits?.costLimitUsd ?? globalDefaults.costLimitUsd ?? null,
  }
}

export async function checkUserMonthlyAiBudget(
  userId: number,
  limits?: { tokenLimit?: number | null; costLimitUsd?: number | null }
): Promise<AiBudgetQuotaResult> {
  let tokenLimit = limits?.tokenLimit ?? null
  let costLimitUsd = limits?.costLimitUsd ?? null
  if (tokenLimit === null || costLimitUsd === null) {
    const { quota } = await readRuntimeLlmConfiguration()
    ;({ tokenLimit, costLimitUsd } = resolveEffectiveBudgetLimits(limits, quota))
  }
  if (tokenLimit === null && costLimitUsd === null) {
    return {
      allowed: true,
      usedTokens: 0,
      usedCostUsd: 0,
      tokenLimit: null,
      costLimitUsd: null,
    }
  }

  const periodStart = DateTime.utc().startOf('month').toSQL()
  // COALESCE treats unpriced/local models (NULL estimated_cost_usd) as $0 so
  // free models do not falsely trigger monthly cost caps.
  const row = await db
    .from('ai_usage_events')
    .where('user_id', userId)
    .where('created_at', '>=', periodStart!)
    .select(
      db.raw('COALESCE(SUM(total_tokens), 0) AS used_tokens'),
      db.raw('COALESCE(SUM(estimated_cost_usd), 0) AS used_cost_usd')
    )
    .first()

  return evaluateBudgetQuota({
    usedTokens: Number(row?.used_tokens ?? 0),
    usedCostUsd: Number(row?.used_cost_usd ?? 0),
    tokenLimit,
    costLimitUsd,
  })
}
