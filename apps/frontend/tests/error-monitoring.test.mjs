import assert from 'node:assert/strict'
import { test } from 'node:test'

import { createJiti } from 'jiti'

const root = new URL('..', import.meta.url).pathname.replace(/\/$/, '')
const jiti = createJiti(import.meta.url, { alias: { '@': `${root}/src` } })
const { reportClientError, setClientErrorReporter } = await jiti.import(
  '@api-starter-kit/api-client/error-monitoring'
)

test('normalizes errors and rate-limits burst reports', () => {
  const received = []
  setClientErrorReporter((report) => {
    received.push(report)
  })
  try {
    for (let i = 0; i < 15; i += 1) {
      reportClientError(new Error(`boom-${i}`), 'vue', 'mounted hook')
    }
    assert.equal(received.length, 10)
    assert.equal(received[0].source, 'vue')
    assert.equal(received[0].message, 'boom-0')
    assert.equal(received[0].info, 'mounted hook')
    assert.equal(received[0].pathname, '/')
  } finally {
    setClientErrorReporter(null)
  }
})
