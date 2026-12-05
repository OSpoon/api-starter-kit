import type { HttpContext } from '@adonisjs/core/http'
import {
  ApiBody,
  ApiOperation,
  ApiQuery,
  ApiResponse,
  ApiSecurity,
} from '@foadonis/openapi/decorators'

import { currentUser } from '#controllers/ai_chat/helpers'
import {
  aiChatAudioTranscriptionSchema,
  aiChatAudioUploadSchema,
  aiChatUsageSchema,
  supportSchemas,
} from '#controllers/ai_chat/schemas'
import { listEnabledAiAgentSkills } from '#services/ai_agent_skill_service'
import { getAudioMimeType, transcribeAudio } from '#services/ai_speech_service'
import { getAiUsageSummary } from '#services/ai_usage_service'
import { clampLimit } from '#support/pagination'
import { paginationSearchQueryValidator } from '#validators/pagination'

import {
  dataEnvelope,
  errorResponseSchema,
  paginatedDataEnvelope,
} from '../../openapi/response_schemas.js'

@ApiSecurity('bearerAuth')
@ApiSecurity('integrationApiKey')
@ApiResponse({
  status: 401,
  description: 'Bearer Token 或 API Key 无效',
  schema: errorResponseSchema,
})
@ApiResponse({ status: 403, description: '请求凭据无权访问该资源', schema: errorResponseSchema })
export default class AiChatSupportController {
  @ApiOperation({
    summary: '获取可在 AI 聊天中选择的技能',
    description: '返回当前已启用技能的代码和说明，供聊天输入框的 @ 技能选择使用。',
  })
  @ApiQuery({
    name: 'page',
    required: false,
    description: '页码，从 1 开始',
    schema: { type: 'integer', minimum: 1 },
  })
  @ApiQuery({
    name: 'limit',
    required: false,
    description: '每页数量，默认 20，最大 100',
    schema: { type: 'integer', minimum: 1, maximum: 100 },
  })
  @ApiQuery({
    name: 'search',
    required: false,
    description: '按技能代码或名称筛选',
    schema: { type: 'string', maxLength: 200 },
  })
  @ApiResponse({
    status: 200,
    description: '已启用技能分页列表',
    schema: paginatedDataEnvelope(supportSchemas.skills),
  })
  async skills(ctx: HttpContext) {
    const { request, serialize } = ctx
    const pagination = await paginationSearchQueryValidator.validate(request.qs())
    const search = pagination.search?.toLowerCase()
    const enabledSkills = await listEnabledAiAgentSkills()
    const skills = enabledSkills.filter(
      (skill) =>
        !search ||
        skill.code.toLowerCase().includes(search) ||
        skill.name.toLowerCase().includes(search)
    )
    const limit = clampLimit(pagination.limit, 20, 100)
    const lastPage = Math.max(1, Math.ceil(skills.length / limit))
    const currentPage = Math.min(pagination.page ?? 1, lastPage)
    const offset = (currentPage - 1) * limit

    return serialize({
      items: skills
        .slice(offset, offset + limit)
        .map(({ code, name, description }) => ({ code, name, description })),
      meta: { currentPage, perPage: limit, lastPage, total: skills.length },
    })
  }

  @ApiOperation({ summary: '转写 AI 助手语音消息' })
  @ApiBody({
    mediaType: 'multipart/form-data',
    required: true,
    schema: aiChatAudioUploadSchema,
  })
  @ApiResponse({
    status: 200,
    description: '语音转写文本',
    schema: dataEnvelope(aiChatAudioTranscriptionSchema),
  })
  @ApiResponse({ status: 422, description: '音频无效或转写失败', schema: errorResponseSchema })
  async transcribe(ctx: HttpContext) {
    const { request, response, serialize } = ctx
    const file = request.file('audio', {
      extnames: ['webm', 'ogg', 'wav', 'mp3', 'm4a', 'mp4', 'mpeg', 'mpga'],
    })
    if (!file || !file.isValid || !file.tmpPath) {
      return response.unprocessableEntity({
        message: file?.errors?.[0]?.message ?? '请上传有效音频文件。单次请求受 20 MB 请求体限制。',
      })
    }
    try {
      return serialize({
        text: await transcribeAudio(
          file.tmpPath,
          file.clientName,
          getAudioMimeType(file.clientName)
        ),
      })
    } catch (error) {
      return response.unprocessableEntity({
        message: error instanceof Error ? error.message : '语音转写失败，请稍后重试',
      })
    }
  }

  @ApiOperation({
    summary: '获取当前用户的 AI 用量',
    description: '仅返回当前登录用户本月 Pi 对话模型的 token 用量和估算消费。',
  })
  @ApiResponse({
    status: 200,
    description: '当前用户本月的 AI 用量汇总',
    schema: dataEnvelope(aiChatUsageSchema),
  })
  async usage(ctx: HttpContext) {
    const user = currentUser(ctx)
    return ctx.serialize(await getAiUsageSummary(user.id, ctx.integrationApiKey?.id))
  }
}
