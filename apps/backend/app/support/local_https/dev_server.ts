import { existsSync, readFileSync } from 'node:fs'
import { createServer as createHttpsServer } from 'node:https'
import tls from 'node:tls'

import type { DevHttpsMaterial } from './certificates.js'
import {
  createLocalHttpsCertificates,
  listensOnAllInterfaces,
  listLanIpv4Addresses,
} from './certificates.js'
import { isDevHttpsEnabled, resolveDevHttpsEnv, resolveDevServerProtocol } from './env.js'

export type DevHttpsDisabled = {
  enabled: false
}

export type DevHttpsState = DevHttpsMaterial | DevHttpsDisabled

export function resolveDevServerLocalUrl(port: number, env: NodeJS.ProcessEnv = process.env) {
  const host = resolveDevHttpsEnv(env).HOST
  const displayHost =
    !host || host === '0.0.0.0' || host === '::' || host === '[::]' ? 'localhost' : host
  return `${resolveDevServerProtocol(env)}://${displayHost}:${port}`
}

export function listDevServerNetworkUrls(
  port: number,
  protocol: 'http' | 'https',
  host: string | undefined = resolveDevHttpsEnv().HOST
) {
  if (!listensOnAllInterfaces(host)) {
    return []
  }

  return listLanIpv4Addresses().map((address) => `${protocol}://${address}:${port}`)
}

export function ensureDevHttps(env: NodeJS.ProcessEnv = process.env): DevHttpsState {
  if (!isDevHttpsEnabled(env)) {
    return { enabled: false }
  }

  return createLocalHttpsCertificates(env)
}

export function trustDevHttpsCa(state: DevHttpsState = ensureDevHttps()) {
  if (!state.enabled || !state.caPath || !existsSync(state.caPath)) {
    return
  }

  const extraCa = readFileSync(state.caPath, 'utf8')
  const current = tls.getCACertificates('default')
  if (!current.includes(extraCa)) {
    tls.setDefaultCACertificates([...current, extraCa])
  }
}

export function createDevHttpsServerFactory(state: DevHttpsState = ensureDevHttps()) {
  if (!state.enabled) {
    return undefined
  }

  trustDevHttpsCa(state)
  const key = readFileSync(state.keyPath)
  const cert = readFileSync(state.certPath)

  return (handler: Parameters<typeof createHttpsServer>[1]) =>
    createHttpsServer({ key, cert }, handler)
}
