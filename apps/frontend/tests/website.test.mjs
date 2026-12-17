import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'

import { createJiti } from 'jiti'

const root = new URL('..', import.meta.url).pathname.replace(/\/$/, '')
const jiti = createJiti(import.meta.url, { alias: { '@': `${root}/src` } })
const { publicRoutes } = await jiti.import(`${root}/src/router/modules/public.ts`)
const { workbenchRoutes } = await jiti.import(`${root}/src/router/modules/workbench.ts`)
const { createMemoryHistory, createRouter } = await jiti.import('vue-router')

test('website owns the public root while the console keeps its authentication and permission', () => {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [...publicRoutes, ...workbenchRoutes],
  })
  const home = router.resolve('/')
  assert.equal(home.name, 'home')
  assert.equal(home.meta.pageKind, 'utility')
  assert.equal(home.meta.requiresAuth, undefined)
  assert.equal(home.meta.guestOnly, undefined)
  assert.equal(home.meta.permission, undefined)

  const dashboard = router.resolve('/dashboard')
  assert.equal(dashboard.name, 'dashboard')
  assert.equal(dashboard.meta.requiresAuth, true)
  assert.equal(dashboard.meta.permission, 'dashboard:view')
  assert.equal(router.resolve('/workbench').name, 'workbench-root')
  for (const route of workbenchRoutes[0].children) {
    if (!route.name) continue
    const params = Object.fromEntries(
      [...route.path.matchAll(/:([a-zA-Z0-9_]+)/g)].map(([, key]) => [key, '1'])
    )
    assert.equal(router.resolve({ name: route.name, params }).meta.requiresAuth, true)
  }
})

test('website translations cover every platform and have matching keys in both languages', async () => {
  const messages = await Promise.all(
    ['zh-CN', 'en'].map(
      async (locale) =>
        JSON.parse(await readFile(`${root}/src/locales/${locale}.json`, 'utf8')).website
    )
  )
  function keys(value, prefix = '') {
    return Object.entries(value)
      .flatMap(([key, item]) => {
        const path = `${prefix}${key}`
        if (typeof item === 'object') return keys(item, `${path}.`)
        assert.equal(typeof item, 'string')
        assert.ok(item.trim(), path)
        return [path]
      })
      .sort()
  }
  assert.deepEqual(keys(messages[0]), keys(messages[1]))
  for (const message of messages) {
    assert.deepEqual(Object.keys(message.platforms).sort(), [
      'admin',
      'authenticator',
      'desktop',
      'extension',
      'mobile',
      'web',
    ])
  }
})

test('3x assistant screenshots exist for every locale, theme and screen size', async () => {
  for (const locale of ['zh-CN', 'en']) {
    for (const theme of ['light', 'dark']) {
      for (const [device, width, height] of [
        ['desktop', 1180, 680],
        ['mobile', 390, 780],
      ]) {
        const file = await readFile(
          `${root}/src/features/website/assets/assistant-${device}-${locale}-${theme}.png`
        )
        assert.equal(file.subarray(1, 4).toString(), 'PNG')
        assert.equal(file.readUInt32BE(16), width * 3)
        assert.equal(file.readUInt32BE(20), height * 3)
      }
    }
  }
})
