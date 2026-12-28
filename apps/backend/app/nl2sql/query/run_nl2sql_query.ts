import { redactAiAgentSensitiveValue } from '#ai/core/ai_agent_sensitive_data'
import nl2sqlConfig from '#config/nl2sql'
import type DataSource from '#models/data_source'
import { resolveRuntime } from '#nl2sql/datasource/runtime'
import { inferNl2SqlChartSpec } from '#nl2sql/query/chart_spec'
import { analyzeReadOnlySql, SQLValidationError } from '#nl2sql/sql/validate'

export async function executeNl2SqlQuery(input: {
  dataSource: DataSource
  sql: string
  previewLimit?: number
  signal?: AbortSignal
}) {
  input.signal?.throwIfAborted()
  const { dataSource, sql } = input
  const runtime = resolveRuntime(dataSource)
  const tables = analyzeReadOnlySql(sql, {
    dialect: runtime.dialect,
    businessSchema: runtime.businessSchema,
  })
  if (runtime.allowedTables?.length) {
    const allowSet = new Set(runtime.allowedTables.map((table) => table.toLowerCase()))
    if (tables.some((table) => !allowSet.has(table.toLowerCase()))) {
      throw new SQLValidationError('不允许访问白名单之外的表')
    }
  }
  const previewLimit = Math.min(Math.max(1, input.previewLimit ?? nl2sqlConfig.previewMaxRows), 50)
  // Bound database results even when the model omits LIMIT; newline keeps trailing `--` comments inside the subquery.
  const execution = await runtime.executor.execute(
    `SELECT * FROM (${sql.trim().replace(/;\s*$/, '')}\n) AS nl2sql_result LIMIT 201`,
    previewLimit
  )
  input.signal?.throwIfAborted()
  const rows = execution.rows.map((row) => {
    const record = Object.fromEntries(
      execution.columns.map((column, index) => [column, row[index]])
    )
    const redacted = redactAiAgentSensitiveValue(record) as Record<string, unknown>
    return execution.columns.map((column) => {
      const value = redacted[column]
      return typeof value === 'string' ? value.slice(0, 2000) : value
    })
  })
  return {
    dataSourceId: dataSource.id,
    dataSourceName: dataSource.name,
    dialect: runtime.dialect,
    sql,
    tables,
    columns: execution.columns,
    rows,
    rowCount: execution.rowCount,
    previewRowCount: execution.previewRowCount,
    truncated: execution.truncated,
    executionTimeMs: execution.executionTimeMs,
    chartSpec: inferNl2SqlChartSpec(execution.columns, rows),
  }
}
