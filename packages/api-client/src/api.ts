import type { ClientErrorReport } from './error-monitoring'
const BUILD_API_BASE_URL = import.meta.env.VITE_API_URL ?? ''
let runtimeApiBaseUrl: string | null = null
let runtimeEmbedAuth: { apiKey: string; sessionId: string } | null = null
let unauthorizedHandler: (() => void) | null = null
const aiChatPath = '/api/v1/ai-chat'
const embedAiChatPath = '/api/v1/embed/ai-chat'
const logoutPath = '/api/v1/account/logout'

export class ApiError extends Error {
  constructor(
    message: string,
    public readonly status: number,
    public readonly code?: string,
    traceId?: string | null
  ) {
    super(
      status >= 500 && traceId && /^[\w.:/-]{1,120}$/.test(traceId)
        ? message + ' [traceId: ' + traceId + ']'
        : message
    )
    this.name = 'ApiError'
  }
}

export function setRuntimeApiBaseUrl(baseUrl: string | null) {
  runtimeApiBaseUrl = baseUrl
}

export function setRuntimeEmbedAuth(auth: { apiKey: string; sessionId: string } | null) {
  runtimeEmbedAuth = auth
}

export function hasRuntimeEmbedAuth() {
  return runtimeEmbedAuth !== null
}

export function setUnauthorizedHandler(handler: (() => void) | null) {
  unauthorizedHandler = handler
}

export function notifyUnauthorized(path: string, token?: string | null) {
  if (!token || !unauthorizedHandler) {
    return
  }
  if (runtimeEmbedAuth && isAiChatPath(path)) {
    return
  }
  if (matchesPath(path, logoutPath)) {
    return
  }
  unauthorizedHandler()
}

function matchesPath(path: string, prefix: string) {
  const pathname = path.split('?', 1)[0] ?? path
  return pathname === prefix || pathname.startsWith(`${prefix}/`)
}

function isAiChatPath(path: string) {
  return matchesPath(path, aiChatPath) || matchesPath(path, embedAiChatPath)
}

export function apiRequestHeaders(path: string, headers?: HeadersInit) {
  const result = new Headers(headers)
  if (runtimeEmbedAuth && isAiChatPath(path)) {
    result.set('X-API-Key', runtimeEmbedAuth.apiKey)
    result.set('X-Embed-Session', runtimeEmbedAuth.sessionId)
  }
  return result
}

export function apiRequestCredentials(path: string, credentials?: RequestCredentials) {
  return runtimeEmbedAuth && isAiChatPath(path) ? 'omit' : (credentials ?? 'include')
}

export function apiUrl(path: string) {
  const baseUrl = runtimeApiBaseUrl ?? BUILD_API_BASE_URL
  let normalizedPath = path.startsWith('/') ? path : `/${path}`
  if (runtimeEmbedAuth && matchesPath(normalizedPath, aiChatPath)) {
    normalizedPath = normalizedPath.replace(aiChatPath, embedAiChatPath)
  }

  return `${baseUrl}${normalizedPath}`
}

export interface RequestOptions extends RequestInit {
  token?: string | null
  skipUnauthorizedHandler?: boolean
}

export interface ErrorPayload {
  code?: string
  message?: string
  errors?: Array<{ message?: string }>
}

export function extractApiErrorCode(payload: unknown): string | undefined {
  const error = payload as ErrorPayload | null | undefined
  return typeof error?.code === 'string' && error.code.length > 0 ? error.code : undefined
}

export function extractApiErrorMessage(payload: unknown, fallback: string) {
  const error = payload as ErrorPayload | null | undefined
  return error?.errors?.[0]?.message ?? error?.message ?? fallback
}

export function isConflictError(error: unknown): boolean {
  return error instanceof ApiError && error.status === 409
}

export async function apiFetchRaw(
  path: string,
  options: RequestOptions & { fallbackErrorMessage?: string; accept?: string } = {}
): Promise<Response> {
  const { skipUnauthorizedHandler, fallbackErrorMessage, accept, ...fetchOptions } = options
  const headers = apiRequestHeaders(path, fetchOptions.headers)
  if (accept && !headers.has('Accept')) {
    headers.set('Accept', accept)
  }

  if (
    fetchOptions.body &&
    !(fetchOptions.body instanceof FormData) &&
    !headers.has('Content-Type')
  ) {
    headers.set('Content-Type', 'application/json')
  }

  if (fetchOptions.token) {
    headers.set('Authorization', `Bearer ${fetchOptions.token}`)
  }

  const response = await fetch(apiUrl(path), {
    ...fetchOptions,
    credentials: apiRequestCredentials(path, fetchOptions.credentials),
    headers,
  })

  if (!response.ok) {
    const payload = await response.json().catch(() => null)
    if (response.status === 401 && !skipUnauthorizedHandler) {
      notifyUnauthorized(path, fetchOptions.token)
    }
    throw new ApiError(
      extractApiErrorMessage(payload, fallbackErrorMessage ?? 'Request failed'),
      response.status,
      extractApiErrorCode(payload),
      response.headers.get('x-trace-id')
    )
  }

  return response
}

export async function apiRequest<T>(path: string, options: RequestOptions = {}) {
  const response = await apiFetchRaw(path, { ...options, accept: 'application/json' })
  const payload = response.status === 204 ? null : await response.json().catch(() => null)
  return payload as T
}

export function sendClientDiagnostic(
  report: ClientErrorReport,
  client: 'management' | 'assistant',
  token: string | null
) {
  if (!token || hasRuntimeEmbedAuth()) return
  const name = report.source === 'resource' ? report.info : report.name
  const kind =
    name &&
    [
      'Error',
      'TypeError',
      'SyntaxError',
      'ReferenceError',
      'RangeError',
      'ChunkLoadError',
      'SCRIPT',
      'LINK',
      'IMG',
    ].includes(name)
      ? name
      : 'Other'
  const line = Number(
    report.source === 'window.error' ? report.info : report.stack?.match(/:(\d+):\d+\)?$/m)?.[1]
  )
  // A telemetry failure must never trigger the session-expired handler.
  void fetch(apiUrl('/api/v1/system/logs/client-errors'), {
    method: 'POST',
    credentials: 'omit',
    redirect: 'error',
    referrerPolicy: 'no-referrer',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
    body: JSON.stringify({
      source: report.source,
      client,
      kind,
      line: Number.isInteger(line) && line > 0 && line <= 10000000 ? line : undefined,
    }),
  }).catch(() => undefined)
}
