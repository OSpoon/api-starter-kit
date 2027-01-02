import { Exception } from '@adonisjs/core/exceptions'
import db from '@adonisjs/lucid/services/db'
import type { TransactionClientContract } from '@adonisjs/lucid/types/database'
import OpenAI from 'openai'

import {
  extractKnowledgeSearchTerms,
  knowledgeChunkingOptions,
  splitKnowledgeContent,
} from '#services/knowledge_chunking'
import type {
  KnowledgeCatalogSearchResult,
  KnowledgeProvider,
  KnowledgeProviderAccess,
  KnowledgeProviderSearchResult,
} from '#services/knowledge_provider'
import { fuseKnowledgeCandidates, rerankKnowledgeCandidates } from '#services/knowledge_retrieval'
import {
  LLM_REQUEST_TIMEOUT_MS,
  readRuntimeLlmConfiguration,
} from '#services/llm_configuration_service'

export const MIN_EMBEDDING_DIMENSIONS = 64
export const MAX_EMBEDDING_DIMENSIONS = 4000
export const MAX_VECTOR_HNSW_DIMENSIONS = 2000
const EMBEDDING_BATCH_SIZE = 32

export function assertValidEmbeddingDimensions(dimensions: number) {
  if (
    !Number.isSafeInteger(dimensions) ||
    dimensions < MIN_EMBEDDING_DIMENSIONS ||
    dimensions > MAX_EMBEDDING_DIMENSIONS
  ) {
    throw new Error(
      `Embedding 维度必须是 ${MIN_EMBEDDING_DIMENSIONS} 到 ${MAX_EMBEDDING_DIMENSIONS} 之间的整数`
    )
  }
  return dimensions
}

export function embeddingVectorType(dimensions: number): 'vector' | 'halfvec' {
  return assertValidEmbeddingDimensions(dimensions) > MAX_VECTOR_HNSW_DIMENSIONS
    ? 'halfvec'
    : 'vector'
}

export async function reconfigureEmbeddingVectorColumns(
  dimensions: number,
  trx: TransactionClientContract
) {
  const validDimensions = assertValidEmbeddingDimensions(dimensions)
  const vectorType = embeddingVectorType(validDimensions)
  const typeCheck = await trx.rawQuery(`SELECT typname FROM pg_type WHERE typname = ? LIMIT 1`, [
    vectorType,
  ])
  if (!((typeCheck as { rows: Array<{ typname: string }> }).rows?.length > 0)) {
    const message =
      vectorType === 'halfvec'
        ? `当前数据库 pgvector 版本不支持 halfvec，最多只能配置 ${MAX_VECTOR_HNSW_DIMENSIONS} 维（请升级 pgvector >= 0.7 或降低维度）`
        : '当前数据库未安装 pgvector 扩展，无法配置向量维度'
    throw new Exception(message, { status: 422 })
  }
  const ops = vectorType === 'halfvec' ? 'halfvec_cosine_ops' : 'vector_cosine_ops'
  const columnType = `${vectorType}(${validDimensions})`

  await trx.rawQuery('DROP INDEX IF EXISTS knowledge_chunks_embedding_idx')
  await trx.rawQuery('DROP INDEX IF EXISTS knowledge_documents_catalog_embedding_idx')
  await trx.from('knowledge_chunks').delete()
  await trx.rawQuery(
    `UPDATE knowledge_documents
     SET catalog_embedding = NULL,
         catalog_embedding_model = NULL,
         catalog_indexed_at = NULL`
  )
  await trx.rawQuery(`ALTER TABLE knowledge_chunks ALTER COLUMN embedding TYPE ${columnType}`)
  await trx.rawQuery(
    `ALTER TABLE knowledge_documents ALTER COLUMN catalog_embedding TYPE ${columnType}`
  )
  await trx.rawQuery(
    `CREATE INDEX knowledge_chunks_embedding_idx ON knowledge_chunks USING hnsw (embedding ${ops})`
  )
  await trx.rawQuery(
    `CREATE INDEX knowledge_documents_catalog_embedding_idx
     ON knowledge_documents USING hnsw (catalog_embedding ${ops})
     WHERE catalog_embedding IS NOT NULL`
  )
}

