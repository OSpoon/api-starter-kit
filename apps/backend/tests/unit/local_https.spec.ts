import { X509Certificate } from 'node:crypto'
import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

import { listLanIpv4Addresses } from '@api-starter-kit/local-https/certificates'
import {
  createDevHttpsServerFactory,
  ensureDevHttps,
  listDevServerNetworkUrls,
  resolveDevServerLocalUrl,
} from '@api-starter-kit/local-https/dev-server'
import {
  isDevHttpsEnabled,
  resolveDevHttpsEnv,
  resolveDevServerProtocol,
} from '@api-starter-kit/local-https/env'
import { createViteDevServer } from '@api-starter-kit/local-https/vite'
import { test } from '@japa/runner'

const BACKEND_ROOT = fileURLToPath(new URL('../../', import.meta.url))
const DEFAULT_KEY_PATH = resolve(BACKEND_ROOT, 'tmp/https/key.pem')
const DEFAULT_CERT_PATH = resolve(BACKEND_ROOT, 'tmp/https/cert.pem')

test.group('local https', () => {
  test('loads backend HTTPS flags through Adonis env', ({ assert }) => {
    assert.equal(resolveDevHttpsEnv().NODE_ENV, process.env.NODE_ENV)
    assert.equal(resolveDevHttpsEnv().HOST, process.env.HOST)
    assert.equal(resolveDevHttpsEnv().HTTPS_ENABLED, process.env.HTTPS_ENABLED)
  })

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

  test('reuses generated certificates for the Vite HTTPS server', ({ assert }) => {
    const server = createViteDevServer({
      NODE_ENV: 'test',
      HTTPS_ENABLED: 'false',
    })
    assert.isTrue(server.https.key.length > 0)
    assert.isTrue(server.https.cert.length > 0)
    assert.equal(server.https.key.toString(), readFileSync(DEFAULT_KEY_PATH, 'utf8'))
    assert.equal(server.https.cert.toString(), readFileSync(DEFAULT_CERT_PATH, 'utf8'))
    assert.equal(server.proxy['/api/v1'].target, 'http://localhost:13333')
  }).timeout(20000)

  test('trusts the local CA when proxying Vite to the HTTPS backend', ({ assert }) => {
    const server = createViteDevServer({
      NODE_ENV: 'development',
      HTTPS_ENABLED: 'true',
    })
    assert.equal(server.proxy['/api/v1'].target, 'https://localhost:13333')
    assert.isTrue(server.proxy['/api/v1'].secure)
    assert.isDefined(server.proxy['/api/v1'].agent)
  }).timeout(20000)

  test('honors VITE_DEV_API_PROXY_TARGET for the Vite proxy', ({ assert }) => {
    const server = createViteDevServer({
      NODE_ENV: 'development',
      HTTPS_ENABLED: 'true',
      VITE_DEV_API_PROXY_TARGET: 'https://api.example.local',
    })
    assert.equal(server.proxy['/api/v1'].target, 'https://api.example.local')
  }).timeout(20000)
})
