import mysql from 'mysql2/promise'
import pg from 'pg'

import nl2sqlConfig from '#config/nl2sql'
import type { ConnectionConfig, Dialect } from '#nl2sql/types'

const { Pool: PgPool } = pg

export class PrimaryDatabaseBlockedError extends Error {
  constructor() {
    super('安全限制：不允许将主应用业务库配置为 NL2SQL 外部数据源')
    this.name = 'PrimaryDatabaseBlockedError'
  }
}

function normalizeHost(host: string): string {
  const normalized = host.trim().toLowerCase()
  if (normalized === 'localhost' || normalized === '::1') return '127.0.0.1'
  return normalized
}

export function assertExternalDatabaseTarget(
  dialect: Dialect,
  host: string,
  port: number,
  database: string
): void {
  if (dialect !== 'postgres') return
  const primary = nl2sqlConfig.primaryDatabase
  if (
    normalizeHost(host) === normalizeHost(primary.host) &&
    Number(port) === Number(primary.port) &&
    database.trim().toLowerCase() === primary.database.trim().toLowerCase()
  ) {
    throw new PrimaryDatabaseBlockedError()
  }
}

export type QueryExecutionResult = {
  columns: string[]
  rows: unknown[][]
  rowCount: number
  previewRowCount: number
  previewLimit: number
  truncated: boolean
  executionTimeMs: number
}

export type SqlExecutor = {
  execute(sql: string, previewLimit?: number): Promise<QueryExecutionResult>
  testConnection(): Promise<{ ok: true; tableCount: number } | { ok: false; error: string }>
  close(): Promise<void>
}

const poolCache = new Map<string, SqlExecutor>()

export function getOrCreateExecutor(
  key: string,
  dialect: Dialect,
  conn: ConnectionConfig
): SqlExecutor {
  const existing = poolCache.get(key)
  if (existing) return existing

  const executor = dialect === 'mysql' ? createMysqlExecutor(conn) : createPostgresExecutor(conn)
  poolCache.set(key, executor)
  return executor
}

export function invalidateExecutor(key: string): void {
  const existing = poolCache.get(key)
  if (existing) {
    void existing.close()
    poolCache.delete(key)
  }
}

function createPostgresExecutor(conn: ConnectionConfig): SqlExecutor {
  const pool = new PgPool({
    host: conn.host,
    port: conn.port,
    user: conn.username,
    password: conn.password,
    database: conn.database,
    max: 4,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 8_000,
    options: `-c search_path=${conn.businessSchema},pg_catalog`,
    ssl: conn.sslMode && conn.sslMode !== 'disable' ? { rejectUnauthorized: false } : undefined,
  })

  return {
    async execute(sql: string, previewLimitOverride?: number) {
      const previewLimit = Math.max(1, previewLimitOverride ?? nl2sqlConfig.previewMaxRows)
      const timeoutMs = Math.max(1, nl2sqlConfig.statementTimeoutMs)
      const client = await pool.connect()
      const started = Date.now()
      try {
        await client.query('BEGIN READ ONLY')
        await client.query(`SELECT set_config('statement_timeout', $1, true)`, [`${timeoutMs}ms`])
        const result = await client.query(sql)
        const columns = result.fields.map((field) => field.name)
        const allRows = result.rows.map((row) => columns.map((col) => row[col]))
        const truncated = allRows.length > previewLimit
        const rows = allRows.slice(0, previewLimit)
        await client.query('COMMIT')
        return {
          columns,
          rows,
          rowCount: allRows.length,
          previewRowCount: rows.length,
          previewLimit,
          truncated,
          executionTimeMs: Date.now() - started,
        }
      } catch (error) {
        try {
          await client.query('ROLLBACK')
        } catch {
          // ignore
        }
        throw error
      } finally {
        client.release()
      }
    },

    async testConnection() {
      try {
        const result = await pool.query(
          `
          SELECT COUNT(*)::int AS count
          FROM pg_class c
          JOIN pg_namespace n ON n.oid = c.relnamespace
          WHERE n.nspname = $1
            AND c.relkind IN ('r', 'v', 'm', 'p')
          `,
          [conn.businessSchema]
        )
        return { ok: true as const, tableCount: Number(result.rows[0]?.count ?? 0) }
      } catch (error) {
        return {
          ok: false as const,
          error: error instanceof Error ? error.message : 'connection_failed',
        }
      }
    },

    async close() {
      await pool.end().catch(() => {})
    },
  }
}

function createMysqlExecutor(conn: ConnectionConfig): SqlExecutor {
  const pool = mysql.createPool({
    host: conn.host,
    port: conn.port,
    user: conn.username,
    password: conn.password,
    database: conn.database,
    connectionLimit: 4,
    connectTimeout: 8_000,
    ssl: conn.sslMode && conn.sslMode !== 'disable' ? {} : undefined,
  })

  return {
    async execute(sql: string, previewLimitOverride?: number) {
      const previewLimit = Math.max(1, previewLimitOverride ?? nl2sqlConfig.previewMaxRows)
      const timeoutMs = Math.max(1, nl2sqlConfig.statementTimeoutMs)
      const connection = await pool.getConnection()
      const started = Date.now()
      try {
        await connection.query('START TRANSACTION READ ONLY')
        await connection
          .query(`SET SESSION MAX_EXECUTION_TIME = ${Math.floor(timeoutMs)}`)
          .catch(() => {})
        const [rawRows, fields] = await connection.query<mysql.RowDataPacket[]>(sql)
        const columns = (fields ?? []).map((f) => f.name)
        const rowList = Array.isArray(rawRows) ? rawRows : []
        const allRows = rowList.map((row) => columns.map((col) => row[col]))
        const truncated = allRows.length > previewLimit
        const rows = allRows.slice(0, previewLimit)
        await connection.query('COMMIT')
        return {
          columns,
          rows,
          rowCount: allRows.length,
          previewRowCount: rows.length,
          previewLimit,
          truncated,
          executionTimeMs: Date.now() - started,
        }
      } catch (error) {
        try {
          await connection.query('ROLLBACK')
        } catch {
          // ignore
        }
        throw error
      } finally {
        connection.release()
      }
    },

    async testConnection() {
      try {
        const schema = conn.businessSchema || conn.database
        const [rows] = await pool.query<mysql.RowDataPacket[]>(
          `
          SELECT COUNT(*) AS count
          FROM information_schema.tables
          WHERE table_schema = ?
            AND table_type IN ('BASE TABLE', 'VIEW')
          `,
          [schema]
        )
        const first = rows[0]
        const count = Number(first?.count ?? first?.COUNT ?? 0)
        return { ok: true as const, tableCount: count }
      } catch (error) {
        return {
          ok: false as const,
          error: error instanceof Error ? error.message : 'connection_failed',
        }
      }
    },

    async close() {
      await pool.end().catch(() => {})
    },
  }
}
