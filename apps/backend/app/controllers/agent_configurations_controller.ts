import { randomUUID } from 'node:crypto'
import { createWriteStream } from 'node:fs'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pipeline } from 'node:stream/promises'

import type { HttpContext } from '@adonisjs/core/http'
import {
  ApiBody,
  ApiOperation,
  ApiParam,
  ApiQuery,
  ApiResponse,
  ApiSecurity,
} from '@foadonis/openapi/decorators'

import {
  getAiAgentOpenApiToolSettings,
  getAiAgentToolSettings,
  updateAiAgentToolSettings,
} from '#services/ai_agent_configuration_service'
import {
  getAiAgentMcpConfiguration,
  getAiAgentMcpServer,
  listAiAgentMcpServers,
  replaceAiAgentMcpConfiguration,
  serializeAiAgentMcpServer,
  setAiAgentMcpToolExecutionMode,
  updateAiAgentMcpServer,
} from '#services/ai_agent_mcp_configuration_service'
import { discoverAiAgentMcpServer } from '#services/ai_agent_mcp_service'
import {
  installAiAgentPiExtensionPackage,
  listAiAgentPiExtensionPackages,
  removeAiAgentPiExtensionPackage,
} from '#services/ai_agent_pi_extension_service'
import {
  installAiAgentSkills,
  installAiAgentSkillZip,
  listAiAgentSkills,
  removeAiAgentSkill,
  updateAiAgentSkill,
  validateAiAgentSkillSource,
} from '#services/ai_agent_skill_service'
import { AiAgentSkillZipError } from '#services/ai_agent_skill_zip'
import { recordAuditEvent } from '#services/audit_log'
import {
  getMineruConfigurationStatus,
  MineruTokenRequiredError,
  updateMineruToken,
} from '#services/mineru_configuration_service'
import { clampLimit } from '#support/pagination'
import {
  aiAgentMcpServerIdValidator,
  aiAgentPiExtensionPackageSourceValidator,
  aiAgentSkillCodeValidator,
  installAiAgentSkillsValidator,
  installAiAgentSkillZipValidator,
  updateAiAgentConfigurationValidator,
  updateAiAgentMcpConfigurationValidator,
  updateAiAgentMcpServerValidator,
  updateAiAgentMcpToolExecutionModeValidator,
  updateAiAgentSkillValidator,
  updateMineruTokenValidator,
} from '#validators/ai_agent_configuration'
import { paginationSearchQueryValidator } from '#validators/pagination'

import {
  type ApiSchema,
  dataEnvelope,
  errorResponseSchema,
  paginatedDataEnvelope,
} from '../openapi/response_schemas.js'

const toolSettingSchema: ApiSchema = {
  type: 'object',
  required: ['code', 'enabled', 'mode', 'modeConfigurable', 'requiresConfirmation'],
  properties: {
    code: { type: 'string' },
    enabled: { type: 'boolean' },
    mode: { type: 'string', enum: ['direct', 'confirm'] },
    modeConfigurable: { type: 'boolean' },
    requiresConfirmation: { type: 'boolean' },
  },
}

const mineruStatusSchema: ApiSchema = {
  type: 'object',
  required: ['source', 'maskedToken'],
  properties: {
    source: { type: 'string', nullable: true, enum: ['web'] },
    maskedToken: { type: 'string', nullable: true },
  },
}

const skillSchema: ApiSchema = {
  type: 'object',
  required: ['code', 'name', 'description', 'enabled', 'updatedAt'],
  properties: {
    code: { type: 'string' },
    name: { type: 'string' },
    description: { type: 'string' },
    enabled: { type: 'boolean' },
    updatedAt: { type: 'string', format: 'date-time' },
  },
}

const piExtensionPackageSchema: ApiSchema = {
  type: 'object',
  required: ['source', 'name', 'version', 'installedVersion', 'installed', 'updatedAt'],
  properties: {
    source: { type: 'string' },
    name: { type: 'string' },
    version: { type: 'string' },
    installedVersion: { type: 'string', nullable: true },
    installed: { type: 'boolean' },
    updatedAt: { type: 'string', format: 'date-time', nullable: true },
  },
}

