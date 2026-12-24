import type { TSchema } from 'typebox'
import { Check } from 'typebox/value'

import type { WorkflowInputField } from '#models/ai_workflow'

/**
 * Resolve nested path expressions like `summary`, `user.name`, or `node1.sources[0].title`.
 * Automatically parses JSON strings when traversing deeper into an object/array.
 */
export function resolveVariablePath(path: string, variables: Record<string, unknown>): unknown {
  const normalized = path.trim().replace(/\[(\d+)\]/g, '.$1')
  const parts = normalized.split('.').filter(Boolean)
  let current: unknown = variables

  for (const part of parts) {
    if (typeof current === 'string') {
      const trimmed = current.trim()
      if (
        (trimmed.startsWith('{') && trimmed.endsWith('}')) ||
        (trimmed.startsWith('[') && trimmed.endsWith(']'))
      ) {
        try {
          current = JSON.parse(trimmed)
        } catch {
          return undefined
        }
      } else {
        return undefined
      }
    }

    if (Array.isArray(current)) {
      const idx = Number(part)
      if (!Number.isInteger(idx) || idx < 0 || idx >= current.length) return undefined
      current = current[idx]
    } else if (current && typeof current === 'object' && part in current) {
      current = (current as Record<string, unknown>)[part]
    } else {
      return undefined
    }
  }

  return current
}

export function interpolateTemplate(template: string, variables: Record<string, unknown>): string {
  return template.replace(/\{\{\s*([a-zA-Z0-9_.\-[\]]+)\s*\}\}/g, (_match, key: string) => {
    const resolved = resolveVariablePath(key, variables)
    if (resolved === undefined || resolved === null) return ''
    return typeof resolved === 'string' ? resolved : JSON.stringify(resolved)
  })
}

const SINGLE_PLACEHOLDER_RE = /^\{\{\s*([a-zA-Z0-9_.\-[\]]+)\s*\}\}$/

function interpolateJsonAst(node: unknown, variables: Record<string, unknown>): unknown {
  if (typeof node === 'string') {
    const exact = SINGLE_PLACEHOLDER_RE.exec(node.trim())
    if (exact && exact[1] && node.trim() === node) {
      const resolved = resolveVariablePath(exact[1], variables)
      return resolved === undefined ? '' : resolved
    }
    return interpolateTemplate(node, variables)
  }
  if (Array.isArray(node)) {
    return node.map((item) => interpolateJsonAst(item, variables))
  }
  if (node && typeof node === 'object') {
    const out: Record<string, unknown> = {}
    for (const [key, value] of Object.entries(node as Record<string, unknown>)) {
      out[key] = interpolateJsonAst(value, variables)
    }
    return out
  }
  return node
}

/**
 * Safely parse a JSON template first, then interpolate `{{path}}` placeholders in leaf strings.
 * Prevents quotes, newlines, or backslashes inside variable values from breaking JSON.parse,
 * and preserves native types (number, boolean, array, object) for exact `"{{path}}"` values.
 */
export function renderJsonTemplate(template: string, variables: Record<string, unknown>): unknown {
  const parsed = JSON.parse(template) as unknown
  return interpolateJsonAst(parsed, variables)
}

function evaluateSingleCondition(trimmed: string, variables: Record<string, unknown>): boolean {
  const containsMatch = /^([a-zA-Z0-9_.\-[\]]+)\s+contains\s+(.+)$/i.exec(trimmed)
  if (containsMatch) {
    const [, key, rawNeedle] = containsMatch
    const actual = interpolateTemplate(`{{${key}}}`, variables)
    const needle = (rawNeedle ?? '').replace(/^['"]|['"]$/g, '').trim()
    return actual.includes(needle)
  }

  const cmpMatch = /^([a-zA-Z0-9_.\-[\]]+)\s*(===|==|!==|!=|>=|<=|>|<)\s*(.+)$/.exec(trimmed)
  if (cmpMatch) {
    const [, key, op, rawExpected] = cmpMatch
    const actual = interpolateTemplate(`{{${key}}}`, variables)
    const expected = (rawExpected ?? '').replace(/^['"]|['"]$/g, '').trim()
    if (op === '===' || op === '==') return actual === expected
    if (op === '!==' || op === '!=') return actual !== expected
    const numActual = Number(actual)
    const numExpected = Number(expected)
    if (!Number.isNaN(numActual) && !Number.isNaN(numExpected)) {
      if (op === '>') return numActual > numExpected
      if (op === '>=') return numActual >= numExpected
      if (op === '<') return numActual < numExpected
      if (op === '<=') return numActual <= numExpected
    }
    return false
  }

  const value = interpolateTemplate(`{{${trimmed}}}`, variables)
  return Boolean(value && value !== 'false' && value !== '0')
}

export function evaluateCondition(
  expression: string | undefined,
  variables: Record<string, unknown>
): boolean {
  if (!expression || !expression.trim()) return true
  const orParts = expression
    .split('||')
    .map((part) => part.trim())
    .filter(Boolean)
  return orParts.some((orPart) =>
    orPart
      .split('&&')
      .map((part) => part.trim())
      .filter(Boolean)
      .every((atom) => evaluateSingleCondition(atom, variables))
  )
}

export function applyStartInputSchema(
  input: Record<string, unknown>,
  schema: WorkflowInputField[] | undefined
): Record<string, unknown> {
  if (!Array.isArray(schema) || schema.length === 0) return { ...input }
  const next: Record<string, unknown> = { ...input }

  for (const field of schema) {
    const key = field.key?.trim()
    if (!key) continue
    let raw = next[key]

    if (
      (raw === undefined || raw === null || raw === '') &&
      field.defaultValue !== undefined &&
      field.defaultValue !== ''
    ) {
      raw = field.defaultValue
    }

    if (raw === undefined || raw === null || raw === '') {
      if (field.required) {
        throw new Error(`缺少必填输入参数「${field.label || key} (${key})」`)
      }
      continue
    }

    if (field.type === 'number') {
      const parsed = Number(raw)
      if (Number.isNaN(parsed)) {
        throw new Error(`输入参数「${field.label || key}」必须是数字`)
      }
      next[key] = parsed
    } else if (field.type === 'boolean') {
      next[key] =
        typeof raw === 'boolean' ? raw : String(raw).toLowerCase() === 'true' || String(raw) === '1'
    } else if (field.type === 'json') {
      if (typeof raw === 'string') {
        try {
          next[key] = JSON.parse(raw)
        } catch {
          throw new Error(`输入参数「${field.label || key}」不是合法 JSON`)
        }
      } else {
        next[key] = raw
      }
    } else {
      next[key] = typeof raw === 'string' ? raw : JSON.stringify(raw)
    }
  }

  return next
}

export function parseWorkflowJson(content: string, schema: unknown): unknown {
  const value: unknown = JSON.parse(content)
  if (schema !== undefined && schema !== null && schema !== '') {
    const parsed: unknown = typeof schema === 'string' ? JSON.parse(schema) : schema
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new Error('输出 Schema 必须是 JSON 对象')
    }
    if (!Check(parsed as TSchema, value)) throw new Error('模型输出不符合输出 Schema')
  }
  return value
}

export function advanceWorkflowLoop(current: unknown, maxIterations: unknown) {
  const limit = Number(maxIterations ?? 3)
  if (!Number.isSafeInteger(limit) || limit < 1 || limit > 10) {
    throw new Error('循环次数必须是 1 到 10 的整数')
  }
  const iteration = Number(current ?? 0) + 1
  return { iteration, passed: iteration <= limit }
}
