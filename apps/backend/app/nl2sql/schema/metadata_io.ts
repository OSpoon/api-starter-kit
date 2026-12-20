import readXlsxFile from 'read-excel-file/node'
import writeXlsxFile, { type Row, type Sheet } from 'write-excel-file/node'

import type DataSource from '#models/data_source'
import { invalidateRuntime, resolveRuntime } from '#nl2sql/datasource/runtime'
import type {
  ColumnMetadataOverride,
  SchemaMetadataOverrides,
  TableMetadataOverride,
  TableSchemaOverview,
} from '#nl2sql/schema/store'

const HEADER_ALIASES = {
  tableName: ['表名', 'table_name', 'tableName', 'physical_table'],
  tableDisplayName: ['显示名', '表中文名', '表显示名', 'table_display_name', 'tableDisplayName'],
  tableComment: ['表说明', '表描述', 'table_comment', 'tableComment'],
  columnName: ['字段名', '列名', 'column_name', 'columnName'],
  columnDisplayName: [
    '显示名',
    '字段中文名',
    '列中文名',
    'column_display_name',
    'columnDisplayName',
  ],
  columnComment: [
    '字段说明',
    '字段描述',
    '列说明',
    '业务口径',
    'column_comment',
    'columnComment',
    'comment',
  ],
} as const

type ParsedSheet = {
  name: string
  rows: Record<string, string>[]
}

function pickCell(row: Record<string, string>, keys: readonly string[]): string {
  for (const key of keys) {
    if (key in row && row[key] !== undefined) {
      return row[key].trim()
    }
  }
  const normalized = new Map(Object.entries(row).map(([k, v]) => [k.trim().toLowerCase(), v]))
  for (const key of keys) {
    const val = normalized.get(key.toLowerCase())
    if (val !== undefined) return val.trim()
  }
  return ''
}

function hasAnyHeader(row: Record<string, string>, keys: readonly string[]): boolean {
  const existing = new Set(Object.keys(row).map((k) => k.trim().toLowerCase()))
  return keys.some((key) => existing.has(key.toLowerCase()))
}

/** Excel sheet names must be <= 31 chars, non-empty, unique, and exclude : \ / ? * [ ] */
function makeUniqueSheetName(raw: string, used: Set<string>): string {
  const cleaned =
    raw
      .replace(/[:\\/?*[\]]/g, '_')
      .trim()
      .slice(0, 31) || 'sheet'
  if (!used.has(cleaned)) {
    used.add(cleaned)
    return cleaned
  }
  for (let i = 2; i < 1000; i += 1) {
    const suffix = `_${i}`
    const candidate = `${cleaned.slice(0, 31 - suffix.length)}${suffix}`
    if (!used.has(candidate)) {
      used.add(candidate)
      return candidate
    }
  }
  const fallback = `table_${used.size + 1}`
  used.add(fallback)
  return fallback
}

function textRow(values: string[], header = false): Row {
  return values.map((value) => ({
    type: String,
    value,
    ...(header ? { fontWeight: 'bold' as const } : {}),
  }))
}

export async function buildMetadataWorkbookBuffer(tables: TableSchemaOverview[]): Promise<Buffer> {
  const sheets: Sheet<Buffer>[] = []
  const usedSheetNames = new Set<string>(['表'])

  const summaryRows: Row[] = [
    textRow(['表名', '显示名', '表说明', '库内注释'], true),
    ...(tables.length > 0
      ? tables.map((table) =>
          textRow([
            table.tableName,
            table.displayName ?? '',
            table.comment ?? '',
            table.nativeComment ?? '',
          ])
        )
      : [textRow(['', '', '', ''])]),
  ]

  sheets.push({
    sheet: '表',
    data: summaryRows,
    columns: [{ width: 30 }, { width: 28 }, { width: 36 }, { width: 30 }],
  })

  for (const table of tables) {
    const sheetName = makeUniqueSheetName(table.tableName, usedSheetNames)
    const detailRows: Row[] = [
      textRow(['表名', '字段名', '类型', '显示名', '字段说明', '库内注释'], true),
      ...(table.columns.length > 0
        ? table.columns.map((col) =>
            textRow([
              table.tableName,
              col.columnName,
              col.dataType,
              col.displayName ?? '',
              col.comment ?? '',
              col.nativeComment ?? '',
            ])
          )
        : [textRow([table.tableName, '', '', '', '', ''])]),
    ]

    sheets.push({
      sheet: sheetName,
      data: detailRows,
      columns: [
        { width: 28 },
        { width: 24 },
        { width: 16 },
        { width: 22 },
        { width: 40 },
        { width: 30 },
      ],
    })
  }

  return writeXlsxFile(sheets).toBuffer()
}

export async function exportDataSourceMetadataWorkbook(ds: DataSource): Promise<Buffer> {
  invalidateRuntime(ds.id)
  const runtime = resolveRuntime(ds)
  runtime.schemaStore.clearCache()
  const allTables = runtime.schemaStore.listTables ? await runtime.schemaStore.listTables() : []
  const allowlist =
    ds.tableAllowlist && ds.tableAllowlist.length > 0
      ? new Set(ds.tableAllowlist.map((name) => name.toLowerCase()))
      : null

  const tables = allowlist
    ? allTables.filter((t) => allowlist.has(t.tableName.toLowerCase()))
    : allTables

  return buildMetadataWorkbookBuffer(tables)
}

