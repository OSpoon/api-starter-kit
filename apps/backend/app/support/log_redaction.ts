export function safeLogError(error: unknown) {
  if (!(error instanceof Error)) return { name: 'UnknownError' }
  const code = 'code' in error ? error.code : undefined
  return {
    name: /^[\w.]{1,80}$/.test(error.name) ? error.name : 'Error',
    code: typeof code === 'string' && /^[A-Z0-9_]{1,64}$/.test(code) ? code : undefined,
    frames: error.stack
      ?.split('\n')
      .filter((line) => /^ +at .*:\d+:\d+\)?$/.test(line))
      .slice(0, 10)
      .map((line) => line.slice(0, 300)),
  }
}

const maxBodyLogBytes = 16 * 1024
const maxBodyLogDepth = 12
const maxBodyLogNodes = 1_000
const sensitiveFieldNames = new Set([
  'apikey',
  'headers',
  'authorization',
  'bindingcode',
  'birthdate',
  'code',
  'cookie',
  'dateofbirth',
  'email',
  'familyname',
  'firstname',
  'fullname',
  'givenname',
  'lastname',
  'maskedtoken',
  'mobile',
  'name',
  'otp',
  'password',
  'passwd',
  'passphrase',
  'phone',
  'privatekey',
  'recoverycode',
  'secret',
  'session',
  'totp',
  'token',
  'username',
  'webhook',
])
const sensitiveFieldParts = [
  'accesskey',
  'address',
  'authorization',
  'apikey',
  'backupcode',
  'cookie',
  'credential',
  'email',
  'passphrase',
  'password',
  'phone',
  'privatekey',
  'recoverycode',
  'secret',
  'twofactor',
  'verificationcode',
]

function isSensitiveField(key: string) {
  const normalized = key.toLowerCase().replace(/[^a-z0-9]/g, '')
  return (
    sensitiveFieldNames.has(normalized) ||
    sensitiveFieldParts.some((part) => normalized.includes(part)) ||
    normalized.endsWith('apikey') ||
    normalized.endsWith('token') ||
    normalized.endsWith('webhookurl')
  )
}

export function prepareBodyForLog(value: unknown, body = true) {
  if (value === null || value === undefined) return undefined
  let nodes = 0
  let bytes = 0
  const seen = new WeakSet<object>()

  const visit = (current: unknown, key = '', depth = 0): unknown => {
    if (depth > maxBodyLogDepth || ++nodes > maxBodyLogNodes) throw new Error('Log limit')
    if (!body && (key === 'err' || key === 'error' || current instanceof Error))
      return safeLogError(current)
    if (key && (body || depth > 1 || !['name', 'code'].includes(key)) && isSensitiveField(key))
      return '[REDACTED]'
    if (typeof current === 'string') {
      bytes += Buffer.byteLength(current)
      if (bytes > maxBodyLogBytes) throw new Error('Body log limit')
      return current
    }
    if (typeof current === 'function') return undefined
    if (current === null || typeof current !== 'object') return current
    if (Buffer.isBuffer(current) || ArrayBuffer.isView(current)) throw new Error('Binary body')
    if (current instanceof Date) return current.toISOString()
    if (seen.has(current)) throw new Error('Circular body')
    seen.add(current)

    if (Array.isArray(current)) return current.map((item) => visit(item, '', depth + 1))

    return Object.fromEntries(
      Object.entries(current).map(([childKey, childValue]) => {
        bytes += Buffer.byteLength(childKey)
        if (bytes > maxBodyLogBytes) throw new Error('Body log limit')
        return [childKey, visit(childValue, childKey, depth + 1)]
      })
    )
  }

  try {
    const redacted = visit(value)
    const serialized = JSON.stringify(redacted)
    if (!serialized) return undefined
    const size = Buffer.byteLength(serialized)
    return size <= maxBodyLogBytes
      ? redacted
      : { omitted: true, reason: 'body exceeds log size limit', sizeBytes: size }
  } catch {
    return { omitted: true, reason: 'body exceeds log limits or is not JSON-safe' }
  }
}

export function redactLog(record: Record<string, unknown>) {
  return prepareBodyForLog(record, false) as Record<string, unknown>
}
