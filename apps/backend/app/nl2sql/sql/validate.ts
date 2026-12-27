import ParserPkg from 'node-sql-parser'

import type { Dialect } from '#nl2sql/types'

const { Parser } = ParserPkg

const BLOCKED_STATEMENT_TYPES = new Set([
  'insert',
  'update',
  'delete',
  'replace',
  'create',
  'drop',
  'alter',
  'truncate',
  'grant',
  'revoke',
  'use',
  'set',
  'show',
  'desc',
  'describe',
  'explain',
  'analyze',
  'call',
  'load',
  'copy',
  'lock',
  'unlock',
  'merge',
])

const PG_BLOCKED_SCHEMAS = new Set(['information_schema', 'meta', 'pg_catalog'])
const MYSQL_BLOCKED_SCHEMAS = new Set(['information_schema', 'mysql', 'performance_schema', 'sys'])

const SHARED_SAFE_FUNCTIONS = new Set([
  'ABS',
  'AVG',
  'CAST',
  'CEIL',
  'CEILING',
  'COALESCE',
  'CONCAT',
  'CONCAT_WS',
  'COUNT',
  'CURRENT_DATE',
  'CURRENT_TIMESTAMP',
  'DENSE_RANK',
  'EXTRACT',
  'FLOOR',
  'GREATEST',
  'LAG',
  'LEAD',
  'LEAST',
  'LENGTH',
  'LOWER',
  'MAX',
  'MIN',
  'NULLIF',
  'POWER',
  'RANK',
  'REPLACE',
  'ROUND',
  'ROW_NUMBER',
  'SQRT',
  'STDDEV',
  'SUBSTRING',
  'SUM',
  'TRIM',
  'UPPER',
  'NOW',
])

const PG_SAFE_FUNCTIONS = new Set([
  ...SHARED_SAFE_FUNCTIONS,
  'ARRAY_AGG',
  'DATE_TRUNC',
  'PERCENTILE_CONT',
  'PERCENTILE_DISC',
  'REGEXP_REPLACE',
  'SPLIT_PART',
  'STDDEV_POP',
  'STDDEV_SAMP',
  'TO_CHAR',
  'TO_DATE',
  'TO_TIMESTAMP',
  'VARIANCE',
  'VAR_POP',
  'VAR_SAMP',
])

const MYSQL_SAFE_FUNCTIONS = new Set([
  ...SHARED_SAFE_FUNCTIONS,
  'DATE_FORMAT',
  'STR_TO_DATE',
  'IF',
  'IFNULL',
  'GROUP_CONCAT',
  'JSON_EXTRACT',
  'JSON_UNQUOTE',
  'SUBSTRING_INDEX',
  'TIMESTAMPDIFF',
  'DATEDIFF',
  'YEAR',
  'MONTH',
  'DAY',
  'HOUR',
  'MINUTE',
  'SECOND',
  'CURDATE',
  'CURTIME',
])

export class SQLValidationError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'SQLValidationError'
  }
}

export class SQLSyntaxError extends SQLValidationError {}

export type AnalyzeOptions = {
  dialect: Dialect
  businessSchema: string
}

type AstNode = Record<string, unknown> | AstNode[] | string | number | boolean | null | undefined

function parserDatabase(dialect: Dialect): string {
  return dialect === 'mysql' ? 'MySQL' : 'PostgresQL'
}

/**
 * Validate one read-only query and return physical table names (lowercase).
 */
