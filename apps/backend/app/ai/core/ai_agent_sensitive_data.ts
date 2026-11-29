export function redactAiAgentSensitiveText(value: string) {
  return value
    .replace(/\bBearer\s+\S+/gi, 'Bearer [redacted]')
    .replace(
      /\b(password|secret|token|authorization|api[\s_-]?key|cookie|webhook)(\s*[:=]\s*)(?:"[^"]*"|'[^']*'|[^\s,;]+)/gi,
      '$1$2[redacted]'
    )
}

export function redactAiAgentSensitiveValue(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(redactAiAgentSensitiveValue)
  if (typeof value === 'string') return redactAiAgentSensitiveText(value)
  if (!value || typeof value !== 'object') return value
  return Object.fromEntries(
    Object.entries(value).map(([key, item]) => [
      key,
      /password|secret|token|api.?key|credential|authorization|webhook/i.test(key)
        ? '[redacted]'
        : redactAiAgentSensitiveValue(item),
    ])
  )
}
