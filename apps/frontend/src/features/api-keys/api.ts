import { apiRequest } from '@/lib/api'
import { readItem } from '@/lib/api-types'
import { buildListQuery } from '@/lib/list-query'

export interface ApiKeySummary {
  id: number
  name: string
  prefix: string
  key?: string
  lastUsedAt?: string | null
  expiresAt?: string | null
  revokedAt?: string | null
  createdAt: string
  deleted?: boolean
}

export interface ApiKeyPage {
  items: ApiKeySummary[]
  meta: { currentPage: number; lastPage: number }
}

function authOptions(token: string | null) {
  return { token }
}

export type ApiKeyListFilters = { name?: string; prefix?: string }

export async function listApiKeys(token: string | null, page = 1, filters: ApiKeyListFilters = {}) {
  const extra: Record<string, string> = {}
  if (filters.name?.trim()) extra.name = filters.name.trim()
  if (filters.prefix?.trim()) extra.prefix = filters.prefix.trim()
  const response = await apiRequest<ApiKeyPage>(
    `/api/v1/api-keys?${buildListQuery(page, extra)}`,
    authOptions(token)
  )
  return readItem(response)
}

export async function createApiKey(
  token: string | null,
  payload: { name: string; expiresIn: string }
) {
  const response = await apiRequest<ApiKeySummary>('/api/v1/api-keys', {
    ...authOptions(token),
    method: 'POST',
    body: JSON.stringify(payload),
  })
  return readItem(response)
}

export async function revokeApiKey(token: string | null, id: number) {
  const response = await apiRequest<ApiKeySummary>(`/api/v1/api-keys/${id}`, {
    ...authOptions(token),
    method: 'DELETE',
  })
  return readItem(response)
}
