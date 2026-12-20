import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const BACKEND_ROOT = fileURLToPath(new URL('../../../apps/backend', import.meta.url))
const TRACKED_KEYS = new Set(['NODE_ENV', 'HOST', 'HTTPS_ENABLED'])

function loadEnvFileIntoProcess(filePath) {
  if (!existsSync(filePath)) {
    return
  }

  const content = readFileSync(filePath, 'utf8')
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim()
    if (!line || line.startsWith('#')) {
      continue
    }

    const eqIndex = line.indexOf('=')
    if (eqIndex <= 0) {
      continue
    }

    const key = line.slice(0, eqIndex).trim()
    if (!TRACKED_KEYS.has(key) || process.env[key] !== undefined) {
      continue
    }

    let value = line.slice(eqIndex + 1).trim()
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1)
    }

    process.env[key] = value
  }
}

loadEnvFileIntoProcess(resolve(BACKEND_ROOT, '.env'))

/**
 * @param {string | undefined} value
 * @returns {boolean | undefined}
 */
function readBooleanFlag(value) {
  if (value === undefined) {
    return undefined
  }

  const normalized = value.trim().toLowerCase()
  if (normalized === '') {
    return undefined
  }
  if (normalized === 'true' || normalized === '1' || normalized === 'yes' || normalized === 'on') {
    return true
  }
  if (normalized === 'false' || normalized === '0' || normalized === 'no' || normalized === 'off') {
    return false
  }

  throw new Error(`Invalid boolean value for HTTPS_ENABLED: "${value}"`)
}

/**
 * @param {NodeJS.ProcessEnv} [env]
 */
export function resolveDevHttpsEnv(env = process.env) {
  return {
    NODE_ENV: env.NODE_ENV,
    HOST: env.HOST,
    HTTPS_ENABLED: env.HTTPS_ENABLED,
  }
}

/**
 * @param {NodeJS.ProcessEnv} [env]
 */
export function isDevHttpsEnabled(env = process.env) {
  const resolved = resolveDevHttpsEnv(env)
  if (resolved.NODE_ENV === 'production' || resolved.NODE_ENV === 'test') {
    return false
  }

  const flag = readBooleanFlag(resolved.HTTPS_ENABLED)
  return flag ?? resolved.NODE_ENV === 'development'
}

/**
 * @param {NodeJS.ProcessEnv} [env]
 * @returns {'http' | 'https'}
 */
export function resolveDevServerProtocol(env = process.env) {
  return isDevHttpsEnabled(env) ? 'https' : 'http'
}
