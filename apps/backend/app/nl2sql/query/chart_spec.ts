export type Nl2SqlChartSpec =
  | {
      type: 'line' | 'bar'
      xKey: string
      yKeys: string[]
      points: Array<Record<string, string | number | null>>
    }
  | {
      type: 'metric'
      metrics: Array<{ key: string; value: number }>
    }

const DATE_COLUMN_PATTERN = /(date|day|month|year|week|time|created_at|updated_at|日期|月份|时间)$/i

function toFiniteNumber(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) return value
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Number(value)
    if (Number.isFinite(parsed)) return parsed
  }
  return null
}

/**
 * Infer a safe, deterministic chart specification from already-redacted NL2SQL preview rows.
 * Returns null when the result shape is better presented as a table or text.
 */
export function inferNl2SqlChartSpec(columns: string[], rows: unknown[][]): Nl2SqlChartSpec | null {
  if (!columns.length || !rows.length || rows.length > 50) return null

  const numericColumnIndexes: number[] = []
  const labelColumnIndexes: number[] = []

  columns.forEach((_col, index) => {
    let nonNull = 0
    let numeric = 0
    for (const row of rows) {
      const value = row[index]
      if (value === null || value === undefined || value === '') continue
      nonNull += 1
      if (toFiniteNumber(value) !== null) numeric += 1
    }
    if (nonNull > 0 && numeric === nonNull) {
      numericColumnIndexes.push(index)
    } else if (nonNull > 0) {
      labelColumnIndexes.push(index)
    }
  })

  if (!numericColumnIndexes.length) return null

  // Single-row KPI result
  if (rows.length === 1 && !labelColumnIndexes.length) {
    const metrics = numericColumnIndexes.slice(0, 6).map((index) => ({
      key: columns[index]!,
      value: toFiniteNumber(rows[0]![index]) ?? 0,
    }))
    return { type: 'metric', metrics }
  }

  if (rows.length < 2 || !labelColumnIndexes.length) return null

  const xIndex =
    labelColumnIndexes.find((index) => DATE_COLUMN_PATTERN.test(columns[index]!)) ??
    labelColumnIndexes[0]!
  const xKey = columns[xIndex]!
  const isTimeSeries = DATE_COLUMN_PATTERN.test(xKey)
  const yIndexes = numericColumnIndexes.slice(0, 4)
  const yKeys = yIndexes.map((index) => columns[index]!)

  const points = rows.map((row) => {
    const point: Record<string, string | number | null> = {
      [xKey]: row[xIndex] === null || row[xIndex] === undefined ? '' : String(row[xIndex]),
    }
    for (const index of yIndexes) {
      point[columns[index]!] = toFiniteNumber(row[index])
    }
    return point
  })

  return {
    type: isTimeSeries ? 'line' : 'bar',
    xKey,
    yKeys,
    points,
  }
}
