import { readFile } from 'node:fs/promises'

import type { HttpContext } from '@adonisjs/core/http'
import { ApiBody, ApiOperation, ApiResponse, ApiSecurity } from '@foadonis/openapi/decorators'

import {
  llmConfigurationResponseSchema,
  llmConfigurationsSchemas,
  updateTtsConfigurationRequestSchema,
} from '#controllers/llm_configurations/schemas'
import { getAudioMimeType } from '#services/ai_speech_service'
import { recordAuditEvent } from '#services/audit_log'
import {
  getLlmConfiguration,
  getTtsReferenceAudio,
  serializeLlmConfigurationWithStatus,
  updateLlmConfiguration,
  updateTtsConfiguration,
} from '#services/llm_configuration_service'
import { testLlmConnections } from '#services/llm_connection_test_service'
import {
  testLlmConnectionValidator,
  updateLlmConfigurationValidator,
  updateTtsConfigurationValidator,
} from '#validators/llm_configuration'

import { dataEnvelope, errorResponseSchema } from '../../openapi/response_schemas.js'

const unauthorizedResponses = [
  { status: 401, description: '未认证', schema: errorResponseSchema },
  { status: 403, description: '无权访问或修改 LLM 配置', schema: errorResponseSchema },
] as const

@ApiSecurity('bearerAuth')
export default class LlmConfigurationsController {
  @ApiOperation({ summary: '获取 OpenAI 对话模型及其他 AI 服务配置' })
  @ApiResponse({
    status: 200,
    description: '聊天模型固定使用 OpenAI Chat Completions；密钥仅返回配置状态。',
    schema: llmConfigurationResponseSchema,
  })
  @ApiResponse(unauthorizedResponses[0])
  @ApiResponse(unauthorizedResponses[1])
  async show({ serialize }: HttpContext) {
    return serialize(await serializeLlmConfigurationWithStatus(await getLlmConfiguration()))
  }

  @ApiOperation({ summary: '试听已保存的 TTS 参考音频' })
  @ApiResponse({
    status: 200,
    description: '已保存的参考音频；响应类型根据上传格式返回。',
    mediaType: 'audio/*',
    schema: { type: 'string', format: 'binary' },
  })
  @ApiResponse({ status: 404, description: '尚未保存参考音频', schema: errorResponseSchema })
  @ApiResponse(unauthorizedResponses[0])
  @ApiResponse(unauthorizedResponses[1])
  async ttsReferenceAudio({ response }: HttpContext) {
    const reference = await getTtsReferenceAudio()
    if (!reference) return response.notFound({ message: '尚未保存 TTS 参考音频。' })
    response.header('Cache-Control', 'private, no-store')
    return response.type(getAudioMimeType(`reference.${reference.extension}`)).send(reference.audio)
  }

  @ApiOperation({
    summary: '更新指定 AI 模型配置',
    description: '根据 service 更新对应模型。修改服务地址时未提供新密钥将清除旧密钥。',
  })
  @ApiBody({ type: () => updateLlmConfigurationValidator, required: true })
  @ApiResponse({
    status: 200,
    description: '已更新的 LLM 配置；密钥仅返回配置状态。',
    schema: llmConfigurationResponseSchema,
  })
  @ApiResponse({ status: 422, description: 'LLM 配置字段无效', schema: errorResponseSchema })
  @ApiResponse(unauthorizedResponses[0])
  @ApiResponse(unauthorizedResponses[1])
  async update(ctx: HttpContext) {
    const { auth, request, serialize } = ctx
    const payload = await request.validateUsing(updateLlmConfigurationValidator)
    if (
      payload.service !== 'chat' &&
      payload.service !== 'asr' &&
      payload.service !== 'embedding' &&
      payload.service !== 'lightweight' &&
      payload.service !== 'rerank' &&
      payload.service !== 'quota'
    ) {
      return ctx.response.unprocessableEntity({ message: '不支持的模型服务类型。' })
    }
    const config = await updateLlmConfiguration(payload)
    await recordAuditEvent(ctx, {
      actorUserId: auth.getUserOrFail().id,
      action: 'llm_config.updated',
      targetType: 'llm_configuration',
      targetId: 1,
      metadata: {
        service: payload.service,
        ...(payload.service === 'chat'
          ? {
              chatModel: config.chatModel,
              chatContextWindow: Number(config.chatContextWindow),
              chatMaxTokens: Number(config.chatMaxTokens),
              chatReasoningLevel: config.chatReasoningLevel,
            }
          : payload.service === 'asr'
            ? { asrModel: config.asrModel }
            : payload.service === 'lightweight'
              ? {
                  lightweightModel: config.lightweightModel,
                  lightweightBaseUrl: config.lightweightBaseUrl,
                }
              : payload.service === 'rerank'
                ? {
                    rerankModel: config.rerankModel,
                    rerankBaseUrl: config.rerankBaseUrl,
                  }
                : payload.service === 'quota'
                  ? {
                      monthlyUserTokenLimit:
                        config.monthlyUserTokenLimit !== null &&
                        config.monthlyUserTokenLimit !== undefined
                          ? Number(config.monthlyUserTokenLimit)
                          : null,
                      monthlyUserBudgetUsd:
                        config.monthlyUserBudgetUsd !== null &&
                        config.monthlyUserBudgetUsd !== undefined
                          ? Number(config.monthlyUserBudgetUsd)
                          : null,
                    }
                  : {
                      embeddingModel: config.embeddingModel,
                      embeddingDimensions: Number(config.embeddingDimensions || 1024),
                    }),
      },
    })
    return serialize(await serializeLlmConfigurationWithStatus(config))
  }

