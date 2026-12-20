import OpenAI from 'openai'

import nl2sqlConfig from '#config/nl2sql'
import type DataSource from '#models/data_source'
import { resolveRuntime } from '#nl2sql/datasource/runtime'
import { analyzeReadOnlySql, SQLValidationError } from '#nl2sql/sql/validate'
import { readRuntimeLlmConfiguration } from '#services/llm_configuration_service'

export interface Nl2SqlQueryOutput {
  dataSourceId: number
  dataSourceName: string
  dialect: 'postgres' | 'mysql'
  sql: string
  tables: string[]
  columns: string[]
  rows: unknown[][]
  rowCount: number
  previewRowCount: number
  truncated: boolean
  executionTimeMs: number
  attempts: number
}

function extractSqlFromResponse(raw: string): string {
  const trimmed = raw.trim()
  const fenced = trimmed.match(/```(?:sql)?\s*([\s\S]*?)```/i)
  const candidate = (fenced ? fenced[1]! : trimmed).trim()
  return candidate.replace(/;\s*$/, '')
}

async function generateSql(input: {
  dialect: 'postgres' | 'mysql'
  businessSchema: string
  schemaDocs: string[]
  domainRules: string | null
  question: string
  previousSql?: string
  previousError?: string
  signal?: AbortSignal
}): Promise<string> {
  const llm = await readRuntimeLlmConfiguration()
  const model = llm.chat.model.trim()
  if (!model) {
    throw new Error('请先在后台「Agent 配置」中配置对话模型后再使用外部数据问数')
  }

  const client = new OpenAI({
    apiKey: llm.chat.apiKey?.trim() || 'not-needed',
    ...(llm.chat.baseURL?.trim() ? { baseURL: llm.chat.baseURL.trim() } : {}),
  })

  const systemPrompt = [
    `You are an expert ${input.dialect === 'mysql' ? 'MySQL' : 'PostgreSQL'} SQL generator.`,
    `Generate exactly ONE read-only SELECT (or WITH ... SELECT) query for schema "${input.businessSchema}".`,
    'Rules:',
    '- Output ONLY the raw SQL statement without markdown explanations.',
    '- Never use INSERT, UPDATE, DELETE, DROP, ALTER, TRUNCATE, CREATE, or system catalogs.',
    '- Always include a reasonable LIMIT (at most 200) unless the query returns a single aggregate row.',
    '- Only reference tables and columns present in the provided schema.',
    input.domainRules ? `\nDomain rules:\n${input.domainRules}` : '',
  ]
    .filter(Boolean)
    .join('\n')

  const userParts = [
    'Available tables and columns:',
    input.schemaDocs.join('\n\n'),
    '',
    `User question: ${input.question}`,
  ]
  if (input.previousSql && input.previousError) {
    userParts.push(
      '',
      `Previous SQL failed:`,
      input.previousSql,
      `Error: ${input.previousError}`,
      'Fix the SQL and output ONLY the corrected SQL statement.'
    )
  }

  const completion = await client.chat.completions.create(
    {
      model,
      temperature: 0,
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userParts.join('\n') },
      ],
    },
    { signal: input.signal }
  )

  const content = completion.choices[0]?.message?.content ?? ''
  return extractSqlFromResponse(content)
}

export async function runNl2SqlQuery(input: {
  dataSource: DataSource
  question: string
  previewLimit?: number
  signal?: AbortSignal
}): Promise<Nl2SqlQueryOutput> {
  const { dataSource, question, signal } = input
  const runtime = resolveRuntime(dataSource)
  const previewLimit = Math.min(Math.max(1, input.previewLimit ?? nl2sqlConfig.previewMaxRows), 50)

  const schemaDocs = await runtime.schemaStore.search({
    question,
    topK: nl2sqlConfig.retrievalTopK,
    tableFilter: runtime.allowedTables ?? undefined,
  })
  if (schemaDocs.length === 0) {
    throw new Error(`数据源「${dataSource.name}」未找到可查询的表结构，请检查连接或表白名单配置`)
  }

  const maxAttempts = Math.max(1, nl2sqlConfig.maxRetry + 1)
  let previousSql: string | undefined
  let previousError: string | undefined

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    const sql = await generateSql({
      dialect: runtime.dialect,
      businessSchema: runtime.businessSchema,
      schemaDocs,
      domainRules: dataSource.domainRules,
      question,
      previousSql,
      previousError,
      signal,
    })

    try {
      const tables = analyzeReadOnlySql(sql, {
        dialect: runtime.dialect,
        businessSchema: runtime.businessSchema,
      })

      if (runtime.allowedTables && runtime.allowedTables.length > 0) {
        const allowSet = new Set(runtime.allowedTables.map((t) => t.toLowerCase()))
        const disallowed = tables.filter((t) => !allowSet.has(t.toLowerCase()))
        if (disallowed.length > 0) {
          throw new SQLValidationError(`不允许访问白名单之外的表: ${disallowed.join(', ')}`)
        }
      }

      const execution = await runtime.executor.execute(sql, previewLimit)
      return {
        dataSourceId: dataSource.id,
        dataSourceName: dataSource.name,
        dialect: runtime.dialect,
        sql,
        tables,
        columns: execution.columns,
        rows: execution.rows,
        rowCount: execution.rowCount,
        previewRowCount: execution.previewRowCount,
        truncated: execution.truncated,
        executionTimeMs: execution.executionTimeMs,
        attempts: attempt,
      }
    } catch (error) {
      previousSql = sql
      previousError = error instanceof Error ? error.message : String(error)
      if (attempt >= maxAttempts) {
        throw new Error(`NL2SQL 查询失败（已重试 ${attempt} 次）: ${previousError}`)
      }
    }
  }

  throw new Error('NL2SQL 查询失败')
}
