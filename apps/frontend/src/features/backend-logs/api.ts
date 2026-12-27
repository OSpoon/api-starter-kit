import { ApiError, apiFetchRaw, apiRequest } from '@api-starter-kit/api-client/api'
import { readSseEvents } from '@api-starter-kit/api-client/sse'
import { tuyau } from '@api-starter-kit/api-client/tuyau'

export const logServices = ['api', 'automation', 'wecom', 'feishu', 'dingtalk'] as const
export function fetchLogHistory(
  token: string | null,
  service: (typeof logServices)[number],
  cursor: string | null,
  filters: { keyword: string; levels: string[] },
  signal: AbortSignal
) {
  const query = new URLSearchParams({ service })
  if (filters.keyword) query.set('keyword', filters.keyword)
  if (filters.levels.length) query.set('levels', filters.levels.join(','))
  if (cursor) query.set('cursor', cursor)
  return apiRequest<{ data: { items: string[]; meta: { nextCursor: string | null } } }>(
    tuyau.urlFor('backend_logs.history') + '?' + query,
    { token, signal }
  )
}

const streamPath = tuyau.urlFor('backend_logs.live')

export async function streamBackendLogs(
  token: string | null,
  onLine: (line: string) => void,
  onConnected: () => void,
  signal: AbortSignal
) {
  const response = await apiFetchRaw(streamPath, {
    token,
    accept: 'text/event-stream',
    signal,
    fallbackErrorMessage: 'Log stream request failed',
  })

  if (!response.body) {
    throw new ApiError('Log stream request failed', response.status)
  }

  onConnected()
  await readSseEvents(response.body, (event, data) => {
    const payload = JSON.parse(data) as { line?: unknown; message?: unknown }
    if (event === 'log' && typeof payload.line === 'string') onLine(payload.line)
    if (event === 'error') {
      throw new Error(typeof payload.message === 'string' ? payload.message : 'Log stream failed')
    }
  })
}
