import mysql from 'mysql2/promise'

import {
  BaseMetaSchemaStore,
  type RawSchemaColumnRow,
  type RawSchemaTableRow,
} from '#nl2sql/schema/base_meta_store'
import type { SchemaMetadataOverrides } from '#nl2sql/schema/store'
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

export class MysqlMetaSchemaStore extends BaseMetaSchemaStore {
  #pool: mysql.Pool

  constructor(options: {
    connection: ConnectionConfig
    cacheTtlMs?: number
    metadataOverrides?: SchemaMetadataOverrides | null
  }) {
    super({
      schema: options.connection.businessSchema || options.connection.database,
      cacheTtlMs: options.cacheTtlMs,
      metadataOverrides: options.metadataOverrides,
    })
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
  }

  protected async fetchSchemaRows(): Promise<{
    tables: RawSchemaTableRow[]
    columns: RawSchemaColumnRow[]
  }> {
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
      [this.schema]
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
      [this.schema]
    )

    return {
      tables: tableRows.map((row) => {
        const rawComment = metaField(row, 'table_comment')
        return {
          tableName: String(metaField(row, 'table_name')),
          tableComment: rawComment ? String(rawComment) : null,
        }
      }),
      columns: columnRows.map((row) => {
        const rawComment = metaField(row, 'column_comment')
        return {
          tableName: String(metaField(row, 'table_name')),
          columnName: String(metaField(row, 'column_name')),
          dataType: String(metaField(row, 'data_type') ?? ''),
          columnComment: rawComment ? String(rawComment) : null,
        }
      }),
    }
  }

  async close(): Promise<void> {
    await this.#pool.end()
  }
}
