import crypto from 'node:crypto'

import { Bouncer } from '@adonisjs/bouncer'
import logger from '@adonisjs/core/services/logger'
import db from '@adonisjs/lucid/services/db'

import { access } from '#abilities/main'
import KnowledgeDocument from '#models/knowledge_document'
import User from '#models/user'
import { getKnowledgeProvider } from '#services/knowledge_provider'
import PostgresKnowledgeProvider from '#services/postgres_knowledge_provider'

export const MAX_KNOWLEDGE_SEARCH_LIMIT = 20
export const MAX_KNOWLEDGE_CATALOG_LIMIT = 50
const DEFAULT_KNOWLEDGE_SEARCH_LIMIT = 5
const DEFAULT_KNOWLEDGE_CATALOG_LIMIT = 12

function normalizeLimit(value: number | undefined, fallback: number, max: number) {
  if (value === undefined || !Number.isFinite(value)) return fallback
  return Math.min(Math.max(Math.trunc(value), 1), max)
}

export { splitKnowledgeContent } from '#services/knowledge_chunking'
export { extractKnowledgeSearchTerms } from '#services/knowledge_chunking'
export type {
  KnowledgeCatalogSearchResult,
  KnowledgeProviderSearchResult as KnowledgeSearchResult,
} from '#services/knowledge_provider'

export type CreateKnowledgeDocumentInput = {
  title: string
  content: string
  enabled?: boolean
  summary?: string | null
  topics?: string[]
  roleIds?: number[]
}

export type KnowledgeDocumentMetadata = Pick<CreateKnowledgeDocumentInput, 'summary' | 'topics'>

export function buildKnowledgeCatalogText(input: {
  title: string
  metadata: KnowledgeDocumentMetadata
}) {
  return [input.title, input.metadata.summary, ...(input.metadata.topics ?? [])]
    .filter((value): value is string => Boolean(value?.trim()))
    .join('\n')
}

async function prepareDocument(content: string) {
  const chunks = await getKnowledgeProvider().prepareDocument(content)
  if (!chunks.length) throw new Error('知识文档标题和内容不能为空')
  return chunks
}

export async function createKnowledgeDocument(input: CreateKnowledgeDocumentInput) {
  const title = input.title.trim()
  const content = input.content.trim()
  const chunks = await prepareDocument(content)
  if (!title) throw new Error('知识文档标题和内容不能为空')

  const contentHash = crypto.createHash('sha256').update(content).digest('hex')
  const document = await db.transaction(async (trx) => {
    const created = new KnowledgeDocument()
    created.useTransaction(trx)
    created.fill({
      title,
      content,
      enabled: input.enabled ?? true,
      contentHash,
      summary: input.summary ?? null,
      topics: input.topics ?? [],
    })
    await created.save()
    if (input.roleIds) await created.related('roles').sync(input.roleIds)
    return created
  })

  try {
    await getKnowledgeProvider().indexDocument({
      documentId: document.id,
      chunks,
      catalogText: buildKnowledgeCatalogText({
        title,
        metadata: input,
      }),
    })
  } catch (error) {
    try {
      await document.delete()
    } catch (cleanupError) {
      logger.warn(
        { err: cleanupError, documentId: document.id },
        'Failed to remove knowledge document after indexing failure'
      )
    }
    throw error
  }
  return document
}

export async function indexKnowledgeDocument(document: KnowledgeDocument) {
  const chunks = await prepareDocument(document.content)
  const contentHash = crypto.createHash('sha256').update(document.content).digest('hex')
  const provider = getKnowledgeProvider()
  const indexInput = {
    documentId: document.id,
    chunks,
    catalogText: buildKnowledgeCatalogText({
      title: document.title,
      metadata: document,
    }),
  }

  if (provider instanceof PostgresKnowledgeProvider) {
    await provider.indexDocument(indexInput, contentHash)
    document.contentHash = contentHash
    return
  }

  await provider.indexDocument(indexInput)
  document.contentHash = contentHash
  await db.transaction(async (trx) => {
    document.useTransaction(trx)
    await document.save()
  })
}

export async function deleteKnowledgeDocument(document: KnowledgeDocument) {
  await document.delete()
}

async function knowledgeProviderAccess(user: User, publicOnly: boolean) {
  const bouncer = new Bouncer(() => user, { access })
  if (!(await bouncer.allows('access', 'knowledge:read'))) {
    throw new Error('当前账号没有执行此操作的权限')
  }
  if (publicOnly) return { isSuperAdmin: false, roleIds: [] }

  const roles = await user.related('roles').query()
  return {
    isSuperAdmin: roles.some((role) => role.code === 'super-admin'),
    roleIds: roles.map((role) => role.id),
  }
}

export async function searchKnowledge(input: {
  userId: number
  query: string
  documentIds: number[]
  limit?: number
  publicOnly?: boolean
}) {
  const query = input.query.trim()
  if (!query) throw new Error('知识库检索内容不能为空')

  const limit = normalizeLimit(
    input.limit,
    DEFAULT_KNOWLEDGE_SEARCH_LIMIT,
    MAX_KNOWLEDGE_SEARCH_LIMIT
  )
  const documentIds = [...new Set(input.documentIds)].filter((id) => Number.isInteger(id) && id > 0)
  if (!documentIds.length) throw new Error('文档精检索必须使用目录检索结果')

  const user = await User.findOrFail(input.userId)
  const providerAccess = await knowledgeProviderAccess(user, input.publicOnly ?? false)

  return getKnowledgeProvider().search({
    query,
    documentIds,
    access: providerAccess,
    limit,
  })
}

export async function searchKnowledgeCatalog(input: {
  userId: number
  query: string
  limit?: number
  publicOnly?: boolean
}) {
  const query = input.query.trim()
  if (!query) throw new Error('知识库目录检索内容不能为空')

  const limit = normalizeLimit(
    input.limit,
    DEFAULT_KNOWLEDGE_CATALOG_LIMIT,
    MAX_KNOWLEDGE_CATALOG_LIMIT
  )
  const user = await User.findOrFail(input.userId)
  const providerAccess = await knowledgeProviderAccess(user, input.publicOnly ?? false)

  return getKnowledgeProvider().searchCatalog({
    query,
    access: providerAccess,
    limit,
  })
}
