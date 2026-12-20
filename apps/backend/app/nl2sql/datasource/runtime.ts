import type DataSource from '#models/data_source'
import { MysqlMetaSchemaStore } from '#nl2sql/schema/mysql_meta_store'
import { PgMetaSchemaStore } from '#nl2sql/schema/pg_meta_store'
import type { SchemaStore } from '#nl2sql/schema/store'
import {
  assertExternalDatabaseTarget,
  getOrCreateExecutor,
  invalidateExecutor,
  type SqlExecutor,
} from '#nl2sql/sql/execute'
import type { ConnectionConfig, Dialect } from '#nl2sql/types'

export type DataSourceRuntime = {
  id: string
  dialect: Dialect
  businessSchema: string
  allowedTables: string[] | null
  schemaStore: SchemaStore
  executor: SqlExecutor
  executorKey: string
}

const runtimeCache = new Map<string, DataSourceRuntime>()

export function connectionFromDataSource(ds: DataSource): ConnectionConfig {
  if (!ds.host || !ds.port || !ds.database || !ds.username) {
    throw new Error('external_data_source_incomplete')
  }

  assertExternalDatabaseTarget(ds.dialect, ds.host, ds.port, ds.database)

  const businessSchema =
    ds.dialect === 'mysql'
      ? !ds.businessSchema || (ds.businessSchema === 'public' && ds.database !== 'public')
        ? ds.database
        : ds.businessSchema
      : ds.businessSchema || 'public'

  return {
    host: ds.host,
    port: ds.port,
    database: ds.database,
    username: ds.username,
    password: ds.getPassword(),
    sslMode: ds.sslMode,
    businessSchema,
  }
}

export function resolveRuntime(ds: DataSource): DataSourceRuntime {
  const cacheKey = String(ds.id)
  const cached = runtimeCache.get(cacheKey)
  if (cached) return cached

  const connection = connectionFromDataSource(ds)
  const executorKey = `exec:${ds.id}`
  const executor = getOrCreateExecutor(executorKey, ds.dialect, connection)

  const schemaStore: SchemaStore =
    ds.dialect === 'mysql'
      ? new MysqlMetaSchemaStore({ connection, metadataOverrides: ds.schemaMetadataJson })
      : new PgMetaSchemaStore({ connection, metadataOverrides: ds.schemaMetadataJson })

  const runtime: DataSourceRuntime = {
    id: String(ds.id),
    dialect: ds.dialect,
    businessSchema: connection.businessSchema,
    allowedTables: ds.tableAllowlist,
    schemaStore,
    executor,
    executorKey,
  }

  runtimeCache.set(cacheKey, runtime)
  return runtime
}

export function invalidateRuntime(dataSourceId: number | string): void {
  const key = String(dataSourceId)
  const runtime = runtimeCache.get(key)
  if (runtime) {
    runtime.schemaStore.clearCache()
    invalidateExecutor(runtime.executorKey)
    runtimeCache.delete(key)
  } else {
    invalidateExecutor(`exec:${dataSourceId}`)
  }
}

export function refreshSchemaCache(ds: DataSource): DataSourceRuntime {
  const key = String(ds.id)
  const existing = runtimeCache.get(key)
  if (existing) {
    existing.schemaStore.clearCache()
    return existing
  }
  return resolveRuntime(ds)
}
