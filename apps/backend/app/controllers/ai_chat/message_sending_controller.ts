import { readFile, rm } from 'node:fs/promises'
import { basename } from 'node:path'

import type { HttpContext } from '@adonisjs/core/http'
import logger from '@adonisjs/core/services/logger'
import { ApiBody, ApiOperation, ApiResponse, ApiSecurity } from '@foadonis/openapi/decorators'

import {
  createAiChatConversationTitle,
  generateAiChatConversationTitleFromImage,
} from '#ai/chat/ai_chat_conversation_title'
import { resolveAiChatRegeneration } from '#ai/chat/ai_chat_regeneration'
import { startAiChatSseKeepalive } from '#ai/chat/ai_chat_sse_adapter'
import { resetAiConversationState } from '#ai/chat/ai_conversation_state'
import { runAiChatAssistantTurn } from '#ai/chat/turn/ai_chat_turn_service'
import { getAiRequestTimeout } from '#ai/core/ai_agent_config'
import {
  claimAiAgentConversation,
  registerAiAgentConversationAbortController,
  releaseAiAgentConversation,
} from '#ai/runtime/ai_agent_run_registry'
import { conversationsFor, currentUser } from '#controllers/ai_chat/helpers'
import {
  aiChatSendMessageMultipartSchema,
  messageSendingSchemas,
} from '#controllers/ai_chat/schemas'
import AiChatMessage from '#models/ai_chat_message'
import { checkUserMonthlyAiBudget } from '#services/ai_budget_service'
import { getAiChatImageMimeType } from '#services/ai_chat_image_service'
import { createAiChatPdfMessage } from '#services/ai_chat_pdf_service'
import { getMineruToken } from '#services/mineru_configuration_service'
import { sendAiChatMessageValidator } from '#validators/ai_chat'

import { errorResponseSchema } from '../../openapi/response_schemas.js'

