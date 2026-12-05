import type { HttpContext } from '@adonisjs/core/http'
import { ApiBody, ApiOperation, ApiResponse, ApiSecurity } from '@foadonis/openapi/decorators'

import {
  agentConfigurationsSchemas,
  configurationResponseSchema,
} from '#controllers/agent_configurations/schemas'
import {
  getAiAgentOpenApiToolSettings,
  getAiAgentToolSettings,
  updateAiAgentToolSettings,
} from '#services/ai_agent_configuration_service'
import { recordAuditEvent } from '#services/audit_log'
import {
  getMineruConfigurationStatus,
  MineruTokenRequiredError,
  updateMineruToken,
} from '#services/mineru_configuration_service'
import {
  updateAiAgentConfigurationValidator,
  updateMineruTokenValidator,
} from '#validators/ai_agent_configuration'

import { dataEnvelope, errorResponseSchema } from '../../openapi/response_schemas.js'

@ApiSecurity('bearerAuth')
export default class AgentConfigurationsController {
  @ApiOperation({ summary: '获取 Agent 工具配置目录' })
  @ApiResponse({
    status: 200,
    description: '内置 Agent 工具的启用状态、执行策略及脱敏后的 MinerU Token',
    schema: dataEnvelope(configurationResponseSchema),
  })
  async show({ serialize }: HttpContext) {
    return serialize({
      tools: await getAiAgentToolSettings(),
      openapi: await getAiAgentOpenApiToolSettings(),
      mineru: await getMineruConfigurationStatus(),
    })
  }

  @ApiOperation({ summary: '更新 Agent 内置工具配置' })
  @ApiBody({ type: () => updateAiAgentConfigurationValidator, required: true })
  @ApiResponse({
    status: 200,
    description: '已更新 Agent 工具配置',
    schema: dataEnvelope(configurationResponseSchema),
  })
  @ApiResponse({ status: 422, description: '工具配置无效', schema: errorResponseSchema })
  async updateConfiguration(ctx: HttpContext) {
    const payload = await updateAiAgentConfigurationValidator.validate(ctx.request.body())
    const configuration = await updateAiAgentToolSettings(payload.tools, payload.openapi)
    await recordAuditEvent(ctx, {
      actorUserId: ctx.auth.getUserOrFail().id,
      action: 'agent.configuration_updated',
      targetType: 'ai_agent_configuration',
      targetId: 1,
      metadata: {
        enabledTools: configuration.enabledTools,
        toolModes: configuration.toolModes,
      },
    })
    return ctx.serialize({
      tools: await getAiAgentToolSettings(),
      openapi: await getAiAgentOpenApiToolSettings(),
      mineru: await getMineruConfigurationStatus(),
    })
  }

  @ApiOperation({ summary: '保存或清除 MinerU API Token' })
  @ApiBody({
    required: true,
    schema: agentConfigurationsSchemas.updateMineruConfigurationBody,
  })
  @ApiResponse({
    status: 200,
    description: '返回工具配置列表和脱敏后的 MinerU Token',
    schema: dataEnvelope(configurationResponseSchema),
  })
  @ApiResponse({ status: 422, description: 'Token 或启用参数无效', schema: errorResponseSchema })
  async updateMineruConfiguration(ctx: HttpContext) {
    const { token, enable } = await ctx.request.validateUsing(updateMineruTokenValidator)
    if ((token === undefined && !enable) || (token === null && enable)) {
      return ctx.response.unprocessableEntity({ message: '请提供 Token 或确认启用现有配置' })
    }
    try {
      await updateMineruToken(token, enable)
    } catch (error) {
      if (error instanceof MineruTokenRequiredError) {
        return ctx.response.unprocessableEntity({ message: error.message })
      }
      throw error
    }
    await recordAuditEvent(ctx, {
      actorUserId: ctx.auth.getUserOrFail().id,
      action: 'agent.mineru_configuration_updated',
      targetType: 'ai_agent_configuration',
      targetId: 1,
      metadata: {
        operation: token === undefined ? 'enable' : token === null ? 'clear' : 'save',
        ...(enable ? { enabled: true } : {}),
      },
    })
    return ctx.serialize({
      tools: await getAiAgentToolSettings(),
      openapi: await getAiAgentOpenApiToolSettings(),
      mineru: await getMineruConfigurationStatus(),
    })
  }
}
