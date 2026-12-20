import type { Agent as HttpsAgent } from 'node:https'

export interface ViteApiProxyConfig {
  target: string
  changeOrigin: true
  secure?: boolean
  agent?: HttpsAgent
}

export interface ViteDevHttpsServerConfig {
  https: {
    key: Buffer
    cert: Buffer
  }
  proxy: {
    '/api/v1': ViteApiProxyConfig
  }
}

export function createViteDevServer(env?: NodeJS.ProcessEnv): ViteDevHttpsServerConfig
