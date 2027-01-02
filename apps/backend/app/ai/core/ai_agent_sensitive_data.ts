const WEBHOOK_SENSITIVE_SUFFIXES = new Set([
  'url',
  'uri',
  'endpoint',
  'secret',
  'token',
  'key',
  'signature',
  'sig',
  'header',
  'auth',
])

const COOKIE_SENSITIVE_NEIGHBORS = new Set([
  'set',
  'header',
  'value',
  'raw',
  'session',
  'auth',
  'jar',
  'string',
  'str',
])

const SIGNATURE_SENSITIVE_PREFIXES = new Set([
  'x',
  'hmac',
  'webhook',
  'api',
  'auth',
  'request',
  'req',
  'response',
  'res',
  'jwt',
  'jws',
  'aws',
  's3',
  'hub',
  'sha',
  'sha256',
  'sha1',
  'md5',
  'rsa',
  'ecdsa',
  'ed25519',
  'sig',
  'mac',
  'digest',
  'header',
  'payload',
  'body',
  'token',
  'stripe',
  'github',
  'slack',
  'wecom',
  'wechat',
])

const TOKEN_USAGE_WORDS = new Set([
  'count',
  'limit',
  'budget',
  'max',
  'total',
  'prompt',
  'completion',
  'input',
  'output',
  'cached',
  'usage',
  'used',
  'remaining',
  'window',
  'context',
  'rate',
])

const TOKEN_SECRET_MODIFIERS = new Set([
  'access',
  'refresh',
  'auth',
  'api',
  'session',
  'bearer',
  'secret',
  'csrf',
  'xsrf',
  'id',
  'reset',
  'verify',
  'verification',
  'invite',
  'magic',
  'recovery',
  'bot',
  'webhook',
  'encrypted',
])

function splitSensitiveKeyTokens(key: string): string[] {
  return key
    .replace(/([a-z0-9])([A-Z])/g, '$1_$2')
    .replace(/([A-Z]+)([A-Z][a-z])/g, '$1_$2')
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean)
}

export function isSensitiveAiAgentKey(key: string): boolean {
  const normalized = key.replace(/[^a-z0-9]/gi, '').toLowerCase()
  if (
    /password|passwd|passphrase|secret|authorization|credential|privatekey|recoverycode|onetimepassword/.test(
      normalized
    )
  ) {
    return true
  }
  const tokens = splitSensitiveKeyTokens(key)
  if (normalized.includes('token')) {
    const isUsageTokenField =
      tokens.some((token) => token === 'token' || token === 'tokens') &&
      tokens.some((token) => TOKEN_USAGE_WORDS.has(token)) &&
      !tokens.some((token) => TOKEN_SECRET_MODIFIERS.has(token))
    if (!isUsageTokenField) return true
  }
  if (
    normalized.includes('apikey') ||
    ['accesskey', 'clientkey', 'keyhash', 'webhook', 'cookie', 'cookies', 'signature'].includes(
      normalized
    )
  ) {
    return true
  }
  if (tokens.includes('otp') || tokens.includes('totp')) return true
  if (tokens.at(-1) === 'pass') return true
  if (tokens.includes('auth') && tokens.includes('header')) return true
  if (tokens.some((token, index) => token === 'session' && tokens[index + 1] === 'id')) {
    return true
  }
  if (tokens.includes('webhook') && tokens.some((token) => WEBHOOK_SENSITIVE_SUFFIXES.has(token))) {
    return true
  }
  if (
    (tokens.includes('cookie') || tokens.includes('cookies')) &&
    tokens.some((token) => COOKIE_SENSITIVE_NEIGHBORS.has(token))
  ) {
    return true
  }
  if (
    tokens.includes('signature') &&
    tokens.some((token) => SIGNATURE_SENSITIVE_PREFIXES.has(token))
  ) {
    return true
  }
  return false
}

