import vine from '@vinejs/vine'

import { logServices } from '#config/logger'
export const cursorPattern = /^backend\.\d{4}-\d{2}-\d{2}\.\d{1,10}\.log(?::\d{1,15})?$/
export const levelsPattern =
  /^(trace|debug|info|warn|error|fatal|raw)(,(trace|debug|info|warn|error|fatal|raw)){0,6}$/
export const historyQuery = vine.compile(
  vine.object({
    keyword: vine.string().trim().maxLength(120).optional(),
    levels: vine.string().regex(levelsPattern).optional(),
    service: vine.enum([...logServices]),
    cursor: vine.string().regex(cursorPattern).optional(),
  })
)

export const sources = [
  'vue',
  'error-boundary',
  'window.error',
  'unhandledrejection',
  'resource',
] as const
export const kinds = [
  'Error',
  'TypeError',
  'SyntaxError',
  'ReferenceError',
  'RangeError',
  'ChunkLoadError',
  'SCRIPT',
  'LINK',
  'IMG',
  'Other',
] as const
export const clientErrorBody = vine.compile(
  vine.object({
    source: vine.enum([...sources]),
    kind: vine.enum([...kinds]),
    client: vine.enum(['management', 'assistant']),
    line: vine.number().withoutDecimals().range([1, 10000000]).optional(),
  })
)
