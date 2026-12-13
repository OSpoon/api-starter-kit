import { existsSync, readFileSync } from 'node:fs'
import { Agent as HttpsAgent } from 'node:https'

import { createLocalHttpsCertificates } from './certificates.js'
import { ensureDevHttps, trustDevHttpsCa } from './dev_server.js'
import { isDevHttpsEnabled } from './env.js'

function resolveViteProxyTarget(env: NodeJS.ProcessEnv) {
  if (env.VITE_DEV_API_PROXY_TARGET) {
    return env.VITE_DEV_API_PROXY_TARGET
  }

  return isDevHttpsEnabled(env) ? 'https://localhost:13333' : 'http://localhost:13333'
}

function createViteApiProxy(env: NodeJS.ProcessEnv) {
  const target = resolveViteProxyTarget(env)
  if (!target.startsWith('https://')) {
    return { target, changeOrigin: true as const }
  }

  const state = ensureDevHttps(env)
  trustDevHttpsCa(state)
  if (!state.enabled || !state.caPath || !existsSync(state.caPath)) {
    return { target, changeOrigin: true as const }
  }

  return {
    target,
    changeOrigin: true as const,
    secure: true,
    agent: new HttpsAgent({ ca: readFileSync(state.caPath) }),
  }
}

export function createViteDevServer(env: NodeJS.ProcessEnv = process.env) {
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