const mcpServerSchema: ApiSchema = {
  type: 'object',
  required: [
    'id',
    'name',
    'description',
    'timeout',
    'type',
    'command',
    'args',
    'cwd',
    'url',
    'enabled',
    'environmentConfigured',
    'headersConfigured',
    'updatedAt',
  ],
  properties: {
    id: { type: 'string' },
    name: { type: 'string' },
    description: { type: 'string', nullable: true },
    timeout: { type: 'number', nullable: true, minimum: 0 },
    type: { type: 'string', enum: ['stdio', 'http'] },
    command: { type: 'string', nullable: true },
    args: { type: 'array', items: { type: 'string' } },
    cwd: { type: 'string', nullable: true },
    url: { type: 'string', nullable: true },
    enabled: { type: 'boolean' },
    environmentConfigured: { type: 'boolean' },
    headersConfigured: { type: 'boolean' },
    updatedAt: { type: 'string', format: 'date-time' },
  },
}

const configurationResponseSchema: ApiSchema = {
  type: 'object',
  required: ['tools', 'openapi', 'mineru'],
  properties: {
    tools: { type: 'array', items: toolSettingSchema },
    openapi: {
      type: 'object',
      required: ['enabled', 'methodModes'],
      properties: {
        enabled: { type: 'boolean' },
        methodModes: {
          type: 'object',
          required: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'],
          properties: {
            GET: { type: 'string', enum: ['disabled', 'direct', 'confirm'] },
            POST: { type: 'string', enum: ['disabled', 'direct', 'confirm'] },
            PUT: { type: 'string', enum: ['disabled', 'direct', 'confirm'] },
            PATCH: { type: 'string', enum: ['disabled', 'direct', 'confirm'] },
            DELETE: { type: 'string', enum: ['disabled', 'direct', 'confirm'] },
          },
        },
      },
    },
    mineru: mineruStatusSchema,
  },
}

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
    schema: {
      type: 'object',
      anyOf: [{ required: ['token'] }, { required: ['enable'] }],
      properties: {
        token: { type: 'string', nullable: true, writeOnly: true, minLength: 1, maxLength: 1024 },
        enable: { type: 'boolean', description: '保存 Token 时启用 PDF 读取工具' },
      },
    },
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

  @ApiOperation({ summary: '获取已安装的 Agent 技能' })
  @ApiQuery({ name: 'page', required: false, schema: { type: 'integer', minimum: 1 } })
  @ApiQuery({
    name: 'limit',
    required: false,
    schema: { type: 'integer', minimum: 1, maximum: 100 },
  })
  @ApiResponse({
    status: 200,
    description: '分页返回已安装技能的名称、说明和启用状态',
    schema: paginatedDataEnvelope(skillSchema),
  })
  async skills({ request, serialize }: HttpContext) {
    const pagination = await paginationSearchQueryValidator.validate(request.qs())
    const result = await listAiAgentSkills(
      pagination.page ?? 1,
      clampLimit(pagination.limit, 20, 100)
    )
    return serialize({ items: result.items, meta: result.meta })
  }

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
    schema: dataEnvelope({
      type: 'object',
      required: ['source', 'name', 'version'],
      properties: {
        source: { type: 'string' },
        name: { type: 'string' },
        version: { type: 'string' },
      },
    }),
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
    schema: dataEnvelope({
      type: 'object',
      required: ['source', 'name', 'version', 'removed'],
      properties: {
        source: { type: 'string' },
        name: { type: 'string' },
        version: { type: 'string' },
        removed: { type: 'boolean', enum: [true] },
      },
    }),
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

  @ApiOperation({ summary: '通过 skills CLI 安装 Agent 技能' })
  @ApiBody({ type: () => installAiAgentSkillsValidator, required: true })
  @ApiResponse({
    status: 200,
    description: '本次新增的技能名称',
    schema: dataEnvelope({
      type: 'object',
      required: ['installed'],
      properties: { installed: { type: 'array', items: { type: 'string' } } },
    }),
  })
  @ApiResponse({ status: 422, description: '来源地址无效', schema: errorResponseSchema })
  async installSkills(ctx: HttpContext) {
    const payload = await installAiAgentSkillsValidator.validate(ctx.request.body())
    try {
      validateAiAgentSkillSource(payload.source)
    } catch (error) {
      return ctx.response.unprocessableEntity({
        message: error instanceof Error ? error.message : '技能来源地址无效',
      })
    }
    const installed = await installAiAgentSkills(payload.source)
    await recordAuditEvent(ctx, {
      actorUserId: ctx.auth.getUserOrFail().id,
      action: 'agent.skills_installed',
      targetType: 'ai_agent_skills',
      metadata: { installedCount: installed.length },
    })
    return ctx.serialize({ installed })
  }

  @ApiOperation({ summary: '从上传的 ZIP 安装单个 Agent 技能' })
  @ApiBody({
    mediaType: 'multipart/form-data',
    required: true,
    schema: {
      type: 'object',
      required: ['file'],
      properties: {
        file: { type: 'string', format: 'binary', description: '单次请求体最大 20 MB。' },
      },
    },
  })
  @ApiResponse({
    status: 200,
    description: '安装后默认停用的技能名称',
    schema: dataEnvelope({
      type: 'object',
      required: ['installed'],
      properties: { installed: { type: 'array', items: { type: 'string' } } },
    }),
  })
  @ApiResponse({ status: 409, description: '技能代码已存在', schema: errorResponseSchema })
  @ApiResponse({ status: 422, description: 'ZIP 或技能包无效', schema: errorResponseSchema })
  async installSkillZip(ctx: HttpContext) {
    if (!ctx.request.is(['multipart/form-data'])) {
      return ctx.response.unprocessableEntity({ message: '请上传 ZIP 文件' })
    }
    const temporary = await mkdtemp(join(tmpdir(), 'agent-skill-upload-'))
    try {
      ctx.request.multipart.onFile('file', { deferValidations: true }, async (part, report) => {
        const tmpPath = join(temporary, randomUUID())
        part.pause()
        part.on('data', report)
        await pipeline(part, createWriteStream(tmpPath, { flags: 'wx', mode: 0o600 }))
        return { tmpPath }
      })
      await ctx.request.multipart.process()
      const { file } = await ctx.request.validateUsing(installAiAgentSkillZipValidator)
      if (!file.tmpPath) throw new AiAgentSkillZipError('ZIP 文件无效')
      const installed = await installAiAgentSkillZip(file.tmpPath)
      await recordAuditEvent(ctx, {
        actorUserId: ctx.auth.getUserOrFail().id,
        action: 'agent.skills_installed',
        targetType: 'ai_agent_skills',
        metadata: { installedCount: installed.length, source: 'zip' },
      })
      return ctx.serialize({ installed })
    } finally {
      await rm(temporary, { recursive: true, force: true })
    }
  }

  @ApiOperation({ summary: '更新 Agent 技能的启用状态' })
  @ApiBody({ type: () => updateAiAgentSkillValidator, required: true })
  @ApiResponse({ status: 200, description: '更新后的技能', schema: dataEnvelope(skillSchema) })
  @ApiResponse({ status: 404, description: '技能不存在', schema: errorResponseSchema })
  async updateSkill(ctx: HttpContext) {
    const payload = await updateAiAgentSkillValidator.validate(ctx.request.body())
    const { code } = await aiAgentSkillCodeValidator.validate({ code: ctx.request.param('code') })
    const skill = await updateAiAgentSkill(code, payload.enabled)
    await recordAuditEvent(ctx, {
      actorUserId: ctx.auth.getUserOrFail().id,
      action: 'agent.skill_enabled_state_updated',
      targetType: 'ai_agent_skill',
      targetId: code,
      metadata: { enabled: skill.enabled },
    })
    return ctx.serialize(skill)
  }

  @ApiOperation({ summary: '移除 Agent 技能' })
  @ApiResponse({
    status: 200,
    description: 'Agent 技能已移除',
    schema: dataEnvelope({
      type: 'object',
      required: ['code', 'removed'],
      properties: { code: { type: 'string' }, removed: { type: 'boolean', enum: [true] } },
    }),
  })
  @ApiResponse({ status: 404, description: '技能不存在', schema: errorResponseSchema })
  async removeSkill(ctx: HttpContext) {
    const { code } = await aiAgentSkillCodeValidator.validate({ code: ctx.request.param('code') })
    const skill = await removeAiAgentSkill(code)
    await recordAuditEvent(ctx, {
      actorUserId: ctx.auth.getUserOrFail().id,
      action: 'agent.skill_removed',
      targetType: 'ai_agent_skill',
      targetId: code,
      metadata: { enabled: skill.enabled },
    })
    return ctx.serialize({ code, removed: true })
  }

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
    schema: dataEnvelope({
      type: 'object',
      required: ['mcpServers'],
      properties: {
        mcpServers: {
          type: 'object',
          additionalProperties: {
            oneOf: [
              {
                type: 'object',
                required: [
                  'id',
                  'type',
                  'command',
                  'args',
                  'cwd',
                  'environmentKeys',
                  'headerNames',
                ],
                properties: {
                  id: { type: 'string', format: 'uuid' },
                  type: { type: 'string', enum: ['stdio'] },
                  description: { type: 'string' },
                  enabled: { type: 'boolean' },
                  timeout: { type: 'number', minimum: 0, exclusiveMinimum: true },
                  command: { type: 'string' },
                  args: { type: 'array', items: { type: 'string' } },
                  cwd: { type: 'string', nullable: true },
                  inheritEnv: { type: 'boolean' },
                  stderr: { type: 'string', enum: ['pipe', 'inherit'] },
                  environmentKeys: { type: 'array', items: { type: 'string' } },
                  headerNames: { type: 'array', items: { type: 'string' } },
                  maxMessageBytes: { type: 'integer', minimum: 1 },
                  maxStderrBytes: { type: 'integer', minimum: 1 },
                  closeTimeoutMs: { type: 'integer', minimum: 0 },
                },
              },
              {
                type: 'object',
                required: ['id', 'type', 'url', 'environmentKeys', 'headerNames'],
                properties: {
                  id: { type: 'string', format: 'uuid' },
                  type: { type: 'string', enum: ['http', 'streamable-http'] },
                  description: { type: 'string' },
                  enabled: { type: 'boolean' },
                  timeout: { type: 'number', minimum: 0, exclusiveMinimum: true },
                  url: { type: 'string', format: 'uri' },
                  environmentKeys: { type: 'array', items: { type: 'string' } },
                  headerNames: { type: 'array', items: { type: 'string' } },
                  openGetStream: { type: 'boolean' },
                  maxMessageBytes: { type: 'integer', minimum: 1 },
                  reconnect: {
                    type: 'object',
                    properties: {
                      initialDelayMs: { type: 'integer', minimum: 0 },
                      maxDelayMs: { type: 'integer', minimum: 0 },
                      maxRetries: { type: 'integer', minimum: 0 },
                    },
                  },
                },
              },
            ],
          },
        },
      },
    }),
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
    schema: dataEnvelope({
      type: 'object',
      required: ['items'],
      properties: { items: { type: 'array', items: mcpServerSchema } },
    }),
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
    schema: {
      type: 'object',
      required: ['toolName', 'mode'],
      properties: {
        toolName: {
          type: 'string',
          minLength: 1,
          maxLength: 256,
          pattern: /^[^\0]+$/.source,
        },
        mode: { type: 'string', enum: ['direct', 'confirm'] },
      },
    },
  })
  @ApiResponse({
    status: 200,
    description: '已保存的 MCP 工具执行方式',
    schema: dataEnvelope({
      type: 'object',
      required: ['toolName', 'mode'],
      properties: {
        toolName: { type: 'string' },
        mode: { type: 'string', enum: ['direct', 'confirm'] },
      },
    }),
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
    schema: dataEnvelope({
      type: 'object',
      required: ['tools', 'capabilities', 'server'],
      properties: {
        capabilities: {
          type: 'object',
          required: ['tools', 'resources', 'prompts'],
          properties: {
            tools: { type: 'boolean' },
            resources: { type: 'boolean' },
            prompts: { type: 'boolean' },
          },
        },
        tools: {
          type: 'array',
          items: {
            type: 'object',
            required: ['name', 'description', 'inputSchema', 'readOnlyHint', 'executionMode'],
            properties: {
              name: { type: 'string' },
              title: { type: 'string' },
              description: { type: 'string' },
              inputSchema: { type: 'object', additionalProperties: true },
              outputSchema: { type: 'object', additionalProperties: true },
              annotations: { type: 'object', additionalProperties: true },
              execution: { type: 'object', additionalProperties: true },
              meta: { type: 'object', additionalProperties: true },
              readOnlyHint: { type: 'boolean' },
              executionMode: { type: 'string', enum: ['direct', 'confirm'] },
            },
          },
        },
        server: mcpServerSchema,
      },
    }),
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