  @ApiOperation({
    summary: '更新 TTS 音色和服务配置',
    description:
      '默认不发送音色参数。填写 ttsVoice 指定音色，或开启 ttsCloning 使用克隆音色，二者互斥。首次上传或替换音频必须带逐字稿。切换模式保留加密参考音频。修改服务地址时未提供新密钥将清除旧密钥。',
  })
  @ApiBody({
    mediaType: 'multipart/form-data',
    required: true,
    schema: updateTtsConfigurationRequestSchema,
  })
  @ApiResponse({
    status: 200,
    description: '已更新的 TTS 配置；密钥和音频仅返回配置状态。',
    schema: llmConfigurationResponseSchema,
  })
  @ApiResponse({ status: 422, description: 'TTS 配置或参考音频无效', schema: errorResponseSchema })
  @ApiResponse(unauthorizedResponses[0])
  @ApiResponse(unauthorizedResponses[1])
  async updateTts(ctx: HttpContext) {
    const { auth, request, response, serialize } = ctx
    const payload = await request.validateUsing(updateTtsConfigurationValidator)
    const existing = await getLlmConfiguration()
    const hasReference = Boolean(payload.referenceAudio || payload.referenceText?.trim())
    const cloning = payload.ttsCloning ?? hasReference
    if (!cloning && hasReference)
      return response.unprocessableEntity({ message: '关闭声音克隆时不能提交参考音频或逐字稿。' })
    if (payload.ttsVoice && cloning) {
      return response.unprocessableEntity({ message: '预设音色不能同时提交参考音频或逐字稿。' })
    }
    if (payload.referenceAudio && !payload.referenceText?.trim()) {
      return response.unprocessableEntity({ message: '上传新参考音频时必须填写对应的准确逐字稿。' })
    }
    if (cloning && !payload.referenceAudio && !existing.ttsReferenceAudioExtension) {
      return response.unprocessableEntity({ message: '请上传用于克隆音色的参考音频。' })
    }
    if (cloning && !payload.referenceText?.trim() && !existing.ttsReferenceText) {
      return response.unprocessableEntity({ message: '请填写参考音频中逐字一致的语音内容。' })
    }
    if (payload.referenceAudio && !payload.referenceAudio.tmpPath) {
      return response.unprocessableEntity({ message: '无法读取上传的参考音频。' })
    }
    const referenceAudioExtension = payload.referenceAudio?.clientName
      .toLowerCase()
      .split('.')
      .at(-1)
    if (
      payload.referenceAudio &&
      !['wav', 'mp3', 'm4a', 'ogg', 'flac'].includes(referenceAudioExtension ?? '')
    ) {
      return response.unprocessableEntity({ message: '参考音频格式无效。' })
    }

    const config = await updateTtsConfiguration({
      apiKey: payload.ttsApiKey,
      baseUrl: payload.ttsBaseUrl,
      model: payload.ttsModel,
      cloning,
      voice: payload.ttsVoice,
      referenceAudio: payload.referenceAudio
        ? {
            data: await readFile(payload.referenceAudio.tmpPath!),
            extension: referenceAudioExtension!,
          }
        : undefined,
      referenceText: payload.referenceText,
    })
    await recordAuditEvent(ctx, {
      actorUserId: auth.getUserOrFail().id,
      action: 'llm_config.tts_updated',
      targetType: 'llm_configuration',
      targetId: 1,
      metadata: { ttsModel: config.ttsModel, cloning },
    })
    return serialize(await serializeLlmConfigurationWithStatus(config))
  }

  @ApiOperation({
    summary: '测试指定 LLM 连接',
    description: '省略 service 时测试所有已配置模型。',
  })
  @ApiBody({ type: () => testLlmConnectionValidator, required: true })
  @ApiResponse({
    status: 200,
    description: '连接检测结果',
    schema: dataEnvelope(llmConfigurationsSchemas.test),
  })
  @ApiResponse({ status: 422, description: '测试服务名称无效', schema: errorResponseSchema })
  async test(ctx: HttpContext) {
    const { service } = await ctx.request.validateUsing(testLlmConnectionValidator)
    return { data: await testLlmConnections(service) }
  }
}
