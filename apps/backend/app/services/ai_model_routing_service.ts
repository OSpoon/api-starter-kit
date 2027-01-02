import { isSameOrigin } from '#security/outbound_url_guard'

export type AiModelTaskTier = 'primary' | 'lightweight'

export type AiModelCandidate = {
  model: string
  baseURL?: string | null
  apiKey?: string | null
}

/**
 * Resolve the model candidate list for a task tier.
 * Lightweight tasks (e.g. title generation, metadata extraction) prefer
 * `AI_LIGHTWEIGHT_MODEL` when configured and fall back to the primary chat model.
 */
export function resolveTaskModelCandidates(
  tier: AiModelTaskTier,
  primary: AiModelCandidate,
  overrides?: {
    lightweightModel?: string | null
    lightweightBaseUrl?: string | null
    lightweightApiKey?: string | null
  }
): AiModelCandidate[] {
  const candidates: AiModelCandidate[] = []
  if (tier === 'lightweight') {
    const model = overrides?.lightweightModel
    if (model?.trim()) {
      const overrideBaseUrl = overrides?.lightweightBaseUrl?.trim()
      const baseURL = overrideBaseUrl || primary.baseURL
      const explicitApiKey = overrides?.lightweightApiKey?.trim()
      const canReusePrimaryApiKey = !overrideBaseUrl || isSameOrigin(baseURL, primary.baseURL)
      candidates.push({
        model: model.trim(),
        baseURL,
        apiKey: explicitApiKey || (canReusePrimaryApiKey ? primary.apiKey : undefined),
      })
    }
  }
  candidates.push(primary)
  return candidates
}

export function isTransientModelError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false
  const status =
    'status' in error && typeof error.status === 'number'
      ? error.status
      : 'statusCode' in error && typeof error.statusCode === 'number'
        ? error.statusCode
        : undefined
  if (status !== undefined) {
    return status === 429 || status === 502 || status === 503 || status === 504
  }
  const message = error instanceof Error ? error.message : ''
  return /rate limit|429|502|503|504|timed out|timeout|ECONNRESET|ETIMEDOUT|overloaded/i.test(
    message
  )
}

/**
 * Execute a model call across ordered candidates, falling back only on transient
 * provider errors so permanent validation/auth errors surface immediately.
 */
export async function withModelFallback<T>(
  candidates: AiModelCandidate[],
  invoke: (candidate: AiModelCandidate) => Promise<T>
): Promise<{ result: T; model: string; fallbackUsed: boolean }> {
  if (!candidates.length) throw new Error('未配置可用的模型候选')
  let lastError: unknown
  for (let index = 0; index < candidates.length; index++) {
    const candidate = candidates[index]!
    try {
      const result = await invoke(candidate)
      return { result, model: candidate.model, fallbackUsed: index > 0 }
    } catch (error) {
      lastError = error
      if (index === candidates.length - 1 || !isTransientModelError(error)) {
        throw error
      }
    }
  }
  throw lastError
}
