import { z } from 'zod'

import type { AiAgentToolContext } from '#ai/core/ai_agent_tool_context'
import { type AiAgentToolSupport, createAiAgentTool } from '#ai/registry/ai_agent_tool_helpers'
import { recordKnowledgeSearchAudit } from '#services/knowledge_audit'
import { MAX_KNOWLEDGE_SEARCH_LIMIT, searchKnowledge } from '#services/knowledge_service'

export function createSearchKnowledgeTool(input: AiAgentToolContext, support: AiAgentToolSupport) {
  return createAiAgentTool(
    async ({ query, documentIds, limit }) => {
      const startedAt = performance.now()
      const publicOnly = input.capabilityMode === 'knowledge-only'
      try {
        support.throwIfAborted()
        const catalogDocumentIds = input.knowledgeCatalogDocumentIds ?? new Set<number>()
        if (!catalogDocumentIds.size) {
          throw new Error('必须先检索知识目录，再进行文档精检索')
        }
        if (documentIds.some((documentId) => !catalogDocumentIds.has(documentId))) {
          throw new Error('文档精检索只能使用本轮目录检索返回的文档')
        }
        const sources = await searchKnowledge({
          userId: input.userId,
          query,
          documentIds,
          limit,
          publicOnly,
        })
        await recordKnowledgeSearchAudit({
          ctx: input.auditContext,
          userId: input.userId,
          query,
          stage: 'detail',
          authorization: 'allowed',
          resultCount: sources.length,
          selectedDocumentCount: documentIds.length,
          publicOnly,
          durationMs: performance.now() - startedAt,
        })
        const serializedSources = sources.map((source) => ({
          documentId: source.documentId,
          title: source.title,
          chunkId: source.chunkId,
          excerpt: source.content,
        }))
        input.onKnowledgeSources?.(serializedSources)
        return {
          sources: serializedSources.map((source, index) => ({
            ...source,
            similarity: sources[index]?.similarity ?? 0,
          })),
        }
      } catch (error) {
        if (!(error instanceof DOMException && error.name === 'AbortError')) {
          await recordKnowledgeSearchAudit({
            ctx: input.auditContext,
            userId: input.userId,
            query,
            stage: 'detail',
            authorization: 'failed',
            resultCount: 0,
            selectedDocumentCount: documentIds.length,
            publicOnly,
            durationMs: performance.now() - startedAt,
          })
        }
        throw error
      }
    },
    {
      name: 'search_knowledge',
      description:
        '在本轮 search_knowledge_catalog 返回的文档中检索正文，将相关文档 ID 一次传入 documentIds。仅依据返回的正文片段回答文档问题。默认返回 5 条，请按需传入合理数量（如 3–12）。',
      schema: z.object({
        query: z.string().trim().min(1),
        documentIds: z.array(z.number().int().positive()).min(1),
        limit: z.number().int().min(1).max(MAX_KNOWLEDGE_SEARCH_LIMIT).optional(),
      }),
      executionMode: 'sequential',
    }
  )
}
