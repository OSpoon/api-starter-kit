import type { HttpContext } from '@adonisjs/core/http'
import {
  ApiBody,
  ApiOperation,
  ApiParam,
  ApiResponse,
  ApiSecurity,
} from '@foadonis/openapi/decorators'

import { toolsSchemas } from '#controllers/agent_configurations/schemas'
import {
  getAiAgentMcpServer,
  serializeAiAgentMcpServer,
  setAiAgentMcpToolExecutionMode,
} from '#services/ai_agent_mcp_configuration_service'
import { discoverAiAgentMcpServer } from '#services/ai_agent_mcp_service'
import { recordAuditEvent } from '#services/audit_log'
import {
  aiAgentMcpServerIdValidator,
  updateAiAgentMcpToolExecutionModeValidator,
} from '#validators/ai_agent_configuration'

import { dataEnvelope, errorResponseSchema } from '../../openapi/response_schemas.js'

@ApiSecurity('bearerAuth')
export default class AgentMcpToolsController {
  @ApiOperation({
    summary: '更新 MCP 工具执行方式',
    description:
      '直接执行或确认执行会保存为逐工具设置；新发现的工具以 MCP readOnlyHint 作为初始方式。',
  })
  @ApiParam({
    name: 'id',
    schema: { type: 'string', minLength: 1, maxLength: 64, pattern: /^[^/\\\0]+$/.source },
  })
  @ApiBody({
    required: true,
    schema: toolsSchemas.updateMcpToolExecutionModeBody,
  })
  @ApiResponse({
    status: 200,
    description: '已保存的 MCP 工具执行方式',
    schema: dataEnvelope(toolsSchemas.updateMcpToolExecutionMode),
  })
  @ApiResponse({ status: 403, description: '无权更新 MCP 配置', schema: errorResponseSchema })
  @ApiResponse({ status: 404, description: 'MCP 服务不存在', schema: errorResponseSchema })
  @ApiResponse({ status: 422, description: '工具名称或执行方式无效', schema: errorResponseSchema })
  async updateMcpToolExecutionMode(ctx: HttpContext) {
    const payload = await updateAiAgentMcpToolExecutionModeValidator.validate(ctx.request.body())
    const { id } = await aiAgentMcpServerIdValidator.validate({ id: ctx.request.param('id') })
    const result = await setAiAgentMcpToolExecutionMode(id, payload.toolName, payload.mode)
    await recordAuditEvent(ctx, {
      actorUserId: ctx.auth.getUserOrFail().id,
      action: 'agent.mcp_tool_execution_mode_updated',
      targetType: 'mcp_server_tool',
      targetId: `${id}:${payload.toolName}`,
      metadata: { mode: payload.mode },
    })
    return ctx.serialize(result)
  }

  @ApiOperation({ summary: '启动 MCP 服务并读取其工具目录' })
  @ApiResponse({
    status: 200,
    description: 'MCP 工具名称、说明、执行方式和只读标记',
    schema: dataEnvelope(toolsSchemas.discoverMcpTools),
  })
  async discoverMcpTools(ctx: HttpContext) {
    const { id } = await aiAgentMcpServerIdValidator.validate({ id: ctx.request.param('id') })
    const server = await getAiAgentMcpServer(id)
    const discovery = await discoverAiAgentMcpServer(server)
    await recordAuditEvent(ctx, {
      actorUserId: ctx.auth.getUserOrFail().id,
      action: 'agent.mcp_tools_discovered',
      targetType: 'mcp_server',
      targetId: server.id,
      metadata: {
        toolCount: discovery.tools.length,
        resourcesSupported: discovery.capabilities.resources,
        promptsSupported: discovery.capabilities.prompts,
      },
    })
    return ctx.serialize({
      tools: discovery.tools,
      capabilities: discovery.capabilities,
      server: serializeAiAgentMcpServer(server),
    })
  }
}
