import mysql from 'mysql2/promise'

import {
  formatMergedColumnComment,
  formatSchemaDoc,
  scoreTable,
} from '#nl2sql/schema/pg_meta_store'
import type {
  SchemaDocument,
  SchemaMetadataOverrides,
  SchemaSearchInput,
  SchemaStore,
  TableSchemaOverview,
} from '#nl2sql/schema/store'
import type { ConnectionConfig } from '#nl2sql/types'

/** Read information_schema fields whether the driver returns lower or UPPER keys. */
function metaField(row: mysql.RowDataPacket, name: string): unknown {
  if (row[name] !== undefined && row[name] !== null) return row[name]
  const upper = name.toUpperCase()
  if (row[upper] !== undefined && row[upper] !== null) return row[upper]
  const lower = name.toLowerCase()
  if (row[lower] !== undefined && row[lower] !== null) return row[lower]
  return undefined
}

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

export class MysqlMetaSchemaStore implements SchemaStore {
  #pool: mysql.Pool
  #schema: string
  #metadataOverrides: SchemaMetadataOverrides | null
  #cache: TableMeta[] | null = null
  #cacheAt = 0
  #cacheTtlMs = 60_000

  constructor(options: {
    connection: ConnectionConfig
    cacheTtlMs?: number
    metadataOverrides?: SchemaMetadataOverrides | null
  }) {
    this.#schema = options.connection.businessSchema || options.connection.database
    this.#metadataOverrides = options.metadataOverrides ?? null
    this.#pool = mysql.createPool({
      host: options.connection.host,
      port: options.connection.port,
      user: options.connection.username,
      password: options.connection.password,
      database: options.connection.database,
      connectionLimit: 2,
      connectTimeout: 8_000,
      ssl: options.connection.sslMode && options.connection.sslMode !== 'disable' ? {} : undefined,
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

    // information_schema 在不少 MySQL 上返回大写列名（TABLE_NAME 等）；
    // 一律 AS 小写别名，避免 row.table_name === undefined → 文档里变成 "undefined"。
    const [tableRows] = await this.#pool.query<mysql.RowDataPacket[]>(
      `
      SELECT
        TABLE_NAME AS table_name,
        TABLE_COMMENT AS table_comment
      FROM information_schema.tables
      WHERE table_schema = ?
        AND table_type IN ('BASE TABLE', 'VIEW')
      ORDER BY TABLE_NAME
      `,
      [this.#schema]
    )

    const [columnRows] = await this.#pool.query<mysql.RowDataPacket[]>(
      `
      SELECT
        TABLE_NAME AS table_name,
        COLUMN_NAME AS column_name,
        COLUMN_TYPE AS data_type,
        COLUMN_COMMENT AS column_comment
      FROM information_schema.columns
      WHERE table_schema = ?
      ORDER BY TABLE_NAME, ORDINAL_POSITION
      `,
      [this.#schema]
    )

    const columnsByTable = new Map<string, ColumnMeta[]>()
    for (const row of columnRows) {
      const tableName = String(metaField(row, 'table_name'))
      const columnName = String(metaField(row, 'column_name'))
      const nativeComment = (() => {
        const c = metaField(row, 'column_comment')
        return c ? String(c) : null
      })()
      const tableOverride = this.#metadataOverrides?.tables?.[tableName]
      const colOverride = tableOverride?.columns?.[columnName]
      const displayName = colOverride?.displayName ?? null
      const rawComment = colOverride?.comment ?? null
      const formattedComment =
        colOverride !== undefined
          ? (formatMergedColumnComment(displayName, rawComment) ?? nativeComment)
          : nativeComment

      const list = columnsByTable.get(tableName) ?? []
      list.push({
        columnName,
        dataType: String(metaField(row, 'data_type') ?? ''),
        displayName,
        rawComment,
        nativeComment,
        comment: formattedComment,
      })
      columnsByTable.set(tableName, list)
    }

    const tables: TableMeta[] = tableRows.map((row) => {
      const tableName = String(metaField(row, 'table_name'))
      const columns = columnsByTable.get(tableName) ?? []
      const rawComment = metaField(row, 'table_comment')
      const nativeTableComment = rawComment ? String(rawComment) : null
      const tableOverride = this.#metadataOverrides?.tables?.[tableName]
      const displayName = tableOverride?.displayName ?? null
      const tableDescription = tableOverride?.comment ?? null
      const tableComment =
        tableOverride !== undefined
          ? (formatMergedColumnComment(displayName, tableDescription) ?? nativeTableComment)
          : nativeTableComment
      return {
        tableName,
        displayName,
        tableDescription,
        nativeTableComment,
        tableComment,
        columns,
        docText: formatSchemaDoc(this.#schema, tableName, tableComment, columns),
      }
    })

    this.#cache = tables
    this.#cacheAt = now
    return tables
  }

  async close(): Promise<void> {
    await this.#pool.end()
  }
}
