import logger from '@adonisjs/core/services/logger'
import { z } from 'zod'

import { assertOutboundUrlAllowed, validateOutboundUrl } from '#security/outbound_url_guard'
import type { KnowledgeProviderSearchResult } from '#services/knowledge_provider'

const DEFAULT_RRF_K = 60
const DEFAULT_RERANK_TIMEOUT_MS = 8_000

const rerankResponseSchema = z.object({
  results: z.array(
    z.object({
      index: z.number().int().min(0),
      relevance_score: z.number().finite(),
    })
  ),
})

/**
 * Validates rerank endpoint URL against basic SSRF vectors.
 * Blocks non-http(s) schemes, embedded credentials, and cloud metadata / link-local hosts.
 * Localhost loopback (127.0.0.1 / localhost) remains allowed so local Ollama/vLLM rerankers work in dev/self-hosted setups.
 */
export function isAllowedRerankUrl(rawUrl: string): boolean {
  try {
    validateOutboundUrl(rawUrl, { allowHttp: true, allowPrivate: true })
    return true
  } catch {
    return false
  }
}

/**
 * Fuse vector-ranked and lexical-ranked knowledge candidates with Reciprocal Rank Fusion (RRF).
 * Deduplicates by chunkId and preserves each candidate's original cosine similarity.
 */
export function fuseKnowledgeCandidates(input: {
  vectorResults: KnowledgeProviderSearchResult[]
  lexicalResults: KnowledgeProviderSearchResult[]
  rrfK?: number
}): KnowledgeProviderSearchResult[] {
  const k = input.rrfK ?? DEFAULT_RRF_K
  const scores = new Map<number, number>()
  const byChunkId = new Map<number, KnowledgeProviderSearchResult>()

  input.vectorResults.forEach((item, index) => {
    byChunkId.set(item.chunkId, item)
    scores.set(item.chunkId, (scores.get(item.chunkId) ?? 0) + 1 / (k + index + 1))
  })

  input.lexicalResults.forEach((item, index) => {
    if (!byChunkId.has(item.chunkId)) {
      byChunkId.set(item.chunkId, item)
    }
    scores.set(item.chunkId, (scores.get(item.chunkId) ?? 0) + 1 / (k + index + 1))
  })

  return [...byChunkId.values()].sort((a, b) => {
    const scoreDiff = (scores.get(b.chunkId) ?? 0) - (scores.get(a.chunkId) ?? 0)
    if (Math.abs(scoreDiff) > 1e-12) return scoreDiff
    return b.similarity - a.similarity
  })
}

export type RerankConfig = {
  url: string
  apiKey?: string
  model?: string
  timeoutMs?: number
}

export async function rerankKnowledgeCandidates(input: {
  query: string
  candidates: KnowledgeProviderSearchResult[]
  topN: number
  config?: RerankConfig | null
  fetchImpl?: typeof fetch
}): Promise<KnowledgeProviderSearchResult[]> {
  if (input.candidates.length <= 1) return input.candidates.slice(0, input.topN)
  const config = input.config ?? null
  if (!config?.url) return input.candidates.slice(0, input.topN)

  if (!isAllowedRerankUrl(config.url)) {
    logger.warn(
      { model: config.model },
      'Blocked disallowed knowledge rerank URL; falling back to fused order'
    )
    return input.candidates.slice(0, input.topN)
  }

  const fetchImpl = input.fetchImpl ?? fetch
  try {
    if (!input.fetchImpl) {
      await assertOutboundUrlAllowed(config.url, { allowHttp: true, allowPrivate: true })
    }
    const headers: Record<string, string> = { 'Content-Type': 'application/json' }
    if (config.apiKey) headers.Authorization = `Bearer ${config.apiKey}`
    const response = await fetchImpl(config.url, {
      method: 'POST',
      headers,
      redirect: 'error',
      body: JSON.stringify({
        ...(config.model ? { model: config.model } : {}),
        query: input.query,
        documents: input.candidates.map((item) => item.content),
        top_n: Math.min(input.topN, input.candidates.length),
      }),
      signal: AbortSignal.timeout(config.timeoutMs ?? DEFAULT_RERANK_TIMEOUT_MS),
    })
    if (!response.ok) {
      logger.warn(
        { status: response.status, model: config.model },
        'Knowledge rerank request failed; falling back to fused order'
      )
      return input.candidates.slice(0, input.topN)
    }
    const parsed = rerankResponseSchema.safeParse(await response.json())
    if (!parsed.success) {
      logger.warn(
        { model: config.model },
        'Knowledge rerank response schema invalid; falling back to fused order'
      )
      return input.candidates.slice(0, input.topN)
    }

    const ranked: KnowledgeProviderSearchResult[] = []
    const seen = new Set<number>()
    for (const entry of [...parsed.data.results].sort(
      (a, b) => b.relevance_score - a.relevance_score
    )) {
      const candidate = input.candidates[entry.index]
      if (!candidate || seen.has(candidate.chunkId)) continue
      seen.add(candidate.chunkId)
      ranked.push(candidate)
    }
    for (const candidate of input.candidates) {
      if (ranked.length >= input.topN) break
      if (!seen.has(candidate.chunkId)) ranked.push(candidate)
    }
    return ranked.slice(0, input.topN)
  } catch (error) {
    logger.warn(
      { errorName: error instanceof Error ? error.name : 'UnknownError', model: config.model },
      'Knowledge rerank request threw; falling back to fused order'
    )
    return input.candidates.slice(0, input.topN)
  }
}
