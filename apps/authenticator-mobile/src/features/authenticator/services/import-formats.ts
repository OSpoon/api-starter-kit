import type { TotpAccount, TotpAlgorithm } from './totp.ts'
import {
  encodeBase32,
  isValidSecret,
  normalizeSecret,
  parseOtpAuthUri,
  toOtpAuthUri,
} from './totp.ts'

export type ImportedAccount = Omit<TotpAccount, 'id'>
export type ImportResult = { accounts: ImportedAccount[]; skipped: number }

export class ImportError extends Error {
  readonly reason: 'empty' | 'encrypted' | 'unsupported'

  constructor(reason: 'empty' | 'encrypted' | 'unsupported') {
    super(`import failed: ${reason}`)
    this.reason = reason
    this.name = 'ImportError'
  }
}

const MAX_ACCOUNTS = 10_000
const MIGRATION_PREFIX = 'otpauth-migration://'

// --- Google Authenticator export (otpauth-migration://offline?data=<base64 protobuf>) ---

type Reader = { bytes: Uint8Array; offset: number }

function readVarint(reader: Reader): number {
  let result = 0
  let shift = 0
  for (;;) {
    const byte = reader.bytes[reader.offset++]
    if (byte === undefined || shift > 49) throw new ImportError('unsupported')
    result += (byte & 0x7f) * 2 ** shift
    if ((byte & 0x80) === 0) return result
    shift += 7
  }
}

function readField(reader: Reader): { field: number; value: number | Uint8Array } {
  const tag = readVarint(reader)
  const field = Math.floor(tag / 8)
  const wire = tag % 8
  if (wire === 0) return { field, value: readVarint(reader) }
  if (wire === 2) {
    const length = readVarint(reader)
    const end = reader.offset + length
    if (end > reader.bytes.length) throw new ImportError('unsupported')
    const value = reader.bytes.subarray(reader.offset, end)
    reader.offset = end
    return { field, value }
  }
  throw new ImportError('unsupported')
}

function decodeBase64(value: string): Uint8Array {
  const normalized = value.replace(/ /g, '+').replace(/-/g, '+').replace(/_/g, '/')
  if (!/^[A-Za-z0-9+/]*={0,2}$/.test(normalized)) throw new ImportError('unsupported')
  const binary = atob(normalized.padEnd(Math.ceil(normalized.length / 4) * 4, '='))
  return Uint8Array.from(binary, (character) => character.charCodeAt(0))
}

const utf8 = new TextDecoder('utf-8', { fatal: true })
const MIGRATION_ALGORITHMS: Record<number, TotpAlgorithm> = { 1: 'SHA1', 2: 'SHA256', 3: 'SHA512' }

function parseMigrationEntry(bytes: Uint8Array): ImportedAccount | undefined {
  const reader: Reader = { bytes, offset: 0 }
  let secret: Uint8Array = new Uint8Array()
  let name = ''
  let issuer = ''
  let algorithm = 1
  let digits = 1
  let type = 2
  let counter = 0
  while (reader.offset < bytes.length) {
    const { field, value } = readField(reader)
    if (field === 1 && value instanceof Uint8Array) secret = value
    else if (field === 2 && value instanceof Uint8Array) name = utf8.decode(value)
    else if (field === 3 && value instanceof Uint8Array) issuer = utf8.decode(value)
    else if (field === 4 && typeof value === 'number') algorithm = value
    else if (field === 5 && typeof value === 'number') digits = value
    else if (field === 6 && typeof value === 'number') type = value
    else if (field === 7 && typeof value === 'number') counter = value
  }

  const hash = MIGRATION_ALGORITHMS[algorithm === 0 ? 1 : algorithm]
  if (!hash || (digits !== 1 && digits !== 2 && digits !== 0) || (type !== 1 && type !== 2))
    return undefined
  if (!secret.length) return undefined

  const colon = name.indexOf(':')
  const labelIssuer = colon < 0 ? '' : name.slice(0, colon).trim()
  const account: ImportedAccount = {
    issuer: issuer.trim() || labelIssuer,
    name: (colon < 0 ? name : name.slice(colon + 1)).trim() || issuer.trim(),
    secret: encodeBase32(secret),
    algorithm: hash,
    digits: digits === 2 ? 8 : 6,
    period: 30,
  }
  if (type === 1) {
    account.type = 'hotp'
    account.counter = counter
  }
  return account
}

