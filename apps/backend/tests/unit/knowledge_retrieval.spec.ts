import { test } from '@japa/runner'

import type { KnowledgeProviderSearchResult } from '#services/knowledge_provider'
import { fuseKnowledgeCandidates, rerankKnowledgeCandidates } from '#services/knowledge_retrieval'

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
})
