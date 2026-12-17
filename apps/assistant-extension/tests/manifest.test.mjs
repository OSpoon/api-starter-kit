import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'

const manifestPath = new URL('../src/manifest.json', import.meta.url)

test('extension manifest enforces MV3 least-privilege permissions', async () => {
  const manifest = JSON.parse(await readFile(manifestPath, 'utf8'))

  assert.equal(manifest.manifest_version, 3)
  assert.deepEqual(manifest.permissions, ['sidePanel'])
  assert.equal(manifest.side_panel?.default_path, 'sidebar/index.html')
  assert.equal(manifest.host_permissions, undefined)
  assert.deepEqual(manifest.optional_host_permissions, ['https://*/*', 'http://*/*'])
  assert.equal(manifest.content_scripts, undefined)
})
