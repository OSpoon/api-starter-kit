import {
  ApiError,
  apiRequestCredentials,
  apiRequestHeaders,
  notifyUnauthorized,
} from '@api-starter-kit/api-client/api'
import { readSseEvents } from '@api-starter-kit/api-client/sse'
import { tuyau } from '@api-starter-kit/api-client/tuyau'

const streamPath = tuyau.urlFor('backend_logs.live')

export async function streamBackendLogs(
  token: string | null,
  onLine: (line: string) => void,
  onConnected: () => void,
  signal: AbortSignal
) {
  const headers = apiRequestHeaders(streamPath, { Accept: 'text/event-stream' })
  if (token) headers.set('Authorization', `Bearer ${token}`)

  const response = await fetch(streamPath, {
    headers,
    credentials: apiRequestCredentials(streamPath),
    signal,
  })

  if (!response.ok || !response.body) {
    if (response.status === 401) {
      notifyUnauthorized(streamPath, token)
    }
    const payload = await response.json().catch(() => null)
    throw new ApiError(payload?.message ?? 'Log stream request failed', response.status)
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
