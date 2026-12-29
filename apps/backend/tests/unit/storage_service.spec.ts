import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { test } from '@japa/runner'

import { createLocalMediaDisk, isStorageNotFoundError } from '#services/storage_service'

test.group('Storage service (local fs drive)', () => {
  test('puts, checks existence, reads bytes, and deletes a file', async ({ assert }) => {
    const rootDir = await mkdtemp(join(tmpdir(), 'api-starter-storage-'))
    const disk = createLocalMediaDisk(rootDir)
    const key = 'images/sample.png'
    const payload = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])

    try {
      assert.isFalse(await disk.exists(key))

      await disk.put(key, payload, { contentType: 'image/png' })
      assert.isTrue(await disk.exists(key))

      const readBack = await disk.getBytes(key)
      assert.deepEqual(Buffer.from(readBack), payload)

      await disk.delete(key)
      assert.isFalse(await disk.exists(key))
    } finally {
      await rm(rootDir, { recursive: true, force: true })
    }
  })

  test('identifies missing file errors from local fs drive', async ({ assert }) => {
    const rootDir = await mkdtemp(join(tmpdir(), 'api-starter-storage-'))
    const disk = createLocalMediaDisk(rootDir)

    try {
      let caughtError: unknown = null
      try {
        await disk.getBytes('images/does-not-exist.png')
      } catch (error) {
        caughtError = error
      }

      assert.isNotNull(caughtError)
      assert.isTrue(isStorageNotFoundError(caughtError))
      assert.isFalse(isStorageNotFoundError(new Error('unexpected')))
    } finally {
      await rm(rootDir, { recursive: true, force: true })
    }
  })
})