type KnowledgeSearchRow = {
  document_id: number
  document_title: string
  chunk_id: number
  content: string
  similarity: number | string
}

type KnowledgeCatalogSearchRow = {
  document_id: number
  document_title: string
  summary: string | null
  topics: string[] | string | null
  similarity: number | string
}

async function embeddingConfig() {
  const runtime = await readRuntimeLlmConfiguration()
  const model = runtime.embedding.model?.trim()
  if (!model) throw new Error('LLM 配置中的 Embedding 模型未配置，无法检索知识库')
  const dimensions = assertValidEmbeddingDimensions(runtime.embedding.dimensions)
  return {
    model,
    dimensions,
    vectorType: embeddingVectorType(dimensions),
    apiKey: runtime.embedding.apiKey,
    baseURL: runtime.embedding.baseURL?.replace(/\/+$/, ''),
  }
}

async function createEmbeddings() {
  const config = await embeddingConfig()
  return {
    config,
    client: new OpenAI({
      apiKey: config.apiKey,
      timeout: LLM_REQUEST_TIMEOUT_MS,
      ...(config.baseURL ? { baseURL: config.baseURL } : {}),
    }),
  }
}

function vectorLiteral(vector: number[], dimensions: number) {
  if (vector.length !== dimensions || vector.some((value) => !Number.isFinite(value))) {
    throw new Error(
      `Embedding 维度不匹配：实际返回 ${vector.length} 维，当前配置为 ${dimensions} 维`
    )
  }
  return `[${vector.join(',')}]`
}

async function embedVectors(
  texts: string[],
  config: Awaited<ReturnType<typeof embeddingConfig>>,
  client: OpenAI
) {
  const embeddings: number[][] = []
  for (let start = 0; start < texts.length; start += EMBEDDING_BATCH_SIZE) {
    const response = await client.embeddings.create({
      model: config.model,
      dimensions: config.dimensions,
      input: texts.slice(start, start + EMBEDDING_BATCH_SIZE),
    })
    const batch = response.data
      .sort((left, right) => left.index - right.index)
      .map((item) => item.embedding)
    batch.forEach((vector) => vectorLiteral(vector, config.dimensions))
    embeddings.push(...batch)
  }
  return embeddings
}

async function embedTexts(
  texts: string[],
  config: Awaited<ReturnType<typeof embeddingConfig>>,
  client: OpenAI
) {
  const embeddings = await embedVectors(texts, config, client)
  return embeddings.map((vector) => vectorLiteral(vector, config.dimensions))
}

async function embedQuery(
  query: string,
  config: Awaited<ReturnType<typeof embeddingConfig>>,
  client: OpenAI
) {
  const response = await client.embeddings.create({
    model: config.model,
    dimensions: config.dimensions,
    input: query,
  })
  return vectorLiteral(response.data[0]?.embedding ?? [], config.dimensions)
}

function parseTopics(topics: KnowledgeCatalogSearchRow['topics']): string[] {
  if (Array.isArray(topics))
    return topics.filter((item): item is string => typeof item === 'string')
  if (typeof topics !== 'string') return []
  try {
    const parsed: unknown = JSON.parse(topics)
    return Array.isArray(parsed)
      ? parsed.filter((item): item is string => typeof item === 'string')
      : []
  } catch {
    return []
  }
}

export default class PostgresKnowledgeProvider implements KnowledgeProvider {
  async prepareDocument(content: string) {
    const { maxLength, overlap } = knowledgeChunkingOptions()
    return splitKnowledgeContent(content, maxLength, overlap)
  }

