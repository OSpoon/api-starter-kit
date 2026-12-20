import type { createServer as createHttpsServer, Server } from 'node:https'

import type { DevHttpsMaterial } from './certificates.js'

export type DevHttpsDisabled = {
  enabled: false
}

export type DevHttpsState = DevHttpsMaterial | DevHttpsDisabled

export function resolveDevServerLocalUrl(port: number, env?: NodeJS.ProcessEnv): string
export function listDevServerNetworkUrls(
  port: number,
  protocol: 'http' | 'https',
  host?: string | undefined
): string[]
export function ensureDevHttps(env?: NodeJS.ProcessEnv): DevHttpsState
export function trustDevHttpsCa(state?: DevHttpsState): void
export function createDevHttpsServerFactory(
  state?: DevHttpsState
): ((handler: Parameters<typeof createHttpsServer>[1]) => Server) | undefined
