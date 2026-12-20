import { Bouncer } from '@adonisjs/bouncer'
import logger from '@adonisjs/core/services/logger'

import { access } from '#abilities/main'
import type { AgentTool } from '#ai/agent'
import type { AiAgentToolContext } from '#ai/core/ai_agent_tool_context'
import DataSource from '#models/data_source'
import User from '#models/user'
import { runNl2SqlQuery } from '#nl2sql/query/run_nl2sql_query'
import { recordAuditEvent } from '#services/audit_log'

function summarizeBusinessRules(rules: string | null): string | null {
  const trimmed = rules?.trim()
  if (!trimmed) return null
  if (trimmed.length <= 300) return trimmed
  return `${trimmed.slice(0, 300)}...`
}

export function createQueryNl2SqlDataSourceTool(context: AiAgentToolContext): AgentTool {
  return {
    name: 'query_nl2sql_datasource',
    label: '查询外部只读数据源 (NL2SQL)',
    description:
      '向后台「数据连接」中配置的外部只读数据库（PostgreSQL / MySQL）发起自然语言只读问数（NL2SQL）。无需让用户手动选择数据源：直接传入 question 即可——若只有 1 个可用数据源会自动直接查询；若有多个数据源，会返回各数据源的名称、库名、表白名单与业务规则摘要，请根据用户意图自动挑选最匹配的 dataSourceId 再次调用（仅在多个数据源语义高度重叠无法区分时再向用户确认）。不可用于查询主应用业务库。',
    parameters: {
      type: 'object',
      properties: {
        dataSourceId: {
          type: 'number',
          description:
            '目标外部数据源 ID（可选；省略时若仅 1 个可用数据源则自动直接查询，多个时返回数据源目录供按意图选择）',
        },
        question: {
          type: 'string',
          description: '用户的自然语言问数问题',
        },
        previewLimit: {
          type: 'number',
          description: '返回预览行数上限，默认 20，最大 50',
        },
      },
      additionalProperties: false,
    },
    async execute(_toolCallId, rawArgs, signal) {
      const startedAt = performance.now()
      const user = await User.find(context.userId)
      if (!user) {
        return {
          content: [{ type: 'text', text: '无法识别当前用户，无法查询外部数据源。' }],
          details: { error: 'unauthenticated' },
        }
      }

      const bouncer = new Bouncer(() => user, { access })
      const allowed = await bouncer.allows('access', 'nl2sql:query')
      if (!allowed) {
        logger.info(
          {
            event: 'nl2sql.query',
            userId: user.id,
            authorization: 'denied',
            permission: 'nl2sql:query',
          },
          'Denied NL2SQL tool execution'
        )
        await recordAuditEvent(null, {
          actorUserId: user.id,
          source: 'ai_agent',
          outcome: 'denied',
          action: 'agent.nl2sql_query_rejected',
          targetType: 'nl2sql_data_source',
          metadata: { permission: 'nl2sql:query' },
        })
        return {
          content: [{ type: 'text', text: '当前用户缺少 nl2sql:query 权限，无法查询外部数据源。' }],
          details: { error: 'forbidden', permissionCode: 'nl2sql:query' },
        }
      }

      const args = (rawArgs && typeof rawArgs === 'object' ? rawArgs : {}) as {
        dataSourceId?: number
        question?: string
        previewLimit?: number
      }

      const question = args.question?.trim()
      let dataSource: DataSource | null = null
      let autoSelected = false

      if (!args.dataSourceId) {
        const sources = await DataSource.query().where('status', 'active').orderBy('id', 'desc')
        if (sources.length === 0) {
          return {
            content: [
              {
                type: 'text',
                text: '当前没有已启用的外部数据源。请先在管理后台「数据连接」页面配置。',
              },
            ],
            details: { resultCount: 0 },
          }
        }

        if (sources.length === 1 && question) {
          dataSource = sources[0]!
          autoSelected = true
        } else {
          const list = sources.map((ds) => ({
            id: ds.id,
            name: ds.name,
            dialect: ds.dialect,
            database: ds.database,
            businessSchema: ds.businessSchema,
            tableAllowlist: ds.tableAllowlist,
            businessRulesSummary: summarizeBusinessRules(ds.domainRules),
          }))
          return {
            content: [
              {
                type: 'text',
                text: JSON.stringify(
                  {
                    dataSources: list,
                    hint: '请根据用户问题与上述数据源的名称、库名、表白名单及业务规则摘要，自动选择最匹配的 dataSourceId 再次调用 query_nl2sql_datasource；仅在多个数据源高度重叠无法判断时再向用户确认。',
                  },
                  null,
                  2
                ),
              },
            ],
            details: { resultCount: list.length },
          }
        }
      }

      if (!question) {
        return {
          content: [{ type: 'text', text: '请提供要查询的自然语言问题（question）。' }],
          details: { error: 'invalid_arguments' },
        }
      }

      if (!dataSource) {
        dataSource = await DataSource.find(args.dataSourceId!)
      }
      if (!dataSource) {
        return {
          content: [{ type: 'text', text: `未找到 ID 为 ${args.dataSourceId} 的外部数据源。` }],
          details: { error: 'not_found' },
        }
      }

      if (dataSource.status === 'disabled') {
        await recordAuditEvent(null, {
          actorUserId: user.id,
          source: 'ai_agent',
          outcome: 'denied',
          action: 'agent.nl2sql_query_rejected',
          targetType: 'nl2sql_data_source',
          targetId: dataSource.id,
          metadata: { dataSourceName: dataSource.name, reason: 'data_source_disabled' },
        })
        return {
          content: [
            { type: 'text', text: `数据源「${dataSource.name}」当前已禁用，无法执行查询。` },
          ],
          details: { error: 'disabled', dataSourceId: dataSource.id },
        }
      }

      try {
        const result = await runNl2SqlQuery({
          dataSource,
          question,
          previewLimit: args.previewLimit,
          signal,
        })

        logger.info(
          {
            event: 'nl2sql.query',
            userId: user.id,
            dataSourceId: dataSource.id,
            autoSelected,
            dialect: result.dialect,
            tables: result.tables,
            sql: result.sql,
            rowCount: result.rowCount,
            previewRowCount: result.previewRowCount,
            truncated: result.truncated,
            attempts: result.attempts,
            durationMs: Math.round(performance.now() - startedAt),
            authorization: 'allowed',
          },
          'Executed NL2SQL read-only query'
        )

        await recordAuditEvent(null, {
          actorUserId: user.id,
          source: 'ai_agent',
          outcome: 'success',
          action: 'agent.nl2sql_query_executed',
          targetType: 'nl2sql_data_source',
          targetId: dataSource.id,
          metadata: {
            dataSourceName: dataSource.name,
            autoSelected,
            dialect: result.dialect,
            tables: result.tables,
            rowCount: result.rowCount,
            truncated: result.truncated,
          },
        })

        return {
          content: [
            {
              type: 'text',
              text: JSON.stringify(
                {
                  ...result,
                  dataSourceId: dataSource.id,
                  dataSourceName: dataSource.name,
                  autoSelected,
                },
                null,
                2
              ),
            },
          ],
          details: {
            dataSourceId: dataSource.id,
            autoSelected,
            resultCount: result.rowCount,
            previewRowCount: result.previewRowCount,
            truncated: result.truncated,
          },
        }
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error)
        logger.warn(
          {
            event: 'nl2sql.query',
            userId: user.id,
            dataSourceId: dataSource.id,
            durationMs: Math.round(performance.now() - startedAt),
            error: message,
          },
          'NL2SQL query execution failed'
        )
        await recordAuditEvent(null, {
          actorUserId: user.id,
          source: 'ai_agent',
          outcome: 'failure',
          action: 'agent.nl2sql_query_failed',
          targetType: 'nl2sql_data_source',
          targetId: dataSource.id,
          metadata: { dataSourceName: dataSource.name, error: message },
        })
        return {
          content: [{ type: 'text', text: `外部数据源查询失败：${message}` }],
          details: { error: 'execution_failed', message },
        }
      }
    },
  }
}
