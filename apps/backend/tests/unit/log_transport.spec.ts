import { mkdtemp, readdir, readlink, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'

import { test } from '@japa/runner'

test('file logging survives an unavailable directory and rotates across restarts', async ({
  assert,
  cleanup,
}) => {
  const transportUrl = new URL('../../log-transport.mjs', import.meta.url)
  const { default: transport } = await import(transportUrl.href)
  const dir = await mkdtemp(join(tmpdir(), 'log-rotation-'))
  cleanup(() => rm(dir, { recursive: true, force: true }))
  const blocked = join(dir, 'blocked')
  await writeFile(blocked, '')
  const fallback = await transport({ file: join(blocked, 'backend') })
  fallback.write('record')
  fallback.end()
  for (let restart = 0; restart < 2; restart++) {
    const sink = await transport({
      file: join(dir, 'backend'),
      frequency: 'daily',
      dateFormat: 'yyyy-MM-dd',
      size: 0.001,
      limit: { count: 3, removeOtherLogFiles: true },
      symlink: true,
      sync: true,
    })
    for (let i = 0; i < 4; i++) {
      sink.write('x'.repeat(2000) + '\n')
      await sleep(60)
    }
    sink.end()
    const entries = await readdir(dir)
    const logs = entries
      .filter((name) => name.startsWith('backend.'))
      .sort((a, b) => a.localeCompare(b, 'en', { numeric: true }))
    assert.lengthOf(logs, 3)
    const current = await readlink(join(dir, 'current.log'))
    assert.equal(current, logs.at(-1))
    assert.isTrue(current.endsWith(restart === 0 ? '.5.log' : '.9.log'))
  }
})
