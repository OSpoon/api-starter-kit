import type { HttpContext } from '@adonisjs/core/http'
import {
  ApiBody,
  ApiOperation,
  ApiQuery,
  ApiResponse,
  ApiSecurity,
} from '@foadonis/openapi/decorators'

import {
  extensionsSchemas,
  piExtensionPackageSchema,
} from '#controllers/agent_configurations/schemas'
import {
  installAiAgentPiExtensionPackage,
  listAiAgentPiExtensionPackages,
  removeAiAgentPiExtensionPackage,
} from '#services/ai_agent_pi_extension_service'
import { recordAuditEvent } from '#services/audit_log'
import { clampLimit } from '#support/pagination'
import { aiAgentPiExtensionPackageSourceValidator } from '#validators/ai_agent_configuration'
import { paginationSearchQueryValidator } from '#validators/pagination'

import {
  dataEnvelope,
  errorResponseSchema,
  paginatedDataEnvelope,
} from '../../openapi/response_schemas.js'

@ApiSecurity('bearerAuth')
export default class AgentExtensionsController {
  @ApiOperation({ summary: '分页获取已安装的 Pi 扩展包' })
  @ApiQuery({ name: 'page', required: false, schema: { type: 'integer', minimum: 1 } })
  @ApiQuery({
    name: 'limit',
    required: false,
    schema: { type: 'integer', minimum: 1, maximum: 100 },
  })
  @ApiResponse({
    status: 200,
    description: '返回已配置的精确版本 npm 扩展包及磁盘安装状态',
    schema: paginatedDataEnvelope(piExtensionPackageSchema),
  })
  async extensions({ request, serialize }: HttpContext) {
    const pagination = await paginationSearchQueryValidator.validate(request.qs())
    const result = await listAiAgentPiExtensionPackages(
      pagination.page ?? 1,
      clampLimit(pagination.limit, 20, 100)
    )
    return serialize({ items: result.items, meta: result.meta })
  }

  @ApiOperation({
    summary: '安装或更新 Pi 扩展包',
    description:
      '复用 Pi 包管理器安装指定 npm 精确版本；相同 npm 包名会替换为新版本。扩展代码会在 Agent 进程内运行。',
  })
  @ApiBody({ type: () => aiAgentPiExtensionPackageSourceValidator, required: true })
  @ApiResponse({
    status: 200,
    description: 'Pi 包管理器已安装并记录该扩展包',
    schema: dataEnvelope(extensionsSchemas.installExtension),
  })
  @ApiResponse({ status: 422, description: '扩展包源无效', schema: errorResponseSchema })
  @ApiResponse({ status: 502, description: '扩展包安装失败', schema: errorResponseSchema })
  async installExtension(ctx: HttpContext) {
    const { source } = await aiAgentPiExtensionPackageSourceValidator.validate(ctx.request.body())
    const installed = await installAiAgentPiExtensionPackage(source)
    await recordAuditEvent(ctx, {
      actorUserId: ctx.auth.getUserOrFail().id,
      action: 'agent.pi_extension_installed',
      targetType: 'pi_extension_package',
      targetId: installed.name,
      metadata: { version: installed.version },
    })
    return ctx.serialize(installed)
  }

  @ApiOperation({ summary: '移除 Pi 扩展包' })
  @ApiBody({ type: () => aiAgentPiExtensionPackageSourceValidator, required: true })
  @ApiResponse({
    status: 200,
    description: 'Pi 扩展包已从配置和安装目录移除',
    schema: dataEnvelope(extensionsSchemas.removeExtension),
  })
  @ApiResponse({ status: 404, description: '扩展包不存在', schema: errorResponseSchema })
  @ApiResponse({ status: 422, description: '扩展包源无效', schema: errorResponseSchema })
  @ApiResponse({ status: 502, description: '扩展包移除失败', schema: errorResponseSchema })
  async removeExtension(ctx: HttpContext) {
    const { source } = await aiAgentPiExtensionPackageSourceValidator.validate(ctx.request.body())
    const removed = await removeAiAgentPiExtensionPackage(source)
    await recordAuditEvent(ctx, {
      actorUserId: ctx.auth.getUserOrFail().id,
      action: 'agent.pi_extension_removed',
      targetType: 'pi_extension_package',
      targetId: removed.name,
      metadata: { version: removed.version },
    })
    return ctx.serialize({ ...removed, removed: true })
  }
}
