import { execFileSync } from 'node:child_process'
import { X509Certificate } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { networkInterfaces } from 'node:os'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

import { resolveDevHttpsEnv } from './env.js'

const BACKEND_ROOT = fileURLToPath(new URL('../../../apps/backend', import.meta.url))
const DEFAULT_CERT_DIR = resolve(BACKEND_ROOT, 'tmp/https')
const DEFAULT_KEY_PATH = resolve(DEFAULT_CERT_DIR, 'key.pem')
const DEFAULT_CERT_PATH = resolve(DEFAULT_CERT_DIR, 'cert.pem')
const DEFAULT_OPENSSL_CA_KEY_PATH = resolve(DEFAULT_CERT_DIR, 'ca-key.pem')
const DEFAULT_OPENSSL_CA_CERT_PATH = resolve(DEFAULT_CERT_DIR, 'ca.pem')
const OPENSSL_SAN_CONFIG_PATH = resolve(DEFAULT_CERT_DIR, 'openssl-san.cnf')
const OPENSSL_CSR_PATH = resolve(DEFAULT_CERT_DIR, 'server.csr')

/**
 * @param {string} command
 * @param {string[]} args
 */
function commandExists(command, args) {
  try {
    execFileSync(command, args, { stdio: 'ignore' })
    return true
  } catch {
    return false
  }
}

/**
 * @param {string} command
 * @param {string[]} args
 */
function run(command, args) {
  execFileSync(command, args, { stdio: 'pipe' })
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
  /** @type {Set<string>} */
  const addresses = new Set()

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

/**
 * @param {string | undefined} host
 */
export function listensOnAllInterfaces(host) {
  return !host || host === '0.0.0.0' || host === '::' || host === '[::]'
}

/**
 * @param {NodeJS.ProcessEnv} [env]
 */
function certificateHosts(env = process.env) {
  const hosts = new Set(['localhost', '127.0.0.1', '::1', ...listLanIpv4Addresses()])
  const host = resolveDevHttpsEnv(env).HOST?.replace(/^\[|\]$/g, '')
  if (host && !listensOnAllInterfaces(host)) {
    hosts.add(host)
  }
  return [...hosts]
}

/**
 * @param {string} certPath
 * @param {string | null} caPath
 */
function certificateIssuedByCa(certPath, caPath) {
  if (!caPath || !existsSync(certPath) || !existsSync(caPath)) {
    return false
  }

  const certificate = new X509Certificate(readFileSync(certPath))
  const certificateAuthority = new X509Certificate(readFileSync(caPath))
  return certificate.checkIssued(certificateAuthority)
}

/**
 * @param {string} certPath
 * @param {string[]} hosts
 */
function certificateCoversHosts(certPath, hosts) {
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

/**
 * @param {string[]} hosts
 */
function opensslSanList(hosts) {
  return hosts
    .map((host) =>
      host.includes(':') || /^\d+\.\d+\.\d+\.\d+$/.test(host) ? `IP:${host}` : `DNS:${host}`
    )
    .join(',')
}

/**
 * @param {string} keyPath
 * @param {string} certPath
 * @param {NodeJS.ProcessEnv} [env]
 */
function ensureMkcertCertificates(keyPath, certPath, env = process.env) {
  mkdirSync(dirname(keyPath), { recursive: true })
  const mkcertCaInstalled = tryInstallMkcertCa()
  /** @type {string | null} */
  let caPath = null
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
    provider: /** @type {const} */ ('mkcert'),
    caPath,
    mkcertCaInstalled,
  }
}

/**
 * @param {string} keyPath
 * @param {string} certPath
 * @param {NodeJS.ProcessEnv} [env]
 */
function ensureOpensslCertificates(keyPath, certPath, env = process.env) {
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
    provider: /** @type {const} */ ('openssl'),
    caPath: DEFAULT_OPENSSL_CA_CERT_PATH,
    mkcertCaInstalled: false,
  }
}

/**
 * @param {NodeJS.ProcessEnv} [env]
 * @returns {import('./certificates.d.ts').DevHttpsMaterial}
 */
export function createLocalHttpsCertificates(env = process.env) {
  const keyPath = DEFAULT_KEY_PATH
  const certPath = DEFAULT_CERT_PATH

  mkdirSync(DEFAULT_CERT_DIR, { recursive: true })

  const generated = commandExists('mkcert', ['-help'])
    ? ensureMkcertCertificates(keyPath, certPath, env)
    : commandExists('openssl', ['version'])
      ? ensureOpensslCertificates(keyPath, certPath, env)
      : null

  if (!generated) {
    throw new Error('Neither mkcert nor openssl is available to create local HTTPS certificates')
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
