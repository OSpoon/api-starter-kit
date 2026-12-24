import pg from 'pg'

import {
  BaseMetaSchemaStore,
  formatMergedColumnComment,
  formatSchemaDoc,
  type RawSchemaColumnRow,
  type RawSchemaTableRow,
  scoreTable,
  tokenize,
} from '#nl2sql/schema/base_meta_store'
import type { SchemaMetadataOverrides } from '#nl2sql/schema/store'
import type { ConnectionConfig } from '#nl2sql/types'

const { Pool } = pg

export class PgMetaSchemaStore extends BaseMetaSchemaStore {
  #pool: pg.Pool
  #ownsPool: boolean

  constructor(options: {
    connection: ConnectionConfig
    pool?: pg.Pool
    cacheTtlMs?: number
    metadataOverrides?: SchemaMetadataOverrides | null
  }) {
    super({
      schema: options.connection.businessSchema,
      cacheTtlMs: options.cacheTtlMs,
      metadataOverrides: options.metadataOverrides,
    })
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
  }

  protected async fetchSchemaRows(): Promise<{
    tables: RawSchemaTableRow[]
    columns: RawSchemaColumnRow[]
  }> {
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
      [this.schema]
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
      [this.schema]
    )

    return {
      tables: tablesResult.rows.map((row) => ({
        tableName: row.table_name,
        tableComment: row.table_comment,
      })),
      columns: columnsResult.rows.map((row) => ({
        tableName: row.table_name,
        columnName: row.column_name,
        dataType: row.data_type,
        columnComment: row.column_comment,
      })),
    }
  }

  async close(): Promise<void> {
    if (this.#ownsPool) await this.#pool.end()
  }
}

export { formatMergedColumnComment, formatSchemaDoc, scoreTable, tokenize }
