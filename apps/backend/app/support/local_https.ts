import { execFileSync } from 'node:child_process'
import { X509Certificate } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { createServer as createHttpsServer } from 'node:https'
import { networkInterfaces } from 'node:os'
import { dirname, resolve } from 'node:path'
import tls from 'node:tls'
import { fileURLToPath } from 'node:url'

const BACKEND_ROOT = fileURLToPath(new URL('../../', import.meta.url))
const DEFAULT_CERT_DIR = resolve(BACKEND_ROOT, 'tmp/https')
const DEFAULT_KEY_PATH = resolve(DEFAULT_CERT_DIR, 'key.pem')
const DEFAULT_CERT_PATH = resolve(DEFAULT_CERT_DIR, 'cert.pem')
const DEFAULT_OPENSSL_CA_KEY_PATH = resolve(DEFAULT_CERT_DIR, 'ca-key.pem')
const DEFAULT_OPENSSL_CA_CERT_PATH = resolve(DEFAULT_CERT_DIR, 'ca.pem')
const OPENSSL_SAN_CONFIG_PATH = resolve(DEFAULT_CERT_DIR, 'openssl-san.cnf')
const OPENSSL_CSR_PATH = resolve(DEFAULT_CERT_DIR, 'server.csr')

export type DevHttpsProvider = 'mkcert' | 'openssl'

export type DevHttpsMaterial = {
  enabled: true
  provider: DevHttpsProvider
  keyPath: string
  certPath: string
  caPath: string | null
  mkcertCaInstalled: boolean
}

export type DevHttpsDisabled = {
  enabled: false
}

export type DevHttpsState = DevHttpsMaterial | DevHttpsDisabled

function readBooleanFlag(value: string | undefined) {
  if (value === undefined || value.trim() === '') {
    return undefined
  }

  const normalized = value.trim().toLowerCase()
  if (['1', 'true', 'yes', 'on'].includes(normalized)) {
    return true
  }
  if (['0', 'false', 'no', 'off'].includes(normalized)) {
    return false
  }

  throw new Error(`Invalid HTTPS_ENABLED value: ${value}`)
}

function commandExists(command: string, args: string[]) {
  try {
    execFileSync(command, args, { stdio: 'ignore' })
    return true
  } catch {
    return false
  }
}

function run(command: string, args: string[]) {
  execFileSync(command, args, { stdio: 'pipe' })
}

function readBackendEnvFile() {
  const envPath = resolve(BACKEND_ROOT, '.env')
  if (!existsSync(envPath)) {
    return {} as Record<string, string>
  }

  const values: Record<string, string> = {}
  for (const rawLine of readFileSync(envPath, 'utf8').split(/\r?\n/)) {
    const line = rawLine.trim()
    if (!line || line.startsWith('#')) {
      continue
    }

    const separator = line.indexOf('=')
    if (separator <= 0) {
      continue
    }

    const key = line.slice(0, separator).trim()
    let value = line.slice(separator + 1).trim()
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1)
    }
    values[key] = value
  }

  return values
}

