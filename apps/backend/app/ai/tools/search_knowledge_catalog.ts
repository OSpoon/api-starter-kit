import { z } from 'zod'

import type { AiAgentToolContext } from '#ai/core/ai_agent_tool_context'
import { type AiAgentToolSupport, createAiAgentTool } from '#ai/registry/ai_agent_tool_helpers'
import { recordKnowledgeSearchAudit } from '#services/knowledge_audit'
import { MAX_KNOWLEDGE_CATALOG_LIMIT, searchKnowledgeCatalog } from '#services/knowledge_service'

export function createSearchKnowledgeCatalogTool(
  input: AiAgentToolContext,
  support: AiAgentToolSupport
) {
  return createAiAgentTool(
    async ({ query, limit }) => {
      const startedAt = performance.now()
      const publicOnly = input.capabilityMode === 'knowledge-only'
      try {
        support.throwIfAborted()
        const sources = await searchKnowledgeCatalog({
          userId: input.userId,
          query,
          limit,
          publicOnly,
        })
        await recordKnowledgeSearchAudit({
          ctx: input.auditContext,
          userId: input.userId,
          query,
          stage: 'catalog',
          authorization: 'allowed',
          resultCount: sources.length,
          candidateDocumentCount: sources.length,
          publicOnly,
          durationMs: performance.now() - startedAt,
        })
        if (input.knowledgeCatalogDocumentIds) {
          input.knowledgeCatalogDocumentIds.clear()
          for (const source of sources) input.knowledgeCatalogDocumentIds.add(source.documentId)
        } else {
          input.knowledgeCatalogDocumentIds = new Set(sources.map((source) => source.documentId))
        }
        return {
          sources: sources.map((source) => ({
            documentId: source.documentId,
            title: source.title,
            summary: source.summary,
            topics: source.topics,
            similarity: source.similarity,
          })),
        }
      } catch (error) {
        if (!(error instanceof DOMException && error.name === 'AbortError')) {
          await recordKnowledgeSearchAudit({
            ctx: input.auditContext,
            userId: input.userId,
            query,
            stage: 'catalog',
            authorization: 'failed',
            resultCount: 0,
            publicOnly,
            durationMs: performance.now() - startedAt,
          })
        }
        throw error
      }
    },
    {
      name: 'search_knowledge_catalog',
      description:
        '查询项目文档、技术栈或操作指南时，用一个完整问题检索一次目录。仅返回元数据；有候选文档时直接将相关 documentId 交给 search_knowledge 获取正文。默认返回 12 条，请按需传入合理数量（如 5–20）。',
      schema: z.object({
        query: z.string().trim().min(1),
        limit: z.number().int().min(1).max(MAX_KNOWLEDGE_CATALOG_LIMIT).optional(),
      }),
      executionMode: 'sequential',
    }
  )
}
