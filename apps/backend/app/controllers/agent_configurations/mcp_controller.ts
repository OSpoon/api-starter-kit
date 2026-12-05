import type { HttpContext } from '@adonisjs/core/http'
import {
  ApiBody,
  ApiOperation,
  ApiQuery,
  ApiResponse,
  ApiSecurity,
} from '@foadonis/openapi/decorators'

import { mcpSchemas, mcpServerSchema } from '#controllers/agent_configurations/schemas'
import {
  getAiAgentMcpConfiguration,
  listAiAgentMcpServers,
  replaceAiAgentMcpConfiguration,
  updateAiAgentMcpServer,
} from '#services/ai_agent_mcp_configuration_service'
import { recordAuditEvent } from '#services/audit_log'
import { clampLimit } from '#support/pagination'
import {
  aiAgentMcpServerIdValidator,
  updateAiAgentMcpConfigurationValidator,
  updateAiAgentMcpServerValidator,
} from '#validators/ai_agent_configuration'
import { paginationSearchQueryValidator } from '#validators/pagination'

import {
  dataEnvelope,
  errorResponseSchema,
  paginatedDataEnvelope,
} from '../../openapi/response_schemas.js'

@ApiSecurity('bearerAuth')
export default class AgentMcpConfigurationsController {
  @ApiOperation({ summary: '分页获取已配置的 MCP 服务' })
  @ApiQuery({ name: 'page', required: false, schema: { type: 'integer', minimum: 1 } })
  @ApiQuery({
    name: 'limit',
    required: false,
    schema: { type: 'integer', minimum: 1, maximum: 100 },
  })
  @ApiResponse({
    status: 200,
    description: '返回服务配置元数据，不包含环境变量值',
    schema: paginatedDataEnvelope(mcpServerSchema),
  })
  async mcpServers({ request, serialize }: HttpContext) {
    const pagination = await paginationSearchQueryValidator.validate(request.qs())
    const result = await listAiAgentMcpServers(
      pagination.page ?? 1,
      clampLimit(pagination.limit, 20, 100)
    )
    return serialize({ items: result.items, meta: result.meta })
  }

  @ApiOperation({ summary: '获取共享 MCP 服务配置' })
  @ApiResponse({
    status: 200,
    description: '返回 stdio 或 Streamable HTTP 配置及已保存密钥名称；不包含环境变量或请求头值',
    schema: dataEnvelope(mcpSchemas.mcpConfiguration),
  })
  async mcpConfiguration({ serialize }: HttpContext) {
    return serialize(await getAiAgentMcpConfiguration())
  }

  @ApiOperation({
    summary: '替换共享 MCP 服务配置',
    description:
      '支持 pi-mcp 的 stdio 与 Streamable HTTP 字段，包括 description、enabled 和 timeout。编辑时传入 id 以更新同一服务（可改名或切换类型），新增时省略 id。env 与 headers 会加密保存且不会回显；传入变量按名称合并，removeEnvironmentKeys/removeHeaderNames 用于删除单项，传空对象时清除全部。',
  })
  @ApiBody({ type: () => updateAiAgentMcpConfigurationValidator, required: true })
  @ApiResponse({
    status: 200,
    description: '已保存的 MCP 服务列表',
    schema: dataEnvelope(mcpSchemas.updateMcpConfiguration),
  })
  @ApiResponse({
    status: 422,
    description: '传输类型、命令、参数、URL、环境变量或请求头无效',
    schema: errorResponseSchema,
  })
  @ApiResponse({
    status: 404,
    description: '待编辑的 MCP 服务已不存在',
    schema: errorResponseSchema,
  })
  async updateMcpConfiguration(ctx: HttpContext) {
    const payload = await updateAiAgentMcpConfigurationValidator.validate(ctx.request.body())
    const entries = Object.fromEntries(
      Object.entries(payload.mcpServers).map(([name, server]) => [
        name,
        server.type === 'http' || server.type === 'streamable-http' || 'url' in server
          ? {
              id: server.id,
              type: 'http' as const,
              description: server.description,
              enabled: server.enabled,
              timeout: server.timeout,
              url: server.url,
              headers: server.headers,
              removeEnvironmentKeys: server.removeEnvironmentKeys,
              removeHeaderNames: server.removeHeaderNames,
              openGetStream: server.openGetStream,
              maxMessageBytes: server.maxMessageBytes,
              reconnect: server.reconnect,
            }
          : {
              id: server.id,
              type: 'stdio' as const,
              description: server.description,
              enabled: server.enabled,
              timeout: server.timeout,
              command: server.command,
              args: server.args ?? [],
              cwd: server.cwd,
              environment: server.env,
              removeEnvironmentKeys: server.removeEnvironmentKeys,
              removeHeaderNames: server.removeHeaderNames,
              inheritEnv: server.inheritEnv,
              stderr: server.stderr,
              maxMessageBytes: server.maxMessageBytes,
              maxStderrBytes: server.maxStderrBytes,
              closeTimeoutMs: server.closeTimeoutMs,
            },
      ])
    )
    const items = await replaceAiAgentMcpConfiguration(entries)
    await recordAuditEvent(ctx, {
      actorUserId: ctx.auth.getUserOrFail().id,
      action: 'agent.mcp_configuration_updated',
      targetType: 'ai_agent_configuration',
      targetId: 1,
      metadata: { serverCount: items.length },
    })
    return ctx.serialize({ items })
  }

  @ApiOperation({ summary: '启用或停用 MCP 服务及其全部工具' })
  @ApiBody({ type: () => updateAiAgentMcpServerValidator, required: true })
  @ApiResponse({
    status: 200,
    description: '更新后的 MCP 服务状态',
    schema: dataEnvelope(mcpServerSchema),
  })
  @ApiResponse({ status: 404, description: 'MCP 服务不存在', schema: errorResponseSchema })
  async updateMcpServer(ctx: HttpContext) {
    const payload = await updateAiAgentMcpServerValidator.validate(ctx.request.body())
    const { id } = await aiAgentMcpServerIdValidator.validate({ id: ctx.request.param('id') })
    const server = await updateAiAgentMcpServer(id, payload)
    await recordAuditEvent(ctx, {
      actorUserId: ctx.auth.getUserOrFail().id,
      action: 'agent.mcp_server_enabled_state_updated',
      targetType: 'mcp_server',
      targetId: server.id,
      metadata: { enabled: server.enabled },
    })
    return ctx.serialize(server)
  }
}
