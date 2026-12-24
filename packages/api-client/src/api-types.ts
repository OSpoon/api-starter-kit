export interface ApiEnvelope<T> {
  data: T
}

export interface PaginationMeta {
  total: number
  perPage: number
  currentPage: number
  lastPage: number
  firstPage?: number
  firstPageUrl?: string | null
  lastPageUrl?: string | null
  nextPageUrl?: string | null
  previousPageUrl?: string | null
}

export interface PaginatedPage<T> {
  items: T[]
  meta: PaginationMeta
}

export function buildListQueryParams(
  page: number,
  filters: Record<string, string | number | boolean | string[] | null | undefined> = {},
  limit = 20
): Record<string, string | number> {
  const query: Record<string, string | number> = { page, limit }
  for (const [key, rawValue] of Object.entries(filters)) {
    if (rawValue === undefined || rawValue === null) continue
    if (Array.isArray(rawValue)) {
      if (rawValue.length > 0) query[key] = rawValue.join(',')
      continue
    }
    if (typeof rawValue === 'string') {
      const trimmed = rawValue.trim()
      if (trimmed) query[key] = trimmed
      continue
    }
    if (typeof rawValue === 'boolean') {
      query[key] = String(rawValue)
      continue
    }
    query[key] = rawValue
  }
  return query
}

export type ApiListPayload<T> = T[] | ApiEnvelope<T[]> | ApiEnvelope<ApiEnvelope<T[]>>

export type ApiItemPayload<T> = T | ApiEnvelope<T>

export function readList<T>(payload: ApiListPayload<T>) {
  if (Array.isArray(payload)) {
    return payload
  }

  if (Array.isArray(payload.data)) {
    return payload.data
  }

  if ('data' in payload.data && Array.isArray(payload.data.data)) {
    return payload.data.data
  }

  return []
}

export function readItem<T>(payload: ApiItemPayload<T>) {
  if (!payload || typeof payload !== 'object') {
    return payload as T
  }

  if ('data' in payload) {
    const data = payload.data
    if (data && typeof data === 'object' && 'data' in data && !Array.isArray(data)) {
      return data.data as T
    }
    return data as T
  }

  return payload as T
}
