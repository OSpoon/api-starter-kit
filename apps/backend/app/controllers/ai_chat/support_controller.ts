import { Bouncer } from '@adonisjs/bouncer'
import type { HttpContext } from '@adonisjs/core/http'
import { getAiChatSpeechText } from '@api-starter-kit/ai-chat-contract/speech-text'
import {
  ApiBody,
  ApiOperation,
  ApiQuery,
  ApiResponse,
  ApiSecurity,
} from '@foadonis/openapi/decorators'

import { access } from '#abilities/main'
import { conversationsFor, currentUser } from '#controllers/ai_chat/helpers'
import {
  aiChatAudioTranscriptionSchema,
  aiChatAudioUploadSchema,
  aiChatSpeechRequestSchema,
  aiChatUsageSchema,
  supportSchemas,
} from '#controllers/ai_chat/schemas'
import AiChatMessage from '#models/ai_chat_message'
import AiWorkflow from '#models/ai_workflow'
import { listEnabledAiAgentSkills } from '#services/ai_agent_skill_service'
import {
  AiSpeechConfigurationError,
  getAudioMimeType,
  synthesizeAiChatSpeech,
  transcribeAudio,
} from '#services/ai_speech_service'
import { getAiUsageSummary } from '#services/ai_usage_service'
import { clampLimit, paginateItems } from '#support/pagination'
import { aiChatSpeechValidator, transcriptionValidator } from '#validators/ai_chat_speech'
import { paginationSearchQueryValidator } from '#validators/pagination'

import {
  dataEnvelope,
  errorResponseSchema,
  paginatedDataEnvelope,
} from '../../openapi/response_schemas.js'

function disconnectSignal(ctx: HttpContext) {
  const controller = new AbortController()
  ctx.response.response.once('close', () => controller.abort())
  if (ctx.response.response.destroyed) controller.abort()
  return controller.signal
}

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
    const user = ctx.auth?.user ?? null
    let workflowEntries: Array<{ code: string; name: string; description: string }> = []
    if (user) {
      const bouncer = new Bouncer(() => user, { access })
      if (await bouncer.allows('access', 'ai-workflows:run')) {
        const workflows = await AiWorkflow.query()
          .where('status', 'enabled')
          .whereNull('deleted_at')
          .orderBy('updated_at', 'desc')
          .limit(50)
        workflowEntries = workflows.map((wf) => ({
          code: wf.code,
          name: `[流程] ${wf.name}`,
          description: wf.description ?? '可视化编排工作流',
        }))
      }
    }
    const merged = [...enabledSkills, ...workflowEntries]
    const skills = merged.filter(
      (skill) =>
        !search ||
        skill.code.toLowerCase().includes(search) ||
        skill.name.toLowerCase().includes(search)
    )
    const limit = clampLimit(pagination.limit, 20, 100)
    const { items, meta } = paginateItems(skills, pagination.page ?? 1, limit)

    return serialize({
      items: items.map(({ code, name, description }) => ({ code, name, description })),
      meta,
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
  @ApiResponse({ status: 422, description: '音频无效', schema: errorResponseSchema })
  @ApiResponse({ status: 429, description: '请求过于频繁', schema: errorResponseSchema })
  @ApiResponse({ status: 502, description: '转写服务失败', schema: errorResponseSchema })
  @ApiResponse({ status: 503, description: '转写服务未配置', schema: errorResponseSchema })
  async transcribe(ctx: HttpContext) {
    const { request, response, serialize } = ctx
    const { audio } = await request.validateUsing(transcriptionValidator)
    if (!audio.tmpPath) return response.unprocessableEntity({ message: '请上传有效音频文件。' })
    try {
      const text = await transcribeAudio(
        audio.tmpPath,
        audio.clientName,
        getAudioMimeType(audio.clientName),
        disconnectSignal(ctx)
      )
      return serialize({ text })
    } catch (error) {
      if (error instanceof AiSpeechConfigurationError)
        return response.serviceUnavailable({ message: '语音转写服务尚未配置。' })
      return response.badGateway({ message: '语音转写失败，请稍后重试。' })
    }
  }

  @ApiOperation({
    summary: '为 AI 助手回复生成语音',
    description:
      '仅朗读当前身份及会话范围内的助手回复，提取纯文本后限 1–4096 字符。返回不超过 20 MiB 的 MP3，不缓存。',
  })
  @ApiBody({ required: true, schema: aiChatSpeechRequestSchema })
  @ApiResponse({
    status: 200,
    description: 'MP3 语音内容',
    mediaType: 'audio/mpeg',
    schema: { type: 'string', format: 'binary' },
  })
  @ApiResponse({ status: 404, description: '未找到可朗读的助手消息', schema: errorResponseSchema })
  @ApiResponse({ status: 422, description: '文本无效', schema: errorResponseSchema })
  @ApiResponse({ status: 429, description: '语音生成请求过于频繁', schema: errorResponseSchema })
  @ApiResponse({ status: 502, description: 'TTS 服务生成失败', schema: errorResponseSchema })
  @ApiResponse({ status: 503, description: 'TTS 服务未配置', schema: errorResponseSchema })
  async speech(ctx: HttpContext) {
    const { request, response } = ctx
    const { messageId } = await request.validateUsing(aiChatSpeechValidator)
    const signal = disconnectSignal(ctx)
    const message = await AiChatMessage.query()
      .select('content')
      .where('id', messageId)
      .where('role', 'assistant')
      .whereIn('conversation_id', conversationsFor(ctx, currentUser(ctx).id).select('id'))
      .first()
    if (!message) return response.notFound({ message: '未找到可朗读的助手消息。' })
    const text = await getAiChatSpeechText(message.content)
    if (!text || text.length > 4096)
      return response.unprocessableEntity({ message: '可朗读文本须为 1 至 4096 个字符。' })
    try {
      const audio = await synthesizeAiChatSpeech(text, signal)
      response.header('Cache-Control', 'no-store')
      return response.type('audio/mpeg').send(audio)
    } catch (error) {
      if (error instanceof AiSpeechConfigurationError) {
        return response.serviceUnavailable({ message: '语音服务尚未配置，请联系管理员。' })
      }
      return response.badGateway({ message: '语音生成失败，请稍后重试。' })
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