  async indexDocument(
    input: { documentId: number; chunks: string[]; catalogText: string },
    contentHash?: string
  ) {
    const { config, client } = await createEmbeddings()
    const embeddings = await embedTexts(input.chunks, config, client)
    const catalogEmbedding = await embedQuery(input.catalogText, config, client)
    const embeddingModel = config.model
    const vectorCast = config.vectorType
    await db.transaction(async (trx) => {
      await trx.from('knowledge_chunks').where('document_id', input.documentId).delete()
      if (contentHash !== undefined) {
        await trx.rawQuery(
          `UPDATE knowledge_documents
           SET catalog_embedding = ?::${vectorCast},
               catalog_embedding_model = ?,
               catalog_indexed_at = CURRENT_TIMESTAMP,
               content_hash = ?
           WHERE id = ?`,
          [catalogEmbedding, embeddingModel, contentHash, input.documentId]
        )
      } else {
        await trx.rawQuery(
          `UPDATE knowledge_documents
           SET catalog_embedding = ?::${vectorCast},
               catalog_embedding_model = ?,
               catalog_indexed_at = CURRENT_TIMESTAMP
           WHERE id = ?`,
          [catalogEmbedding, embeddingModel, input.documentId]
        )
      }
      for (const [chunkIndex, content] of input.chunks.entries()) {
        await trx.rawQuery(
          `INSERT INTO knowledge_chunks (document_id, chunk_index, content, embedding, embedding_model)
           VALUES (?, ?, ?, ?::${vectorCast}, ?)`,
          [input.documentId, chunkIndex, content, embeddings[chunkIndex]!, embeddingModel]
        )
      }
    })
  }

  async searchCatalog(input: {
    query: string
    access: KnowledgeProviderAccess
    limit: number
  }): Promise<KnowledgeCatalogSearchResult[]> {
    const { config, client } = await createEmbeddings()
    const embedding = await embedQuery(input.query, config, client)
    const vectorCast = config.vectorType
    const result = await db
      .rawQuery(
        `SELECT
         d.id AS document_id,
         d.title AS document_title,
         d.summary,
         d.topics,
         COALESCE(
           CASE WHEN d.catalog_embedding IS NOT NULL AND d.catalog_embedding_model = ?
             THEN 1 - (d.catalog_embedding <=> ?::${vectorCast})
           END,
           MAX(1 - (c.embedding <=> ?::${vectorCast})) * 0.85,
           0
         ) AS similarity
       FROM knowledge_documents d
       LEFT JOIN knowledge_chunks c ON c.document_id = d.id AND c.embedding_model = ?
       WHERE d.enabled = TRUE AND (
           ?::boolean
           OR NOT EXISTS (
             SELECT 1 FROM knowledge_document_roles restricted WHERE restricted.document_id = d.id
           )
           OR EXISTS (
             SELECT 1 FROM knowledge_document_roles permitted
             WHERE permitted.document_id = d.id AND permitted.role_id = ANY(?::int[])
           )
         )
       GROUP BY d.id
       ORDER BY similarity DESC, d.updated_at DESC
       LIMIT ?`,
        [
          config.model,
          embedding,
          embedding,
          config.model,
          input.access.isSuperAdmin,
          input.access.roleIds,
          input.limit,
        ]
      )
      .exec()

    return ((result as { rows: KnowledgeCatalogSearchRow[] }).rows ?? []).map((row) => ({
      documentId: Number(row.document_id),
      title: row.document_title,
      summary: row.summary,
      topics: parseTopics(row.topics),
      similarity: Number(row.similarity),
    }))
  }