export function analyzeReadOnlySql(sql: string, options: AnalyzeOptions): string[] {
  if (!sql || !sql.trim()) {
    throw new SQLValidationError('SQL 为空')
  }

  const dialect = options.dialect
  const schema = options.businessSchema.toLowerCase()
  const database = parserDatabase(dialect)
  const safeFunctions = dialect === 'mysql' ? MYSQL_SAFE_FUNCTIONS : PG_SAFE_FUNCTIONS
  const blockedSchemas = dialect === 'mysql' ? MYSQL_BLOCKED_SCHEMAS : PG_BLOCKED_SCHEMAS
  const parser = new Parser()

  let ast: AstNode
  try {
    ast = parser.astify(sql, { database }) as unknown as AstNode
  } catch {
    throw new SQLSyntaxError('SQL 语法解析失败')
  }

  const statements = Array.isArray(ast) ? ast : [ast]
  if (statements.length !== 1) {
    throw new SQLValidationError('只允许执行一条 SQL 查询')
  }

  const statement = statements[0]
  if (!statement || typeof statement !== 'object' || Array.isArray(statement)) {
    throw new SQLValidationError('只允许 SELECT 查询')
  }

  const type = String(statement.type ?? '').toLowerCase()
  if (type !== 'select') {
    throw new SQLValidationError('只允许 SELECT 查询')
  }

  if (statement.into) {
    const into = statement.into as { position?: unknown } | null
    if (into && into.position !== null && into.position !== undefined) {
      throw new SQLValidationError('不允许的 SQL 结构: SELECT INTO')
    }
  }

  walkAst(statement, (node) => {
    if (!node || typeof node !== 'object' || Array.isArray(node)) return

    const nodeType = String(node.type ?? '').toLowerCase()
    if (BLOCKED_STATEMENT_TYPES.has(nodeType)) {
      throw new SQLValidationError(`不允许的 SQL 结构: ${nodeType}`)
    }

    if (nodeType === 'function' || nodeType === 'aggr_func') {
      const name = extractFunctionName(node)
      if (name && !safeFunctions.has(name)) {
        throw new SQLValidationError(`不允许的 SQL 函数: ${name.toLowerCase()}`)
      }
    }
  })

  let tableList: string[]
  try {
    tableList = parser.tableList(sql, { database })
  } catch {
    throw new SQLValidationError('无法确定 SQL 引用的关系')
  }

  const physicalTables = new Set<string>()
  for (const entry of tableList) {
    const parts = entry.split('::')
    const tableName = (parts[2] ?? '').toLowerCase()
    const schemaName = (parts[1] ?? '').toLowerCase()
    const normalizedSchema = !schemaName || schemaName === 'null' ? '' : schemaName

    if (!tableName) {
      throw new SQLValidationError('无法识别 SQL 引用的关系')
    }
    if (dialect === 'postgres' && !normalizedSchema && tableName.startsWith('pg_')) {
      throw new SQLValidationError(`不允许访问系统关系: ${tableName}`)
    }
    if (normalizedSchema && blockedSchemas.has(normalizedSchema)) {
      throw new SQLValidationError(`不允许访问 schema: ${normalizedSchema}`)
    }
    if (normalizedSchema && normalizedSchema !== schema) {
      throw new SQLValidationError(`不允许访问 schema: ${normalizedSchema}`)
    }

    physicalTables.add(tableName)
  }

  return [...physicalTables].sort()
}

function extractFunctionName(node: Record<string, unknown>): string | null {
  const name = node.name
  if (typeof name === 'string') return name.toUpperCase()
  if (name && typeof name === 'object' && !Array.isArray(name)) {
    const n = name as { name?: unknown[] | string }
    if (typeof n.name === 'string') return n.name.toUpperCase()
    if (Array.isArray(n.name) && n.name.length > 0) {
      const last = n.name[n.name.length - 1]
      if (typeof last === 'string') return last.toUpperCase()
      if (last && typeof last === 'object' && 'value' in (last as object)) {
        return String((last as { value: unknown }).value).toUpperCase()
      }
    }
  }
  return null
}

function walkAst(node: AstNode, visit: (node: Record<string, unknown>) => void): void {
  if (node === null || node === undefined) return
  if (Array.isArray(node)) {
    for (const item of node) walkAst(item, visit)
    return
  }
  if (typeof node !== 'object') return

  visit(node)
  for (const value of Object.values(node)) {
    walkAst(value as AstNode, visit)
  }
}