export function parseGoogleMigration(uri: string): ImportResult {
  let data: string | null
  try {
    const parsed = new URL(uri.trim())
    data = parsed.searchParams.get('data')
  } catch {
    throw new ImportError('unsupported')
  }
  if (!data) throw new ImportError('unsupported')

  const reader: Reader = { bytes: decodeBase64(data), offset: 0 }
  const accounts: ImportedAccount[] = []
  let skipped = 0
  while (reader.offset < reader.bytes.length) {
    const { field, value } = readField(reader)
    if (field !== 1 || !(value instanceof Uint8Array)) continue
    if (accounts.length + skipped >= MAX_ACCOUNTS) throw new ImportError('unsupported')
    const account = parseMigrationEntry(value)
    if (account && account.name) accounts.push(account)
    else skipped += 1
  }
  return { accounts, skipped }
}

// --- Aegis (plain JSON export) and 2FAS (plain JSON export) ---

type Json = Record<string, unknown>
const isObject = (value: unknown): value is Json =>
  Boolean(value) && typeof value === 'object' && !Array.isArray(value)
const str = (value: unknown): string => (typeof value === 'string' ? value.trim() : '')

function toAlgorithm(value: unknown): TotpAlgorithm | undefined {
  const algorithm = str(value).toUpperCase().replace('-', '')
  return algorithm === 'SHA1' || algorithm === 'SHA256' || algorithm === 'SHA512'
    ? algorithm
    : undefined
}

function buildAccount(input: {
  issuer: string
  name: string
  secret: string
  algorithm: unknown
  digits: unknown
  period: unknown
  hotp: boolean
  counter: unknown
  group: string
  favorite: boolean
}): ImportedAccount | undefined {
  const secret = normalizeSecret(input.secret)
  const algorithm = toAlgorithm(input.algorithm ?? 'SHA1')
  const digits = Number(input.digits ?? 6)
  const period = Number(input.period ?? 30)
  const counter = Number(input.counter ?? 0)
  if (!isValidSecret(secret) || !algorithm || (digits !== 6 && digits !== 8)) return undefined
  if (!Number.isInteger(period) || period < 1 || period > 86400) return undefined
  if (input.hotp && (!Number.isSafeInteger(counter) || counter < 0)) return undefined
  const name = input.name || input.issuer
  if (!name) return undefined

  const account: ImportedAccount = { issuer: input.issuer, name, secret, algorithm, digits, period }
  if (input.hotp) {
    account.type = 'hotp'
    account.counter = counter
  }
  if (input.group) account.group = input.group.slice(0, 60)
  if (input.favorite) account.favorite = true
  return account
}

