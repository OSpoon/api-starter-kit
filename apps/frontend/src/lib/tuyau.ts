import { registry } from '@api-starter-kit/backend/registry'
import { createTuyau, TuyauHTTPError } from '@tuyau/core/client'

import {
  ApiError,
  apiRequestCredentials,
  apiRequestHeaders,
  apiUrl,
  notifyUnauthorized,
} from '@/lib/api'

const VIRTUAL_ORIGIN = 'http://tuyau.local'

interface ErrorPayload {
  message?: string
  errors?: Array<{ message?: string }>
}

function extractErrorMessage(payload: unknown, fallback: string) {
  const error = payload as ErrorPayload | null | undefined
  return error?.errors?.[0]?.message ?? error?.message ?? fallback
}

function extractBearerToken(headers: Headers) {
  const auth = headers.get('Authorization')
  if (!auth?.startsWith('Bearer ')) return null
  return auth.slice('Bearer '.length).trim() || null
}

function normalizePath(input: RequestInfo | URL): string {
  const raw =
    typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url
  if (raw.startsWith(VIRTUAL_ORIGIN)) {
    return raw.slice(VIRTUAL_ORIGIN.length) || '/'
  }
  return raw
}

const tuyauFetch: typeof fetch = async (input, init) => {
  const path = normalizePath(input)
  const isRequest = input instanceof Request
  const mergedHeaders = apiRequestHeaders(
    path,
    init?.headers ?? (isRequest ? input.headers : undefined)
  )
  const bearerToken = extractBearerToken(mergedHeaders)
  const method = init?.method ?? (isRequest ? input.method : undefined)
  const signal = init?.signal ?? (isRequest ? input.signal : undefined)
  const body =
    init?.body !== undefined
      ? init.body
      : isRequest && method && method !== 'GET' && method !== 'HEAD'
        ? await input.clone().arrayBuffer()
        : undefined

  const response = await globalThis.fetch(apiUrl(path), {
    ...init,
    ...(method ? { method } : {}),
    ...(body !== undefined && !(body instanceof ArrayBuffer && body.byteLength === 0)
      ? { body }
      : {}),
    ...(signal ? { signal } : {}),
    credentials: apiRequestCredentials(path, init?.credentials),
    headers: mergedHeaders,
  })

  if (response.status === 401) {
    notifyUnauthorized(path, bearerToken)
  }

  return response
}

export const tuyau = createTuyau({
  baseUrl: VIRTUAL_ORIGIN,
  registry,
  fetch: tuyauFetch,
  retry: 0,
})

export function tuyauAuthHeaders(token?: string | null): Record<string, string> {
  return token ? { Authorization: `Bearer ${token}` } : {}
}

export async function unwrapTuyau<T>(request: Promise<T>): Promise<T> {
  try {
    return await request
  } catch (error) {
    if (error instanceof TuyauHTTPError) {
      const payload = error.response
      throw new ApiError(
        extractErrorMessage(payload, error.message || 'Request failed'),
        error.status ?? 500
      )
    }
    throw error
  }
}
