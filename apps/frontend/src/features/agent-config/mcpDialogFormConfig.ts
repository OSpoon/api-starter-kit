import type { AgentMcpConfigurationDocument } from '@/features/agent-config/api'

export type KeyValue = { name: string; value: string }

export function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

export function keyValueRows(value: unknown): KeyValue[] {
  return isRecord(value)
    ? Object.entries(value).map(([name, secret]) => ({
        name,
        value: typeof secret === 'string' ? secret : '',
      }))
    : []
}

export function savedKeyRows(value: unknown): KeyValue[] {
  return Array.isArray(value)
    ? value
        .filter((name): name is string => typeof name === 'string')
        .map((name) => ({ name, value: '' }))
    : []
}

export function configValues(configuration: AgentMcpConfigurationDocument, name: string | null) {
  const current = name ? configuration.mcpServers[name] : undefined
  const isHttp = Boolean(
    current && (current.type === 'http' || current.type === 'streamable-http' || 'url' in current)
  )
  const record = (current ?? {}) as Record<string, unknown>
  const currentArgs = Array.isArray(record.args)
    ? record.args.filter((value): value is string => typeof value === 'string')
    : []
  const currentEnvironment = record.env ?? record.environment
  const currentHeaders = record.headers
  const environmentRows = keyValueRows(currentEnvironment)
  const headerRows = keyValueRows(currentHeaders)
  return {
    quickInput: '',
    type: isHttp ? ('http' as const) : ('stdio' as const),
    name: name ?? '',
    command: typeof record.command === 'string' ? record.command : '',
    url: typeof record.url === 'string' ? record.url : '',
    args: currentArgs.map((value) => ({ value })),
    env: [
      ...environmentRows,
      ...savedKeyRows(record.environmentKeys).filter(
        ({ name }) => !environmentRows.some((row) => row.name === name)
      ),
    ],
    headers: [
      ...headerRows,
      ...savedKeyRows(record.headerNames).filter(
        ({ name }) => !headerRows.some((row) => row.name === name)
      ),
      { name: '', value: '' },
    ],
  }
}

export function parseServerInput(
  input: string
): { name?: string; configuration: Record<string, unknown>; error?: 'multiple' } | null {
  const value = input.trim()
  if (!value) return null
  if (/^https?:\/\//i.test(value)) return { configuration: { type: 'http', url: value } }

  if (value.startsWith('{')) {
    let parsed: unknown
    try {
      parsed = JSON.parse(value)
    } catch {
      return null
    }
    if (!isRecord(parsed)) return null
    if (isRecord(parsed.mcpServers)) {
      const entries = Object.entries(parsed.mcpServers)
      if (entries.length !== 1 || !isRecord(entries[0]?.[1])) {
        return { configuration: {}, error: 'multiple' }
      }
      return { name: entries[0]![0], configuration: entries[0]![1] }
    }
    if ('command' in parsed || 'url' in parsed) return { configuration: parsed }
    const entries = Object.entries(parsed)
    if (entries.length === 1 && isRecord(entries[0]?.[1])) {
      return { name: entries[0]![0], configuration: entries[0]![1] }
    }
    return null
  }

  // shortcut: pasted commands split on whitespace; use argument rows for values containing spaces.
  const [command, ...commandArgs] = value.split(/\s+/)
  return command ? { configuration: { type: 'stdio', command, args: commandArgs } } : null
}