// Redact full Cookie header values up to newline, and Set-Cookie values up to ';' or newline.
const COOKIE_HEADER_PATTERN =
  /(["']?(?<![\w-])set[\s_-]?cookie(?![\w-])["']?\s*[:=]\s*)("(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|[^;\r\n]+)|(["']?(?<![\w-])(?:(?:session|auth)[\s_-])?cookie(?:[\s_-]?(?:header|value|raw|string))?(?![\w-])["']?\s*[:=]\s*)("(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|[^\r\n]+)/gi

export const SENSITIVE_KEY_VALUE_PATTERN =
  /(["']?(?<![\w-])(?:(?:x[-_])?(?:password|passwd|passphrase|(?:[a-z0-9]+[-_])?pass|secret(?:[\s_-]?key)?|token|auth(?:[\s_-]?header|[\s_-]?token)?|authorization|proxy[-_]authorization|api[\s_-]?key|client[\s_-]?secret|access[\s_-]?token|refresh[\s_-]?token|private[\s_-]?key|recovery[\s_-]?codes?|one[\s_-]?time[\s_-]?password|otp(?:[\s_-]?(?:code|secret))?|totp(?:[\s_-]?(?:code|secret))?|session[\s_-]?id|webhook(?:[\s_-]?(?:url|uri|endpoint|secret|token|key|signature|header|auth))?|(?:(?:hmac|webhook|api|auth|request|hub|stripe|github|slack|wecom|wechat)[\s_-]+)*signature))(?:[-_]?(?:256|1|hash))?(?![\w-])["']?)(\s*[:=]\s*)(?!(?:Bearer|Basic)\s+)("(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|[^\s,;}]+)/gi

// Match Basic credentials only inside Authorization / Proxy-Authorization headers,
// and Bearer tokens either in those headers or standalone when the following word
// is not an ordinary English prose noun such as "bearer token".
export const BEARER_TOKEN_PATTERN =
  /((?<=\b(?:proxy[-_])?authorization["']?\s*[:=]\s*["']?)(?:Bearer|Basic)|\bBearer(?=\s+(?!(?:tokens?|auth|authentication|authorization|headers?|schemes?|flows?|formats?|strings?|values?|keys?|prefix|type|fields?|credentials?|mode|grant|based|only|or|and|for|in|is|to|of|with|from|as|on|by|not|if|the|an?)(?:[\s"',;}\])]|$))(?:"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|[^\s"',;}]+)))\s+(?:"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|[^\s"',;}]+)/gi

function replaceWithPreservedQuotes(prefix: string, rawValue: string, placeholder: string) {
  const quote = rawValue[0] === '"' || rawValue[0] === "'" ? rawValue[0] : ''
  if (quote && rawValue.at(-1) === quote && rawValue.length >= 2) {
    return `${prefix}${quote}${placeholder}${quote}`
  }
  return `${prefix}${placeholder}`
}

export function redactAiAgentSensitiveText(value: string, placeholder = '[redacted]') {
  return value
    .replace(BEARER_TOKEN_PATTERN, `$1 ${placeholder}`)
    .replace(
      COOKIE_HEADER_PATTERN,
      (
        _match,
        setCookiePrefix: string | undefined,
        setCookieValue: string | undefined,
        cookiePrefix: string | undefined,
        cookieValue: string | undefined
      ) =>
        replaceWithPreservedQuotes(
          setCookiePrefix ?? cookiePrefix ?? '',
          setCookieValue ?? cookieValue ?? '',
          placeholder
        )
    )
    .replace(
      SENSITIVE_KEY_VALUE_PATTERN,
      (_match, key: string, separator: string, rawValue: string) =>
        replaceWithPreservedQuotes(`${key}${separator}`, rawValue, placeholder)
    )
}

export function redactAiAgentSensitiveValue(value: unknown, placeholder = '[redacted]'): unknown {
  if (Array.isArray(value))
    return value.map((item) => redactAiAgentSensitiveValue(item, placeholder))
  if (typeof value === 'string') return redactAiAgentSensitiveText(value, placeholder)
  if (!value || typeof value !== 'object') return value
  return Object.fromEntries(
    Object.entries(value).map(([key, item]) => [
      key,
      isSensitiveAiAgentKey(key) ? placeholder : redactAiAgentSensitiveValue(item, placeholder),
    ])
  )
}
