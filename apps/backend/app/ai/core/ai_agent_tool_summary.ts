export function summarizeAiAgentToolParameters(input: unknown) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return []
  const summary: Array<{ name: string; type: string }> = []
  for (const [name, value] of Object.entries(input as Record<string, unknown>)) {
    const type = value === null ? 'null' : Array.isArray(value) ? 'array' : typeof value
    summary.push({ name, type })
  }
  return summary
}
