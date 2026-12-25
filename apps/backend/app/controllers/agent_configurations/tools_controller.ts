import type { HttpContext } from '@adonisjs/core/http'
import { ApiOperation, ApiResponse, ApiSecurity } from '@foadonis/openapi/decorators'

import { toolsSchemas } from '#controllers/agent_configurations/schemas'
import {
  getAiAgentMcpServer,
  serializeAiAgentMcpServer,
} from '#services/ai_agent_mcp_configuration_service'
import { discoverAiAgentMcpServer } from '#services/ai_agent_mcp_service'
import { recordAuditEvent } from '#services/audit_log'
import { aiAgentMcpServerIdValidator } from '#validators/ai_agent_configuration'

import { dataEnvelope } from '../../openapi/response_schemas.js'

@ApiSecurity('bearerAuth')
export default class AgentMcpToolsController {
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
