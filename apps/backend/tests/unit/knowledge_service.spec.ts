import { test } from '@japa/runner'

import { buildKnowledgeSearchAuditMetadata } from '#services/knowledge_audit'
import {
  buildKnowledgeCatalogText,
  extractKnowledgeSearchTerms,
  MAX_KNOWLEDGE_CATALOG_LIMIT,
  MAX_KNOWLEDGE_SEARCH_LIMIT,
  splitKnowledgeContent,
} from '#services/knowledge_service'

test.group('knowledge service', () => {
  test('redacts raw knowledge search queries from audit metadata', ({ assert }) => {
    const query = '客户订单退款规则和审批流程'
    const metadata = buildKnowledgeSearchAuditMetadata({
      query,
      stage: 'catalog',
      authorization: 'allowed',
      resultCount: 2,
      durationMs: 12.4,
    })

    assert.notProperty(metadata, 'query')
    assert.notInclude(JSON.stringify(metadata), query)
    assert.match(metadata.queryHash, /^[a-f0-9]{64}$/)
    assert.equal(metadata.resultCount, 2)
  })

  test('builds catalog text from confirmed metadata without inventing content', ({ assert }) => {
    assert.equal(
      buildKnowledgeCatalogText({
        title: '发送规则',
        metadata: {
          summary: '说明消息发送限制',
          topics: ['发送', '限制'],
        },
      }),
      '发送规则\n说明消息发送限制\n发送\n限制'
    )
  })

  test('extracts multilingual terms with explicit locale and basic stopword filtering', ({
    assert,
  }) => {
    assert.deepEqual(extractKnowledgeSearchTerms('如何启动项目？'), ['如何', '启动', '项目'])
    assert.deepEqual(extractKnowledgeSearchTerms('the deploy and restart for backend'), [
      'deploy',
      'restart',
      'backend',
    ])
    assert.equal(MAX_KNOWLEDGE_SEARCH_LIMIT, 20)
    assert.equal(MAX_KNOWLEDGE_CATALOG_LIMIT, 50)
  })

  test('splits document text into overlapping chunks', async ({ assert }) => {
    const content = Array.from({ length: 80 }, (_, index) => `word${index + 1}`).join(' ')
    const chunks = await splitKnowledgeContent(content, 100, 20)

    assert.isAbove(chunks.length, 1)
    assert.equal(chunks[0].startsWith('word1 word2'), true)
    assert.include(chunks[1], chunks[0].split(' ').at(-1)!)
  })

  test('splits long Chinese text at paragraph and sentence boundaries', async ({ assert }) => {
    const firstParagraph = '账号登录和密码管理。'.repeat(12)
    const secondParagraph = '订单发货和物流追踪。'.repeat(12)
    const chunks = await splitKnowledgeContent(`${firstParagraph}\n\n${secondParagraph}`, 100, 20)

    assert.isAbove(chunks.length, 2)
    assert.isTrue(chunks.every((chunk) => chunk.length <= 100))
    assert.include(chunks.join(''), '账号登录和密码管理')
    assert.include(chunks.join(''), '订单发货和物流追踪')
  })
})
