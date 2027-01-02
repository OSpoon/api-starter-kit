import { test } from '@japa/runner'

import type { KnowledgeProviderSearchResult } from '#services/knowledge_provider'
import {
  fuseKnowledgeCandidates,
  isAllowedRerankUrl,
  rerankKnowledgeCandidates,
} from '#services/knowledge_retrieval'

function makeCandidate(chunkId: number, similarity: number, content = `chunk-${chunkId}`) {
  return {
    documentId: 1,
    title: 'Doc',
    chunkId,
    content,
    similarity,
  } satisfies KnowledgeProviderSearchResult
}

test.group('knowledge retrieval', () => {
  test('fuses vector and lexical rankings with RRF and deduplicates chunks', ({ assert }) => {
    const a = makeCandidate(1, 0.91)
    const b = makeCandidate(2, 0.85)
    const c = makeCandidate(3, 0.7)

    // Chunk 2 appears in both rankings (rank 2 + rank 1) so it should outrank chunk 1 (rank 1 only).
    const fused = fuseKnowledgeCandidates({
      vectorResults: [a, b],
      lexicalResults: [b, c],
    })

    assert.deepEqual(
      fused.map((item) => item.chunkId),
      [2, 1, 3]
    )
    assert.equal(fused[0].similarity, 0.85)
  })

  test('reranks candidates when configured and respects topN', async ({ assert }) => {
    const candidates = [makeCandidate(10, 0.9), makeCandidate(20, 0.8), makeCandidate(30, 0.7)]
    const ranked = await rerankKnowledgeCandidates({
      query: '部署配置',
      candidates,
      topN: 2,
      config: { url: 'https://rerank.example.com/v1/rerank', apiKey: 'test-key', model: 'm1' },
      fetchImpl: (async () =>
        new Response(
          JSON.stringify({
            results: [
              { index: 2, relevance_score: 0.95 },
              { index: 0, relevance_score: 0.82 },
            ],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        )) as typeof fetch,
    })

    assert.deepEqual(
      ranked.map((item) => item.chunkId),
      [30, 10]
    )
  })

  test('falls back to original order when rerank endpoint fails or is unconfigured', async ({
    assert,
  }) => {
    const candidates = [makeCandidate(1, 0.9), makeCandidate(2, 0.8)]
    const unconfigured = await rerankKnowledgeCandidates({
      query: 'test',
      candidates,
      topN: 2,
      config: null,
    })
    assert.deepEqual(
      unconfigured.map((item) => item.chunkId),
      [1, 2]
    )

    const failed = await rerankKnowledgeCandidates({
      query: 'test',
      candidates,
      topN: 2,
      config: { url: 'https://rerank.example.com/v1/rerank' },
      fetchImpl: (async () => new Response('boom', { status: 503 })) as typeof fetch,
    })
    assert.deepEqual(
      failed.map((item) => item.chunkId),
      [1, 2]
    )
  })

  test('validates rerank URLs against metadata SSRF and enforces redirect error mode', async ({
    assert,
  }) => {
    assert.isTrue(isAllowedRerankUrl('https://rerank.example.com/v1/rerank'))
    assert.isTrue(isAllowedRerankUrl('http://127.0.0.1:11434/v1/rerank'))
    assert.isFalse(isAllowedRerankUrl('file:///etc/passwd'))
    assert.isFalse(isAllowedRerankUrl('https://user:pass@rerank.example.com/v1/rerank'))
    assert.isFalse(isAllowedRerankUrl('http://169.254.169.254/latest/meta-data/'))
    assert.isFalse(isAllowedRerankUrl('http://metadata.google.internal/computeMetadata/v1/'))
    assert.isFalse(isAllowedRerankUrl('http://[fe80::1]/rerank'))
    assert.isFalse(isAllowedRerankUrl('http://[fd00:ec2::254]/latest/meta-data/'))
    assert.isFalse(isAllowedRerankUrl('http://[fd00:0ec2::254]/latest/meta-data/'))

    let observedRedirect: string | undefined
    const candidates = [makeCandidate(1, 0.9), makeCandidate(2, 0.8)]
    await rerankKnowledgeCandidates({
      query: 'test',
      candidates,
      topN: 2,
      config: { url: 'https://rerank.example.com/v1/rerank' },
      fetchImpl: (async (_url, init) => {
        observedRedirect = init?.redirect
        return new Response(JSON.stringify({ results: [] }), { status: 200 })
      }) as typeof fetch,
    })
    assert.equal(observedRedirect, 'error')

    let called = false
    const blocked = await rerankKnowledgeCandidates({
      query: 'test',
      candidates,
      topN: 2,
      config: { url: 'http://169.254.169.254/latest/meta-data/' },
      fetchImpl: (async () => {
        called = true
        return new Response('{}', { status: 200 })
      }) as typeof fetch,
    })
    assert.isFalse(called)
    assert.deepEqual(
      blocked.map((item) => item.chunkId),
      [1, 2]
    )
  })
})