@ApiSecurity('bearerAuth')
@ApiSecurity('integrationApiKey')
@ApiResponse({
  status: 401,
  description: 'Bearer Token 或 API Key 无效',
  schema: errorResponseSchema,
})
@ApiResponse({ status: 403, description: '请求凭据无权访问该资源', schema: errorResponseSchema })
export default class AiChatMessageSendingController {
  @ApiBody({
    mediaType: 'multipart/form-data',
    required: true,
    schema: aiChatSendMessageMultipartSchema,
  })
  @ApiOperation({
    summary: '发送 AI 聊天消息',
    description:
      '完整保存用户消息并调用 OpenAI 兼容接口。支持 JSON 文本请求，或包含一张 JPEG、PNG、WebP 图片，或一份经用户授权交由 MinerU 处理的 PDF 的 multipart/form-data 请求；multipart 请求体最大 20 MB。',
  })
  @ApiResponse({
    status: 200,
    description: 'SSE 流包含 Agent 准备阶段、工具状态和不含参数值的调用摘要。',
    mediaType: 'text/event-stream',
    schema: messageSendingSchemas.sendMessage,
  })
  @ApiResponse({
    status: 409,
    description: '当前会话已有 AI 请求正在运行',
    schema: errorResponseSchema,
  })
  @ApiResponse({
    status: 422,
    description: '消息、附件或 MinerU 授权校验失败',
    schema: errorResponseSchema,
  })
  @ApiResponse({
    status: 429,
    description: '本月 AI Token 或费用配额已达上限',
    schema: errorResponseSchema,
  })
  @ApiResponse({ status: 503, description: '服务端尚未配置 PDF 解析', schema: errorResponseSchema })
  async sendMessage(ctx: HttpContext) {
    const { params, request, response } = ctx
    const user = currentUser(ctx)
    const payload = await request.validateUsing(sendAiChatMessageValidator)
    const content = payload.content?.trim() ?? ''
    const conversation = await conversationsFor(ctx, user.id).where('id', params.id).firstOrFail()
    const imageFile = request.file('image', {
      extnames: ['jpg', 'jpeg', 'png', 'webp'],
    })

    if (imageFile && (!imageFile.isValid || !imageFile.tmpPath)) {
      return response.unprocessableEntity({
        message: imageFile.errors[0]?.message ?? '请上传有效图片。单次请求体最大 20 MB。',
      })
    }

    const pdfFile = request.file('pdf', { extnames: ['pdf'] })
    let pdfData: Buffer | undefined
    if (pdfFile) {
      const temporaryPdf = pdfFile.tmpPath
      try {
        if (
          imageFile ||
          payload.regenerateAssistantMessageId ||
          payload.pdfMineruConsent !== true
        ) {
          return response.unprocessableEntity({
            message: '每条消息仅支持一个附件，PDF 需要授权 MinerU 解析',
          })
        }
        if (!(await getMineruToken())) {
          return response.serviceUnavailable({ message: 'PDF 解析服务未配置' })
        }
        if (!pdfFile.isValid || !temporaryPdf) {
          return response.unprocessableEntity({ message: '请上传有效 PDF。单次请求体最大 20 MB。' })
        }
        pdfData = await readFile(temporaryPdf)
        if (pdfData.subarray(0, 5).toString('ascii') !== '%PDF-') {
          return response.unprocessableEntity({ message: 'PDF 格式无效' })
        }
      } finally {
        if (temporaryPdf) await rm(temporaryPdf, { force: true })
      }
    }

    if (!content && !imageFile && !pdfData && !payload.regenerateAssistantMessageId) {
      return response.unprocessableEntity({ message: '请输入问题或添加附件' })
    }

    if (payload.regenerateAssistantMessageId && imageFile) {
      return response.unprocessableEntity({ message: '重新生成消息不能附带新图片' })
    }

    let imageData: Buffer | undefined
    let imageMimeType: string | undefined
    if (imageFile?.tmpPath) {
      imageData = await readFile(imageFile.tmpPath)
      imageMimeType = getAiChatImageMimeType(imageData)
      if (!imageMimeType) {
        return response.unprocessableEntity({
          message: '图片格式无效，请使用 JPEG、PNG 或 WebP 图片',
        })
      }
    }

    const budget = await checkUserMonthlyAiBudget(user.id, {
      tokenLimit:
        user.monthlyAiTokenLimit !== null && user.monthlyAiTokenLimit !== undefined
          ? Number(user.monthlyAiTokenLimit)
          : null,
      costLimitUsd:
        user.monthlyAiBudgetUsd !== null && user.monthlyAiBudgetUsd !== undefined
          ? Number(user.monthlyAiBudgetUsd)
          : null,
    })
    if (!budget.allowed) {
      return response.tooManyRequests({ message: budget.reason ?? '本月 AI 配额已用尽' })
    }

    if (!claimAiAgentConversation(conversation.id, user.id)) {
      return response.conflict({ message: '当前会话已有 AI 请求正在运行，请稍后再试' })
    }
    const abortController = new AbortController()
    registerAiAgentConversationAbortController(conversation.id, user.id, abortController)

    try {
      if (payload.regenerateAssistantMessageId) {
        await conversation.load('messages', (query) => query.orderBy('created_at', 'asc'))
      }

      const regeneration = payload.regenerateAssistantMessageId
        ? resolveAiChatRegeneration(conversation.messages, payload.regenerateAssistantMessageId)
        : null

      if (payload.regenerateAssistantMessageId) {
        if (!regeneration) {
          return response.unprocessableEntity({ message: '只能重新生成当前对话的最后一条助手回复' })
        }

        await AiChatMessage.query()
          .where('id', regeneration.assistantMessage.id)
          .where('conversation_id', conversation.id)
          .delete()
        await resetAiConversationState({ conversationId: conversation.id, userId: user.id })
      }

      const userMessage =
        regeneration?.userMessage ??
        (pdfData && pdfFile
          ? await createAiChatPdfMessage(
              conversation.id,
              content,
              basename(pdfFile.clientName).slice(0, 255),
              pdfData
            )
          : await AiChatMessage.create({
              conversationId: conversation.id,
              role: 'user',
              content,
              ...(imageData && imageMimeType ? { imageData, imageMimeType } : {}),
            }))

      const messageCount = await AiChatMessage.query()
        .where('conversation_id', conversation.id)
        .count('* as total')
      const isFirstMessage =
        !payload.regenerateAssistantMessageId &&
        Number(messageCount[0]?.$extras.total ?? 0) === 1 &&
        conversation.title === 'New chat'
      const shouldGenerateImageTitle = isFirstMessage && Boolean(imageData && imageMimeType)
      if (isFirstMessage && !shouldGenerateImageTitle) {
        conversation.title = createAiChatConversationTitle(content || userMessage.pdfName || '')
        await conversation.save()
      }

      response.header('Content-Type', 'text/event-stream; charset=utf-8')
      response.header('Cache-Control', 'no-cache, no-transform')
      response.header('Connection', 'keep-alive')
      response.header('X-Accel-Buffering', 'no')
      response.writeHead(200)
      const abortOnDisconnect = () => abortController.abort()
      response.response.once('close', abortOnDisconnect)
      const requestTimeout = setTimeout(() => abortController.abort(), await getAiRequestTimeout())

      try {
        if (shouldGenerateImageTitle && imageData && imageMimeType) {
          const stopTitleKeepalive = startAiChatSseKeepalive(response)
          try {
            conversation.title =
              (await generateAiChatConversationTitleFromImage({
                content,
                imageData,
                imageMimeType,
                userId: user.id,
                conversationId: conversation.id,
                pageTitle: payload.contextTitle,
                signal: abortController.signal,
              })) || createAiChatConversationTitle(content || payload.contextTitle || '图片提问')
          } catch (error) {
            logger.warn(
              { err: error, conversationId: conversation.id },
              'AI chat image title generation failed'
            )
            conversation.title = createAiChatConversationTitle(
              content || payload.contextTitle || '图片提问'
            )
          } finally {
            stopTitleKeepalive()
          }
          await conversation.save()
        }

        await runAiChatAssistantTurn({
          conversation,
          userId: user.id,
          userMessage,
          regeneration,
          context:
            payload.context ??
            (payload.contextRoute && payload.contextTitle
              ? { route: payload.contextRoute, title: payload.contextTitle }
              : undefined),
          timeZone: payload.timeZone,
          signal: abortController.signal,
          response,
          ctx,
        })
      } finally {
        clearTimeout(requestTimeout)
        response.response.off('close', abortOnDisconnect)
        response.response.end()
      }
    } finally {
      releaseAiAgentConversation(conversation.id, user.id)
    }
  }
}
