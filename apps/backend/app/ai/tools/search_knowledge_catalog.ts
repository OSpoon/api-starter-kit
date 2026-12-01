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
        'Find candidate knowledge documents available to this conversation based on the user question. Return document metadata only, without content excerpts. Call this before search_knowledge and use returned documentId values to select the scope for the content search. The default limit is 12; there is no application-defined maximum.',
      schema: z.object({
        query: z.string().trim().min(1),
        limit: z.number().int().positive().optional(),
      }),
      executionMode: 'sequential',
    }
  )
}