  async search(input: {
    query: string
    documentIds: number[]
    access: KnowledgeProviderAccess
    limit: number
  }): Promise<KnowledgeProviderSearchResult[]> {
    const { config, client } = await createEmbeddings()
    const embedding = await embedQuery(input.query, config, client)
    const vectorCast = config.vectorType
    const searchTerms = extractKnowledgeSearchTerms(input.query)
    const candidateLimit = Math.min(Math.max(input.limit * 4, 20), 60)

    const mapRows = (raw: unknown): KnowledgeProviderSearchResult[] =>
      ((raw as { rows: KnowledgeSearchRow[] }).rows ?? []).map((row) => ({
        documentId: Number(row.document_id),
        title: row.document_title,
        chunkId: Number(row.chunk_id),
        content: row.content,
        similarity: Number(row.similarity),
      }))

    const vectorResult = await db
      .rawQuery(
        `SELECT
         d.id AS document_id,
         d.title AS document_title,
         c.id AS chunk_id,
         c.content,
         1 - (c.embedding <=> ?::${vectorCast}) AS similarity
       FROM knowledge_chunks c
       INNER JOIN knowledge_documents d ON d.id = c.document_id
       WHERE d.id = ANY(?::bigint[]) AND d.enabled = TRUE AND c.embedding_model = ? AND (
           ?::boolean
           OR NOT EXISTS (
             SELECT 1 FROM knowledge_document_roles restricted WHERE restricted.document_id = d.id
           )
           OR EXISTS (
             SELECT 1 FROM knowledge_document_roles permitted
             WHERE permitted.document_id = d.id AND permitted.role_id = ANY(?::int[])
           )
         )
       ORDER BY c.embedding <=> ?::${vectorCast}
       LIMIT ?`,
        [
          embedding,
          input.documentIds,
          config.model,
          input.access.isSuperAdmin,
          input.access.roleIds,
          embedding,
          candidateLimit,
        ]
      )
      .exec()

    const vectorResults = mapRows(vectorResult)
    let lexicalResults: KnowledgeProviderSearchResult[] = []

    if (searchTerms.length > 0) {
      const lexicalResult = await db
        .rawQuery(
          `SELECT
           d.id AS document_id,
           d.title AS document_title,
           c.id AS chunk_id,
           c.content,
           1 - (c.embedding <=> ?::${vectorCast}) AS similarity,
           (
             SELECT COUNT(*)::int FROM unnest(?::text[]) AS term
             WHERE strpos(lower(c.content), term) > 0
                OR strpos(lower(d.title), term) > 0
           ) AS term_hits
         FROM knowledge_chunks c
         INNER JOIN knowledge_documents d ON d.id = c.document_id
         WHERE d.id = ANY(?::bigint[]) AND d.enabled = TRUE AND c.embedding_model = ? AND (
             ?::boolean
             OR NOT EXISTS (
               SELECT 1 FROM knowledge_document_roles restricted WHERE restricted.document_id = d.id
             )
             OR EXISTS (
               SELECT 1 FROM knowledge_document_roles permitted
               WHERE permitted.document_id = d.id AND permitted.role_id = ANY(?::int[])
             )
           )
           AND EXISTS (
             SELECT 1 FROM unnest(?::text[]) AS term
             WHERE strpos(lower(c.content), term) > 0
                OR strpos(lower(d.title), term) > 0
           )
         ORDER BY term_hits DESC, c.embedding <=> ?::${vectorCast}
         LIMIT ?`,
          [
            embedding,
            searchTerms,
            input.documentIds,
            config.model,
            input.access.isSuperAdmin,
            input.access.roleIds,
            searchTerms,
            embedding,
            candidateLimit,
          ]
        )
        .exec()
      lexicalResults = mapRows(lexicalResult)
    }

    const runtime = await readRuntimeLlmConfiguration()
    const rerankConfig = runtime.rerank.url
      ? {
          url: runtime.rerank.url,
          apiKey: runtime.rerank.apiKey,
          model: runtime.rerank.model ?? undefined,
        }
      : null

    const fused = fuseKnowledgeCandidates({ vectorResults, lexicalResults })
    return rerankKnowledgeCandidates({
      query: input.query,
      candidates: fused,
      topN: input.limit,
      config: rerankConfig,
    })
  }
}
