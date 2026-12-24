import type {
  SchemaDocument,
  SchemaMetadataOverrides,
  SchemaSearchInput,
  SchemaStore,
  TableSchemaOverview,
} from '#nl2sql/schema/store'

export type RawSchemaTableRow = {
  tableName: string
  tableComment: string | null
}

export type RawSchemaColumnRow = {
  tableName: string
  columnName: string
  dataType: string
  columnComment: string | null
}

export type ColumnMeta = {
  columnName: string
  dataType: string
  displayName: string | null
  rawComment: string | null
  nativeComment: string | null
  comment: string | null
}

export type TableMeta = {
  tableName: string
  displayName: string | null
  tableDescription: string | null
  nativeTableComment: string | null
  tableComment: string | null
  columns: ColumnMeta[]
  docText: string
}

export abstract class BaseMetaSchemaStore implements SchemaStore {
  protected readonly schema: string
  protected readonly metadataOverrides: SchemaMetadataOverrides | null
  #cache: TableMeta[] | null = null
  #cacheAt = 0
  #cacheTtlMs: number

  constructor(options: {
    schema: string
    cacheTtlMs?: number
    metadataOverrides?: SchemaMetadataOverrides | null
  }) {
    this.schema = options.schema
    this.metadataOverrides = options.metadataOverrides ?? null
    this.#cacheTtlMs = options.cacheTtlMs ?? 60_000
  }

  protected abstract fetchSchemaRows(): Promise<{
    tables: RawSchemaTableRow[]
    columns: RawSchemaColumnRow[]
  }>

  abstract close(): Promise<void>

  clearCache(): void {
    this.#cache = null
    this.#cacheAt = 0
  }

  async listDocuments(): Promise<SchemaDocument[]> {
    const tables = await this.#loadTables()
    return tables.map((t) => ({
      id: `${this.schema}.${t.tableName}`,
      tableName: t.tableName,
      docText: t.docText,
    }))
  }

  async listTables(): Promise<TableSchemaOverview[]> {
    const tables = await this.#loadTables()
    return tables.map((t) => ({
      tableName: t.tableName,
      displayName: t.displayName,
      comment: t.tableDescription,
      nativeComment: t.nativeTableComment,
      columns: t.columns.map((c) => ({
        columnName: c.columnName,
        dataType: c.dataType,
        displayName: c.displayName,
        comment: c.rawComment,
        nativeComment: c.nativeComment,
      })),
    }))
  }

  async search(input: SchemaSearchInput): Promise<string[]> {
    const tables = await this.#loadTables()
    let candidates = tables

    if (input.tableFilter && input.tableFilter.length > 0) {
      const allowed = new Set(input.tableFilter.map((t) => t.toLowerCase()))
      candidates = candidates.filter((t) => allowed.has(t.tableName.toLowerCase()))
    }

    if (candidates.length === 0) return []
    if (candidates.length <= input.topK) {
      return candidates.map((t) => t.docText)
    }

    const scored = candidates
      .map((table) => ({ table, score: scoreTable(table, input.question) }))
      .sort((a, b) => b.score - a.score)

    const top = scored.slice(0, input.topK)
    if (top.every((item) => item.score === 0)) {
      return candidates.slice(0, input.topK).map((t) => t.docText)
    }
    return top.map((item) => item.table.docText)
  }

  async #loadTables(): Promise<TableMeta[]> {
    const now = Date.now()
    if (this.#cache && now - this.#cacheAt < this.#cacheTtlMs) {
      return this.#cache
    }

    const { tables: tableRows, columns: columnRows } = await this.fetchSchemaRows()
    const columnsByTable = new Map<string, ColumnMeta[]>()

    for (const row of columnRows) {
      const tableOverride = this.metadataOverrides?.tables?.[row.tableName]
      const colOverride = tableOverride?.columns?.[row.columnName]
      const displayName = colOverride?.displayName ?? null
      const rawComment = colOverride?.comment ?? null
      const formattedComment =
        colOverride !== undefined
          ? (formatMergedColumnComment(displayName, rawComment) ?? row.columnComment)
          : row.columnComment

      const list = columnsByTable.get(row.tableName) ?? []
      list.push({
        columnName: row.columnName,
        dataType: row.dataType,
        displayName,
        rawComment,
        nativeComment: row.columnComment,
        comment: formattedComment,
      })
      columnsByTable.set(row.tableName, list)
    }

    const tables: TableMeta[] = tableRows.map((row) => {
      const columns = columnsByTable.get(row.tableName) ?? []
      const tableOverride = this.metadataOverrides?.tables?.[row.tableName]
      const displayName = tableOverride?.displayName ?? null
      const tableDescription = tableOverride?.comment ?? null
      const tableComment =
        tableOverride !== undefined
          ? (formatMergedColumnComment(displayName, tableDescription) ?? row.tableComment)
          : row.tableComment
      return {
        tableName: row.tableName,
        displayName,
        tableDescription,
        nativeTableComment: row.tableComment,
        tableComment,
        columns,
        docText: formatSchemaDoc(this.schema, row.tableName, tableComment, columns),
      }
    })

    this.#cache = tables
    this.#cacheAt = now
    return tables
  }
}

export function formatSchemaDoc(
  schema: string,
  tableName: string,
  tableComment: string | null,
  columns: ColumnMeta[]
): string {
  const lines = [
    `英文表名: ${tableName}`,
    `Schema: ${schema}`,
    `中文表名/注释: ${tableComment || '无'}`,
    '',
    '字段:',
  ]
  for (const col of columns) {
    lines.push(`- ${col.columnName} (${col.dataType}): ${col.comment || '无注释'}`)
  }
  return lines.join('\n')
}

export function scoreTable(table: TableMeta, question: string): number {
  const tokens = tokenize(question)
  if (tokens.length === 0) return 0
  const haystack = [
    table.tableName,
    table.tableComment ?? '',
    ...table.columns.map((c) => `${c.columnName} ${c.comment ?? ''}`),
  ]
    .join(' ')
    .toLowerCase()

  let score = 0
  for (const token of tokens) {
    if (haystack.includes(token)) score += 1
    if (table.tableName.toLowerCase().includes(token)) score += 2
  }
  return score
}

export function tokenize(question: string): string[] {
  const segments = question
    .toLowerCase()
    .split(/[\s,，。；;、？?！!（）()【】\[\]{}<>《》"'`\-_/]+/)
    .map((t) => t.trim())
    .filter((t) => t.length >= 2)

  const tokens = new Set<string>()
  for (const seg of segments) {
    tokens.add(seg)
    // Extract CJK bigrams and trigrams so Chinese queries without spaces match column/table names
    const cjkRuns = seg.match(/[\u4e00-\u9fa5]{2,}/g) ?? []
    for (const run of cjkRuns) {
      if (run.length <= 4) {
        tokens.add(run)
      }
      for (let i = 0; i <= run.length - 2; i += 1) {
        tokens.add(run.slice(i, i + 2))
      }
      for (let i = 0; i <= run.length - 3; i += 1) {
        tokens.add(run.slice(i, i + 3))
      }
    }
  }
  return [...tokens]
}

export function formatMergedColumnComment(
  displayName: string | null,
  comment: string | null
): string | null {
  const parts = [displayName?.trim(), comment?.trim()].filter(Boolean)
  return parts.length ? parts.join(' - ') : null
}