function matrixToRowObjects(matrix: unknown[][]): Record<string, string>[] {
  if (matrix.length < 2) return []
  const headers = (matrix[0] ?? []).map((cell) =>
    cell === null || cell === undefined ? '' : String(cell).trim()
  )
  const result: Record<string, string>[] = []
  for (let i = 1; i < matrix.length; i += 1) {
    const cells = matrix[i] ?? []
    const record: Record<string, string> = {}
    let hasValue = false
    for (const [j, header] of headers.entries()) {
      if (!header) continue
      const raw = cells[j]
      const text = raw === null || raw === undefined ? '' : String(raw).trim()
      if (text) hasValue = true
      record[header] = text
    }
    if (hasValue) result.push(record)
  }
  return result
}

export function parseCsvMatrix(content: string): string[][] {
  const text = content.replace(/^\uFEFF/, '')
  const rows: string[][] = []
  let row: string[] = []
  let field = ''
  let inQuotes = false

  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i]!
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"'
          i += 1
        } else {
          inQuotes = false
        }
      } else {
        field += ch
      }
      continue
    }

    if (ch === '"') {
      inQuotes = true
    } else if (ch === ',') {
      row.push(field)
      field = ''
    } else if (ch === '\r') {
      if (text[i + 1] === '\n') i += 1
      row.push(field)
      rows.push(row)
      row = []
      field = ''
    } else if (ch === '\n') {
      row.push(field)
      rows.push(row)
      row = []
      field = ''
    } else {
      field += ch
    }
  }

  if (field.length > 0 || row.length > 0) {
    row.push(field)
    rows.push(row)
  }

  return rows.filter((r) => r.some((cell) => cell.trim().length > 0))
}

async function parseMetadataSheets(buffer: Buffer, filename?: string): Promise<ParsedSheet[]> {
  const isCsv =
    filename?.toLowerCase().endsWith('.csv') ||
    !(buffer.length >= 2 && buffer[0] === 0x50 && buffer[1] === 0x4b)

  if (isCsv) {
    const matrix = parseCsvMatrix(buffer.toString('utf8'))
    return [{ name: 'csv', rows: matrixToRowObjects(matrix) }]
  }

  const sheets = await readXlsxFile(buffer)
  if (sheets.length === 0) {
    throw new Error('empty_workbook: 导入文件不包含工作表')
  }

  return sheets.map((sheet) => ({
    name: sheet.sheet,
    rows: matrixToRowObjects(sheet.data),
  }))
}

export function mergeMetadataSheets(
  existing: SchemaMetadataOverrides | null | undefined,
  sheets: ParsedSheet[]
): {
  overrides: SchemaMetadataOverrides
  updatedTables: number
  updatedColumns: number
} {
  const existingTables: Record<string, TableMetadataOverride> = {
    ...(existing?.tables ?? {}),
  }
  const touchedTables = new Set<string>()
  let updatedColumns = 0

  for (const sheet of sheets) {
    if (sheet.rows.length === 0) continue

    const firstRow = sheet.rows[0]!
    const hasColumnHeader = hasAnyHeader(firstRow, HEADER_ALIASES.columnName)
    const isTableSummarySheet = !hasColumnHeader && hasAnyHeader(firstRow, HEADER_ALIASES.tableName)

    if (isTableSummarySheet) {
      for (const rawRow of sheet.rows) {
        const tableName = pickCell(rawRow, HEADER_ALIASES.tableName)
        if (!tableName) continue
        const displayName = pickCell(rawRow, HEADER_ALIASES.tableDisplayName)
        const tableComment = pickCell(rawRow, HEADER_ALIASES.tableComment)

        existingTables[tableName] = {
          displayName: displayName || null,
          comment: tableComment || null,
          columns: { ...(existingTables[tableName]?.columns ?? {}) },
        }
        touchedTables.add(tableName)
      }
      continue
    }

    if (hasColumnHeader) {
      for (const rawRow of sheet.rows) {
        const tableName = pickCell(rawRow, HEADER_ALIASES.tableName) || sheet.name
        const columnName = pickCell(rawRow, HEADER_ALIASES.columnName)
        if (!tableName || !columnName) continue

        const columnDisplayName = pickCell(rawRow, HEADER_ALIASES.columnDisplayName)
        const columnComment = pickCell(rawRow, HEADER_ALIASES.columnComment)

        const current: TableMetadataOverride = {
          displayName: existingTables[tableName]?.displayName ?? null,
          comment: existingTables[tableName]?.comment ?? null,
          columns: { ...(existingTables[tableName]?.columns ?? {}) },
        }

        const colEntry: ColumnMetadataOverride = {
          displayName: columnDisplayName || null,
          comment: columnComment || null,
        }
        current.columns![columnName] = colEntry
        existingTables[tableName] = current
        touchedTables.add(tableName)
        updatedColumns += 1
      }
    }
  }

  if (touchedTables.size === 0) {
    throw new Error('invalid_metadata_columns: 未识别到有效的「表名 / 字段名」列')
  }

  return {
    overrides: { tables: existingTables },
    updatedTables: touchedTables.size,
    updatedColumns,
  }
}

export async function importDataSourceMetadataFile(
  ds: DataSource,
  buffer: Buffer,
  filename?: string
): Promise<{
  updatedTables: number
  updatedColumns: number
}> {
  const sheets = await parseMetadataSheets(buffer, filename)
  const merged = mergeMetadataSheets(ds.schemaMetadataJson, sheets)

  ds.schemaMetadataJson = merged.overrides
  await ds.save()

  invalidateRuntime(ds.id)

  return {
    updatedTables: merged.updatedTables,
    updatedColumns: merged.updatedColumns,
  }
}
