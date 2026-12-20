import assert from 'node:assert/strict'
import { test } from 'node:test'

import { createJiti } from 'jiti'

const root = new URL('..', import.meta.url).pathname.replace(/\/$/, '')
const jiti = createJiti(import.meta.url, { alias: { '@': `${root}/src` } })
const { ApiError, apiRequest, setRuntimeEmbedAuth, setUnauthorizedHandler } = await jiti.import(
  '@api-starter-kit/api-client/api'
)

function mockFetchOnce(status, body = { message: 'Unauthorized' }) {
  const originalFetch = globalThis.fetch
  globalThis.fetch = async () =>
    new Response(JSON.stringify(body), {
      status,
      headers: { 'Content-Type': 'application/json' },
    })
  return () => {
    globalThis.fetch = originalFetch
  }
}

test('triggers unauthorized handler on 401 for authenticated requests', async () => {
  let triggered = 0
  setUnauthorizedHandler(() => {
    triggered += 1
  })
  const restore = mockFetchOnce(401)
  try {
    await assert.rejects(
      () => apiRequest('/api/v1/account/profile', { token: 'expired-token' }),
      (error) => error instanceof ApiError && error.status === 401
    )
    assert.equal(triggered, 1)
  } finally {
    restore()
    setUnauthorizedHandler(null)
  }
})

test('skips unauthorized handler for anonymous, logout, embed, and opt-out requests', async () => {
  let triggered = 0
  setUnauthorizedHandler(() => {
    triggered += 1
  })
  const restore = mockFetchOnce(401)
  try {
    await assert.rejects(() => apiRequest('/api/v1/auth/login', { method: 'POST' }))
    await assert.rejects(() =>
      apiRequest('/api/v1/account/logout', { method: 'POST', token: 'expired-token' })
    )
    await assert.rejects(() =>
      apiRequest('/api/v1/account/profile', {
        token: 'expired-token',
        skipUnauthorizedHandler: true,
      })
    )
    setRuntimeEmbedAuth({ apiKey: 'key', sessionId: 'session' })
    await assert.rejects(() =>
      apiRequest('/api/v1/ai-chat/conversations', { token: 'expired-token' })
    )
    assert.equal(triggered, 0)
  } finally {
    restore()
    setRuntimeEmbedAuth(null)
    setUnauthorizedHandler(null)
  }
})
