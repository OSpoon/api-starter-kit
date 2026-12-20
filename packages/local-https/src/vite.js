import { existsSync, readFileSync } from 'node:fs'
import { Agent as HttpsAgent } from 'node:https'

import { createLocalHttpsCertificates } from './certificates.js'
import { ensureDevHttps, trustDevHttpsCa } from './dev_server.js'
import { isDevHttpsEnabled } from './env.js'

/**
 * @param {NodeJS.ProcessEnv} env
 */
function resolveViteProxyTarget(env) {
  if (env.VITE_DEV_API_PROXY_TARGET) {
    return env.VITE_DEV_API_PROXY_TARGET
  }

  return isDevHttpsEnabled(env) ? 'https://localhost:13333' : 'http://localhost:13333'
}

/**
 * @param {NodeJS.ProcessEnv} env
 */
function createViteApiProxy(env) {
  const target = resolveViteProxyTarget(env)
  if (!target.startsWith('https://')) {
    return { target, changeOrigin: /** @type {const} */ (true) }
  }

  const state = ensureDevHttps(env)
  trustDevHttpsCa(state)
  if (!state.enabled || !state.caPath || !existsSync(state.caPath)) {
    return { target, changeOrigin: /** @type {const} */ (true) }
  }

  return {
    target,
    changeOrigin: /** @type {const} */ (true),
    secure: true,
    agent: new HttpsAgent({ ca: readFileSync(state.caPath) }),
  }
}

/**
 * @param {NodeJS.ProcessEnv} [env]
 */
export function createViteDevServer(env = process.env) {
  const material = createLocalHttpsCertificates(env)

  return {
    https: {
      key: readFileSync(material.keyPath),
      cert: readFileSync(material.certPath),
    },
    proxy: {
      '/api/v1': createViteApiProxy(env),
    },
  }
}
