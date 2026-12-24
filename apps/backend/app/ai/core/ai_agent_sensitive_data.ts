export const SENSITIVE_KEY_VALUE_PATTERN =
  /\b(password|passwd|pass|secret|token|authorization|api[\s_-]?key|client[\s_-]?secret|access[\s_-]?token|refresh[\s_-]?token|private[\s_-]?key|cookie|webhook)(\s*[:=]\s*)(?:"[^"]*"|'[^']*'|[^\s,;]+)/gi

export const BEARER_TOKEN_PATTERN = /\bBearer\s+\S+/gi

export function redactAiAgentSensitiveText(value: string, placeholder = '[redacted]') {
  return value
    .replace(BEARER_TOKEN_PATTERN, `Bearer ${placeholder}`)
    .replace(SENSITIVE_KEY_VALUE_PATTERN, `$1$2${placeholder}`)
}

export function redactAiAgentSensitiveValue(value: unknown, placeholder = '[redacted]'): unknown {
  if (Array.isArray(value))
    return value.map((item) => redactAiAgentSensitiveValue(item, placeholder))
  if (typeof value === 'string') return redactAiAgentSensitiveText(value, placeholder)
  if (!value || typeof value !== 'object') return value
  return Object.fromEntries(
    Object.entries(value).map(([key, item]) => [
      key,
      /password|secret|token|api.?key|credential|authorization|webhook/i.test(key)
        ? placeholder
        : redactAiAgentSensitiveValue(item, placeholder),
    ])
  )
}