export function resolveDevHttpsEnv(env: NodeJS.ProcessEnv = process.env) {
  const fileEnv = readBackendEnvFile()
  return {
    NODE_ENV: env.NODE_ENV ?? fileEnv.NODE_ENV,
    HOST: env.HOST ?? fileEnv.HOST,
    HTTPS_ENABLED: env.HTTPS_ENABLED ?? fileEnv.HTTPS_ENABLED,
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

export function resolveDevServerLocalUrl(port: number, env: NodeJS.ProcessEnv = process.env) {
  const host = resolveDevHttpsEnv(env).HOST
  const displayHost =
    !host || host === '0.0.0.0' || host === '::' || host === '[::]' ? 'localhost' : host
  return `${resolveDevServerProtocol(env)}://${displayHost}:${port}`
}

function mkcertCaPath() {
  const caRoot = execFileSync('mkcert', ['-CAROOT'], { encoding: 'utf8' }).trim()
  return resolve(caRoot, 'rootCA.pem')
}

function tryInstallMkcertCa() {
  try {
    execFileSync('mkcert', ['-install'], { stdio: 'pipe', timeout: 15000 })
    return true
  } catch {
    return false
  }
}

export function listLanIpv4Addresses() {
  const addresses = new Set<string>()

  for (const entries of Object.values(networkInterfaces())) {
    for (const entry of entries ?? []) {
      if (entry.internal || entry.family !== 'IPv4') {
        continue
      }
      addresses.add(entry.address)
    }
  }

  return [...addresses]
}

export function listensOnAllInterfaces(host: string | undefined) {
  return !host || host === '0.0.0.0' || host === '::' || host === '[::]'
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

function certificateHosts(env: NodeJS.ProcessEnv = process.env) {
  const hosts = new Set(['localhost', '127.0.0.1', '::1', ...listLanIpv4Addresses()])
  const host = resolveDevHttpsEnv(env).HOST?.replace(/^\[|\]$/g, '')
  if (host && !listensOnAllInterfaces(host)) {
    hosts.add(host)
  }
  return [...hosts]
}

function certificateIssuedByCa(certPath: string, caPath: string | null) {
  if (!caPath || !existsSync(certPath) || !existsSync(caPath)) {
    return false
  }

  const certificate = new X509Certificate(readFileSync(certPath))
  const certificateAuthority = new X509Certificate(readFileSync(caPath))
  return certificate.checkIssued(certificateAuthority)
}

function certificateCoversHosts(certPath: string, hosts: string[]) {
  if (!existsSync(certPath)) {
    return false
  }

  const certificate = new X509Certificate(readFileSync(certPath))
  return hosts.every((host) => {
    if (host.includes(':') || /^\d+\.\d+\.\d+\.\d+$/.test(host)) {
      return certificate.checkIP(host) !== undefined
    }
    return certificate.checkHost(host) !== undefined
  })
}

function opensslSanList(hosts: string[]) {
  return hosts
    .map((host) =>
      host.includes(':') || /^\d+\.\d+\.\d+\.\d+$/.test(host) ? `IP:${host}` : `DNS:${host}`
    )
    .join(',')
}

function ensureMkcertCertificates(
  keyPath: string,
  certPath: string,
  env: NodeJS.ProcessEnv = process.env
) {
  mkdirSync(dirname(keyPath), { recursive: true })
  const mkcertCaInstalled = tryInstallMkcertCa()
  let caPath: string | null = null
  try {
    const resolvedCaPath = mkcertCaPath()
    caPath = existsSync(resolvedCaPath) ? resolvedCaPath : null
  } catch {
    caPath = null
  }

  const hosts = certificateHosts(env)
  if (
    !certificateCoversHosts(certPath, hosts) ||
    !existsSync(keyPath) ||
    !certificateIssuedByCa(certPath, caPath)
  ) {
    run('mkcert', ['-cert-file', certPath, '-key-file', keyPath, ...hosts])
  }

  return {
    provider: 'mkcert' as const,
    caPath,
    mkcertCaInstalled,
  }
}

function ensureOpensslCertificates(
  keyPath: string,
  certPath: string,
  env: NodeJS.ProcessEnv = process.env
) {
  mkdirSync(DEFAULT_CERT_DIR, { recursive: true })

  if (!existsSync(DEFAULT_OPENSSL_CA_KEY_PATH) || !existsSync(DEFAULT_OPENSSL_CA_CERT_PATH)) {
    run('openssl', [
      'req',
      '-x509',
      '-newkey',
      'rsa:2048',
      '-sha256',
      '-days',
      '825',
      '-nodes',
      '-keyout',
      DEFAULT_OPENSSL_CA_KEY_PATH,
      '-out',
      DEFAULT_OPENSSL_CA_CERT_PATH,
      '-subj',
      '/CN=API Starter Kit Local CA',
    ])
  }

  const hosts = certificateHosts(env)
  if (!certificateCoversHosts(certPath, hosts) || !existsSync(keyPath)) {
    writeFileSync(
      OPENSSL_SAN_CONFIG_PATH,
      [
        'basicConstraints=CA:FALSE',
        'keyUsage=digitalSignature,keyEncipherment',
        'extendedKeyUsage=serverAuth',
        `subjectAltName=${opensslSanList(hosts)}`,
        '',
      ].join('\n')
    )

    run('openssl', [
      'req',
      '-newkey',
      'rsa:2048',
      '-nodes',
      '-keyout',
      keyPath,
      '-out',
      OPENSSL_CSR_PATH,
      '-subj',
      '/CN=localhost',
    ])
    run('openssl', [
      'x509',
      '-req',
      '-in',
      OPENSSL_CSR_PATH,
      '-CA',
      DEFAULT_OPENSSL_CA_CERT_PATH,
      '-CAkey',
      DEFAULT_OPENSSL_CA_KEY_PATH,
      '-CAcreateserial',
      '-out',
      certPath,
      '-days',
      '825',
      '-sha256',
      '-extfile',
      OPENSSL_SAN_CONFIG_PATH,
    ])
  }

  return {
    provider: 'openssl' as const,
    caPath: DEFAULT_OPENSSL_CA_CERT_PATH,
    mkcertCaInstalled: false,
  }
}

export function ensureDevHttps(env: NodeJS.ProcessEnv = process.env): DevHttpsState {
  if (!isDevHttpsEnabled(env)) {
    return { enabled: false }
  }

  const keyPath = DEFAULT_KEY_PATH
  const certPath = DEFAULT_CERT_PATH

  mkdirSync(DEFAULT_CERT_DIR, { recursive: true })

  const generated = commandExists('mkcert', ['-help'])
    ? ensureMkcertCertificates(keyPath, certPath, env)
    : commandExists('openssl', ['version'])
      ? ensureOpensslCertificates(keyPath, certPath, env)
      : null

  if (!generated) {
    throw new Error(
      'HTTPS is enabled, but neither mkcert nor openssl is available to create certificates'
    )
  }

  if (!existsSync(keyPath) || !existsSync(certPath)) {
    throw new Error(`HTTPS certificate generation failed: ${keyPath}, ${certPath}`)
  }

  return {
    enabled: true,
    provider: generated.provider,
    keyPath,
    certPath,
    caPath: generated.caPath,
    mkcertCaInstalled: generated.mkcertCaInstalled,
  }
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
