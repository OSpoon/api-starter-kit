import { z } from 'zod'

import type { AiAgentToolContext } from '#ai/core/ai_agent_tool_context'
import { type AiAgentToolSupport, createAiAgentTool } from '#ai/registry/ai_agent_tool_helpers'
import { recordKnowledgeSearchAudit } from '#services/knowledge_audit'
import { searchKnowledgeCatalog } from '#services/knowledge_service'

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
        input.knowledgeCatalogDocumentIds = new Set(sources.map((source) => source.documentId))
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
        '查询项目文档、技术栈或操作指南时，用一个完整问题检索一次目录。仅返回元数据。有候选文档时直接将相关 documentId 交给 search_knowledge 获取正文。sources 为空时告知未找到文档，结束该项检索。实时账号、授权或系统状态请使用相应业务接口。默认 12 条，无应用层上限。',
      schema: z.object({
        query: z.string().trim().min(1),
        limit: z.number().int().positive().optional(),
      }),
      executionMode: 'sequential',
    }
  )
}
