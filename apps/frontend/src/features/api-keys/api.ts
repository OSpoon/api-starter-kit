import { readItem } from '@api-starter-kit/api-client/api-types'
import { tuyau, tuyauAuthHeaders, unwrapTuyau } from '@api-starter-kit/api-client/tuyau'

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

export type ApiKeyListFilters = { name?: string; prefix?: string }

export async function listApiKeys(token: string | null, page = 1, filters: ApiKeyListFilters = {}) {
  const query: Record<string, string | number> = { page, limit: 20 }
  if (filters.name?.trim()) query.name = filters.name.trim()
  if (filters.prefix?.trim()) query.prefix = filters.prefix.trim()
  const response = await unwrapTuyau(
    tuyau.api.apiKeys.index({ query, headers: tuyauAuthHeaders(token) })
  )
  return readItem(response as unknown as ApiKeyPage)
}

export async function createApiKey(
  token: string | null,
  payload: { name: string; expiresIn: string }
) {
  const response = await unwrapTuyau(
    tuyau.api.apiKeys.store({
      body: payload as Parameters<typeof tuyau.api.apiKeys.store>[0]['body'],
      headers: tuyauAuthHeaders(token),
    })
  )
  return readItem(response as unknown as ApiKeySummary)
}

export async function revokeApiKey(token: string | null, id: number) {
  const response = await unwrapTuyau(
    tuyau.api.apiKeys.destroy({
      params: { id },
      headers: tuyauAuthHeaders(token),
    })
  )
  return readItem(response as unknown as ApiKeySummary)
}
