import pg from 'pg'

import type {
  SchemaDocument,
  SchemaMetadataOverrides,
  SchemaSearchInput,
  SchemaStore,
  TableSchemaOverview,
} from '#nl2sql/schema/store'
import type { ConnectionConfig } from '#nl2sql/types'

const { Pool } = pg

type ColumnMeta = {
  columnName: string
  dataType: string
  displayName: string | null
  rawComment: string | null
  nativeComment: string | null
  comment: string | null
}

type TableMeta = {
  tableName: string
  displayName: string | null
  tableDescription: string | null
  nativeTableComment: string | null
  tableComment: string | null
  columns: ColumnMeta[]
  docText: string
}

export class PgMetaSchemaStore implements SchemaStore {
  #pool: pg.Pool
  #schema: string
  #metadataOverrides: SchemaMetadataOverrides | null
  #cache: TableMeta[] | null = null
  #cacheAt = 0
  #cacheTtlMs = 60_000
  #ownsPool: boolean

  constructor(options: {
    connection: ConnectionConfig
    pool?: pg.Pool
    cacheTtlMs?: number
    metadataOverrides?: SchemaMetadataOverrides | null
  }) {
    this.#schema = options.connection.businessSchema
    this.#metadataOverrides = options.metadataOverrides ?? null
    this.#ownsPool = !options.pool
    this.#pool =
      options.pool ??
      new Pool({
        host: options.connection.host,
        port: options.connection.port,
        user: options.connection.username,
        password: options.connection.password,
        database: options.connection.database,
        max: 2,
        connectionTimeoutMillis: 8_000,
        ssl:
          options.connection.sslMode && options.connection.sslMode !== 'disable'
            ? { rejectUnauthorized: false }
            : undefined,
      })
    if (options.cacheTtlMs) this.#cacheTtlMs = options.cacheTtlMs
  }

  clearCache(): void {
    this.#cache = null
    this.#cacheAt = 0
  }

  async listDocuments(): Promise<SchemaDocument[]> {
    const tables = await this.#loadTables()
    return tables.map((t) => ({
      id: `${this.#schema}.${t.tableName}`,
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

    const tablesResult = await this.#pool.query<{
      table_name: string
      table_comment: string | null
    }>(
      `
      SELECT
        c.relname AS table_name,
        obj_description(c.oid) AS table_comment
      FROM pg_class c
      JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = $1
        AND c.relkind IN ('r', 'v', 'm', 'p')
        AND c.relname NOT LIKE 'pg_%'
      ORDER BY c.relname
      `,
      [this.#schema]
    )

    const columnsResult = await this.#pool.query<{
      table_name: string
      column_name: string
      data_type: string
      column_comment: string | null
    }>(
      `
      SELECT
        c.relname AS table_name,
        a.attname AS column_name,
        pg_catalog.format_type(a.atttypid, a.atttypmod) AS data_type,
        col_description(c.oid, a.attnum) AS column_comment
      FROM pg_attribute a
      JOIN pg_class c ON c.oid = a.attrelid
      JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = $1
        AND c.relkind IN ('r', 'v', 'm', 'p')
        AND a.attnum > 0
        AND NOT a.attisdropped
      ORDER BY c.relname, a.attnum
      `,
      [this.#schema]
    )

    const columnsByTable = new Map<string, ColumnMeta[]>()
    for (const row of columnsResult.rows) {
      const tableOverride = this.#metadataOverrides?.tables?.[row.table_name]
      const colOverride = tableOverride?.columns?.[row.column_name]
      const displayName = colOverride?.displayName ?? null
      const rawComment = colOverride?.comment ?? null
      const formattedComment =
        colOverride !== undefined
          ? (formatMergedColumnComment(displayName, rawComment) ?? row.column_comment)
          : row.column_comment

      const list = columnsByTable.get(row.table_name) ?? []
      list.push({
        columnName: row.column_name,
        dataType: row.data_type,
        displayName,
        rawComment,
        nativeComment: row.column_comment,
        comment: formattedComment,
      })
      columnsByTable.set(row.table_name, list)
    }

    const tables: TableMeta[] = tablesResult.rows.map((row) => {
      const columns = columnsByTable.get(row.table_name) ?? []
      const tableOverride = this.#metadataOverrides?.tables?.[row.table_name]
      const displayName = tableOverride?.displayName ?? null
      const tableDescription = tableOverride?.comment ?? null
      const tableComment =
        tableOverride !== undefined
          ? (formatMergedColumnComment(displayName, tableDescription) ?? row.table_comment)
          : row.table_comment
      return {
        tableName: row.table_name,
        displayName,
        tableDescription,
        nativeTableComment: row.table_comment,
        tableComment,
        columns,
        docText: formatSchemaDoc(this.#schema, row.table_name, tableComment, columns),
      }
    })

    this.#cache = tables
    this.#cacheAt = now
    return tables
  }

  async close(): Promise<void> {
    if (this.#ownsPool) await this.#pool.end()
  }
}

function formatSchemaDoc(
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

function scoreTable(table: TableMeta, question: string): number {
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

function tokenize(question: string): string[] {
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

function formatMergedColumnComment(
  displayName: string | null,
  comment: string | null
): string | null {
  const parts = [displayName?.trim(), comment?.trim()].filter(Boolean)
  return parts.length ? parts.join(' - ') : null
}

export { formatMergedColumnComment, formatSchemaDoc, scoreTable, tokenize }