export function parseAegis(root: Json): ImportResult {
  const header = isObject(root.header) ? root.header : {}
  if (typeof root.db === 'string' || (header.slots !== null && header.slots !== undefined))
    throw new ImportError('encrypted')
  const db = root.db
  if (!isObject(db) || !Array.isArray(db.entries)) throw new ImportError('unsupported')

  const groups = new Map<string, string>()
  if (Array.isArray(db.groups)) {
    for (const group of db.groups) {
      if (isObject(group) && str(group.uuid) && str(group.name))
        groups.set(str(group.uuid), str(group.name))
    }
  }

  const accounts: ImportedAccount[] = []
  let skipped = 0
  for (const entry of db.entries.slice(0, MAX_ACCOUNTS)) {
    const info = isObject(entry) && isObject(entry.info) ? entry.info : undefined
    const type = isObject(entry) ? str(entry.type).toLowerCase() : ''
    const groupIds = isObject(entry) && Array.isArray(entry.groups) ? entry.groups : [entry.group]
    const group = groups.get(str(groupIds[0])) ?? ''
    const account =
      isObject(entry) && info && (type === 'totp' || type === 'hotp')
        ? buildAccount({
            issuer: str(entry.issuer),
            name: str(entry.name),
            secret: str(info.secret),
            algorithm: info.algo,
            digits: info.digits,
            period: info.period,
            hotp: type === 'hotp',
            counter: info.counter,
            group,
            favorite: entry.favorite === true,
          })
        : undefined
    if (account) accounts.push(account)
    else skipped += 1
  }
  return { accounts, skipped }
}

export function parse2fas(root: Json): ImportResult {
  if (typeof root.servicesEncrypted === 'string' && !Array.isArray(root.services))
    throw new ImportError('encrypted')
  if (!Array.isArray(root.services)) throw new ImportError('unsupported')

  const groups = new Map<string, string>()
  if (Array.isArray(root.groups)) {
    for (const group of root.groups) {
      if (isObject(group) && str(group.id) && str(group.name))
        groups.set(str(group.id), str(group.name))
    }
  }

  const accounts: ImportedAccount[] = []
  let skipped = 0
  for (const service of root.services.slice(0, MAX_ACCOUNTS)) {
    const otp = isObject(service) && isObject(service.otp) ? service.otp : undefined
    const tokenType = otp ? str(otp.tokenType).toUpperCase() || 'TOTP' : ''
    const account =
      isObject(service) && otp && (tokenType === 'TOTP' || tokenType === 'HOTP')
        ? buildAccount({
            issuer: str(otp.issuer) || str(service.name),
            name: str(otp.account) || str(service.name),
            secret: str(service.secret),
            algorithm: otp.algorithm,
            digits: otp.digits,
            period: otp.period,
            hotp: tokenType === 'HOTP',
            counter: otp.counter,
            group: groups.get(str(service.groupId)) ?? '',
            favorite: false,
          })
        : undefined
    if (account) accounts.push(account)
    else skipped += 1
  }
  return { accounts, skipped }
}

// --- Entry point ---

export function parseImport(contents: string): ImportResult {
  const trimmed = contents.trim()
  if (!trimmed) throw new ImportError('empty')

  if (trimmed.startsWith('{')) {
    let root: unknown
    try {
      root = JSON.parse(trimmed)
    } catch {
      throw new ImportError('unsupported')
    }
    if (!isObject(root)) throw new ImportError('unsupported')
    if ('services' in root || 'servicesEncrypted' in root) return parse2fas(root)
    if ('db' in root) return parseAegis(root)
    throw new ImportError('unsupported')
  }

  const accounts: ImportedAccount[] = []
  let skipped = 0
  const lines = trimmed
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
  if (lines.length > MAX_ACCOUNTS) throw new ImportError('unsupported')
  for (const line of lines) {
    if (line.startsWith(MIGRATION_PREFIX)) {
      const result = parseGoogleMigration(line)
      accounts.push(...result.accounts)
      skipped += result.skipped
    } else if (line.startsWith('otpauth://')) {
      try {
        accounts.push(parseOtpAuthUri(line))
      } catch {
        skipped += 1
      }
    } else {
      throw new ImportError('unsupported')
    }
  }
  if (!accounts.length && !skipped) throw new ImportError('empty')
  return { accounts, skipped }
}

export function isMigrationUri(value: string): boolean {
  return value.trim().startsWith(MIGRATION_PREFIX)
}

export function toOtpAuthExport(accounts: TotpAccount[]): string {
  return accounts.map(toOtpAuthUri).join('\n') + '\n'
}
