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
  ApiQuery,
  ApiResponse,
  ApiSecurity,
} from '@foadonis/openapi/decorators'

import { skillSchema, skillsSchemas } from '#controllers/agent_configurations/schemas'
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
import { clampLimit } from '#support/pagination'
import {
  aiAgentSkillCodeValidator,
  installAiAgentSkillsValidator,
  installAiAgentSkillZipValidator,
  updateAiAgentSkillValidator,
} from '#validators/ai_agent_configuration'
import { paginationSearchQueryValidator } from '#validators/pagination'

import {
  dataEnvelope,
  errorResponseSchema,
  paginatedDataEnvelope,
} from '../../openapi/response_schemas.js'

@ApiSecurity('bearerAuth')
export default class AgentSkillsController {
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

  @ApiOperation({ summary: '通过 skills CLI 安装 Agent 技能' })
  @ApiBody({ type: () => installAiAgentSkillsValidator, required: true })
  @ApiResponse({
    status: 200,
    description: '本次新增的技能名称',
    schema: dataEnvelope(skillsSchemas.installSkills),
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
    schema: skillsSchemas.installSkillZipBody,
  })
  @ApiResponse({
    status: 200,
    description: '安装后默认停用的技能名称',
    schema: dataEnvelope(skillsSchemas.installSkillZip),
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
    schema: dataEnvelope(skillsSchemas.removeSkill),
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
}
