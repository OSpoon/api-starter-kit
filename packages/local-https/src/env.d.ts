export interface DevHttpsEnv {
  NODE_ENV: string | undefined
  HOST: string | undefined
  HTTPS_ENABLED: string | undefined
}

export function resolveDevHttpsEnv(env?: NodeJS.ProcessEnv): DevHttpsEnv
export function isDevHttpsEnabled(env?: NodeJS.ProcessEnv): boolean
export function resolveDevServerProtocol(env?: NodeJS.ProcessEnv): 'http' | 'https'
