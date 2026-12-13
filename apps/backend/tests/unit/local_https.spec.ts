import { X509Certificate } from 'node:crypto'
import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

import { test } from '@japa/runner'

import {
  createDevHttpsServerFactory,
  ensureDevHttps,
  isDevHttpsEnabled,
  listDevServerNetworkUrls,
  listLanIpv4Addresses,
  resolveDevServerLocalUrl,
  resolveDevServerProtocol,
} from '#support/local_https'

const BACKEND_ROOT = fileURLToPath(new URL('../../', import.meta.url))
const DEFAULT_KEY_PATH = resolve(BACKEND_ROOT, 'tmp/https/key.pem')
const DEFAULT_CERT_PATH = resolve(BACKEND_ROOT, 'tmp/https/cert.pem')

test.group('local https', () => {
  test('enables HTTPS by default in development', ({ assert }) => {
    assert.isTrue(isDevHttpsEnabled({ NODE_ENV: 'development', HTTPS_ENABLED: 'true' }))
  })

  test('keeps HTTPS off in production and test', ({ assert }) => {
    assert.isFalse(isDevHttpsEnabled({ NODE_ENV: 'production', HTTPS_ENABLED: 'true' }))
    assert.isFalse(isDevHttpsEnabled({ NODE_ENV: 'test', HTTPS_ENABLED: 'true' }))
  })

  test('falls back to HTTP when HTTPS_ENABLED is false', ({ assert }) => {
    assert.isFalse(isDevHttpsEnabled({ NODE_ENV: 'development', HTTPS_ENABLED: 'false' }))
  })

  test('does not create a TLS server factory when HTTPS is disabled', ({ assert }) => {
    assert.isUndefined(
      createDevHttpsServerFactory({
        enabled: false,
      })
    )
  })

  test('generates local certificates in tmp/https when HTTPS is enabled', ({ assert }) => {
    const state = ensureDevHttps({ NODE_ENV: 'development', HTTPS_ENABLED: 'true' })
    assert.isTrue(state.enabled)
    if (!state.enabled) {
      return
    }

    assert.equal(state.keyPath, DEFAULT_KEY_PATH)
    assert.equal(state.certPath, DEFAULT_CERT_PATH)
    assert.isTrue(existsSync(state.keyPath))
    assert.isTrue(existsSync(state.certPath))
    assert.include(['mkcert', 'openssl'], state.provider)

    const certificate = new X509Certificate(readFileSync(state.certPath))
    assert.isDefined(certificate.checkHost('localhost'))
    assert.isDefined(certificate.checkIP('127.0.0.1'))
    for (const address of listLanIpv4Addresses()) {
      assert.isDefined(certificate.checkIP(address))
    }
  }).timeout(20000)

  test('builds a local HTTPS URL for the development banner', ({ assert }) => {
    assert.equal(
      resolveDevServerProtocol({ NODE_ENV: 'development', HTTPS_ENABLED: 'true' }),
      'https'
    )
    assert.equal(
      resolveDevServerLocalUrl(13333, {
        NODE_ENV: 'development',
        HTTPS_ENABLED: 'true',
        HOST: '0.0.0.0',
      }),
      'https://localhost:13333'
    )
    assert.equal(
      resolveDevServerLocalUrl(13333, {
        NODE_ENV: 'development',
        HTTPS_ENABLED: 'false',
        HOST: 'localhost',
      }),
      'http://localhost:13333'
    )
  })

  test('lists LAN HTTPS URLs only when listening on all interfaces', ({ assert }) => {
    const lanAddresses = listLanIpv4Addresses()
    assert.deepEqual(listDevServerNetworkUrls(13333, 'https', 'localhost'), [])
    assert.deepEqual(
      listDevServerNetworkUrls(13333, 'https', '0.0.0.0'),
      lanAddresses.map((address) => `https://${address}:13333`)
    )
  })
})
