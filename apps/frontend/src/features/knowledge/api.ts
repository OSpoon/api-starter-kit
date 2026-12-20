import { ApiError, apiRequest } from '@api-starter-kit/api-client/api'
import { readItem } from '@api-starter-kit/api-client/api-types'
import { tuyau, tuyauAuthHeaders, unwrapTuyau } from '@api-starter-kit/api-client/tuyau'

import type { SystemRoleOption } from '@/features/access-control/api'

export interface KnowledgeDocument {
  id: number
  title: string
  content: string
  enabled: boolean
  summary: string | null
  topics: string[]
  roles: SystemRoleOption[]
  contentHash: string
  chunkCount: number
  createdAt: string
  updatedAt: string
}

export interface KnowledgeDocumentPage {
  items: KnowledgeDocument[]
  meta: { currentPage: number; lastPage: number }
}

export type KnowledgeDocumentInput = {
  file?: File | null
  roleIds: number[]
  enabled: boolean
  summary?: string | null
  topics?: string[]
}

export type KnowledgeMetadataSuggestion = {
  summary: string | null
  topics: string[]
}

export type KnowledgeDocumentBatchResult = {
  items: KnowledgeDocument[]
  failed: Array<{ fileName: string; message: string }>
}

export type KnowledgeDocumentListFilters = { title?: string; summary?: string; content?: string }

export async function listKnowledgeDocuments(
  token: string | null,
  page = 1,
  filters: KnowledgeDocumentListFilters = {}
) {
  const query: Record<string, string | number> = { page, limit: 20 }
  if (filters.title?.trim()) query.title = filters.title.trim()
  if (filters.summary?.trim()) query.summary = filters.summary.trim()
  if (filters.content?.trim()) query.content = filters.content.trim()
  const response = await unwrapTuyau(
    tuyau.api.knowledgeDocuments.index({ query, headers: tuyauAuthHeaders(token) })
  )
  return readItem(response as unknown as KnowledgeDocumentPage)
}

function asFormData(input: KnowledgeDocumentInput, requireFile: boolean) {
  if (requireFile && !input.file) throw new Error('请选择纯文本文件')
  const form = new FormData()
  if (input.file) form.append('file', input.file)
  form.append('roleIds', JSON.stringify(input.roleIds))
  form.append('enabled', String(input.enabled))
  form.append('summary', input.summary ?? '')
  form.append('topics', JSON.stringify(input.topics ?? []))
  return form
}

export async function previewKnowledgeMetadata(token: string | null, file: File) {
  const form = new FormData()
  form.append('file', file)
  return readItem(
    await apiRequest<KnowledgeMetadataSuggestion>(
      tuyau.urlFor('knowledge_document_ingestion.metadata_preview'),
      {
        token,
        method: 'POST',
        body: form,
      }
    )
  )
}

export async function createKnowledgeDocument(token: string | null, input: KnowledgeDocumentInput) {
  return readItem(
    await apiRequest<KnowledgeDocument>(tuyau.urlFor('knowledge_document_ingestion.store'), {
      token,
      method: 'POST',
      body: asFormData(input, true),
    })
  )
}

export async function updateKnowledgeDocument(
  token: string | null,
  id: number,
  input: KnowledgeDocumentInput
) {
  return readItem(
    await apiRequest<KnowledgeDocument>(tuyau.urlFor('knowledge_documents.update', { id }), {
      token,
      method: 'PUT',
      body: asFormData(input, false),
    })
  )
}

export async function reindexKnowledgeDocument(token: string | null, id: number) {
  const response = await unwrapTuyau(
    tuyau.api.knowledgeDocuments.reindex({ params: { id }, headers: tuyauAuthHeaders(token) })
  )
  return readItem(response as unknown as KnowledgeDocument)
}

export async function reindexKnowledgeDocuments(
  token: string | null,
  documentIds: number[],
  onProgress: (completed: number, total: number) => void = () => undefined
) {
  const ids = [...new Set(documentIds)]
  const items: KnowledgeDocument[] = []
  const failed: Array<{ id: number; message: string }> = []

  // Bound provider load by reusing the authorized single-document operation sequentially.
  for (const [index, id] of ids.entries()) {
    try {
      items.push(await reindexKnowledgeDocument(token, id))
    } catch (error) {
      const message = error instanceof Error ? error.message : ''
      failed.push({ id, message })
      if (error instanceof ApiError && (error.status === 401 || error.status === 403)) {
        failed.push(...ids.slice(index + 1).map((remainingId) => ({ id: remainingId, message })))
        onProgress(index + 1, ids.length)
        break
      }
    }
    onProgress(index + 1, ids.length)
  }

  return { items, failed }
}

export async function deleteKnowledgeDocument(token: string | null, id: number) {
  const response = await unwrapTuyau(
    tuyau.api.knowledgeDocuments.destroy({ params: { id }, headers: tuyauAuthHeaders(token) })
  )
  return readItem(response as unknown as { id: number; deleted: boolean })
}
