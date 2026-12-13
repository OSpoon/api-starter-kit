import { Env } from '@adonisjs/core/env'

const BACKEND_ROOT = new URL('../../../', import.meta.url)

await Env.create(BACKEND_ROOT, {
  NODE_ENV: Env.schema.enum.optional(['development', 'production', 'test'] as const),
  HOST: Env.schema.string.optional({ format: 'host' }),
  HTTPS_ENABLED: Env.schema.boolean.optional(),
})

function readBooleanFlag(value: string | undefined) {
  return Env.schema.boolean.optional()('HTTPS_ENABLED', value)
}

export function resolveDevHttpsEnv(env: NodeJS.ProcessEnv = process.env) {
  return {
    NODE_ENV: env.NODE_ENV,
    HOST: env.HOST,
    HTTPS_ENABLED: env.HTTPS_ENABLED,
  }
}

export function isDevHttpsEnabled(env: NodeJS.ProcessEnv = process.env) {
  const resolved = resolveDevHttpsEnv(env)
  if (resolved.NODE_ENV === 'production' || resolved.NODE_ENV === 'test') {
    return false
  }

  const flag = readBooleanFlag(resolved.HTTPS_ENABLED)
  return flag ?? resolved.NODE_ENV === 'development'
}

export function resolveDevServerProtocol(env: NodeJS.ProcessEnv = process.env): 'http' | 'https' {
  return isDevHttpsEnabled(env) ? 'https' : 'http'
}
