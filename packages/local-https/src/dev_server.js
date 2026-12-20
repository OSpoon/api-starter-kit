import { existsSync, readFileSync } from 'node:fs'
import { createServer as createHttpsServer } from 'node:https'
import tls from 'node:tls'

import {
  createLocalHttpsCertificates,
  listensOnAllInterfaces,
  listLanIpv4Addresses,
} from './certificates.js'
import { isDevHttpsEnabled, resolveDevHttpsEnv, resolveDevServerProtocol } from './env.js'

/**
 * @param {number} port
 * @param {NodeJS.ProcessEnv} [env]
 */
export function resolveDevServerLocalUrl(port, env = process.env) {
  const host = resolveDevHttpsEnv(env).HOST
  const displayHost =
    !host || host === '0.0.0.0' || host === '::' || host === '[::]' ? 'localhost' : host
  return `${resolveDevServerProtocol(env)}://${displayHost}:${port}`
}

/**
 * @param {number} port
 * @param {'http' | 'https'} protocol
 * @param {string | undefined} [host]
 */
export function listDevServerNetworkUrls(port, protocol, host = resolveDevHttpsEnv().HOST) {
  if (!listensOnAllInterfaces(host)) {
    return []
  }

  return listLanIpv4Addresses().map((address) => `${protocol}://${address}:${port}`)
}

/**
 * @param {NodeJS.ProcessEnv} [env]
 * @returns {import('./dev_server.d.ts').DevHttpsState}
 */
export function ensureDevHttps(env = process.env) {
  if (!isDevHttpsEnabled(env)) {
    return { enabled: false }
  }

  return createLocalHttpsCertificates(env)
}

/**
 * @param {import('./dev_server.d.ts').DevHttpsState} [state]
 */
export function trustDevHttpsCa(state = ensureDevHttps()) {
  if (!state.enabled || !state.caPath || !existsSync(state.caPath)) {
    return
  }

  const extraCa = readFileSync(state.caPath, 'utf8')
  const current = tls.getCACertificates('default')
  if (!current.includes(extraCa)) {
    tls.setDefaultCACertificates([...current, extraCa])
  }
}

/**
 * @param {import('./dev_server.d.ts').DevHttpsState} [state]
 */
export function createDevHttpsServerFactory(state = ensureDevHttps()) {
  if (!state.enabled) {
    return undefined
  }

  trustDevHttpsCa(state)
  const key = readFileSync(state.keyPath)
  const cert = readFileSync(state.certPath)

  /**
   * @param {Parameters<typeof createHttpsServer>[1]} handler
   */
  return (handler) => createHttpsServer({ key, cert }, handler)
}
