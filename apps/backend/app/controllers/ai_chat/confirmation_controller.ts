import type { HttpContext } from '@adonisjs/core/http'
import logger from '@adonisjs/core/services/logger'
import { ApiBody, ApiOperation, ApiResponse, ApiSecurity } from '@foadonis/openapi/decorators'

import { startAiChatSseKeepalive, writeAiChatSse } from '#ai/chat/ai_chat_sse_adapter'
import {
  cancelAiChatConfirmationAndUpdateMessage,
  executeAiChatConfirmationAndCreateMessage,
} from '#ai/chat/confirmation/ai_chat_confirmation_service'
import { AiAgentConfirmationError } from '#ai/core/ai_agent_confirmation'
import {
  claimAiAgentConversation,
  registerAiAgentConversationAbortController,
  releaseAiAgentConversation,
} from '#ai/runtime/ai_agent_run_registry'
import { conversationsFor, currentUser } from '#controllers/ai_chat/helpers'
import { confirmationSchema, confirmationSchemas } from '#controllers/ai_chat/schemas'
import {
  serializeAiChatConversation,
  serializeAiChatMessage,
} from '#transformers/ai_chat_transformer'
import {
  aiChatConfirmationRequestValidator,
  aiChatConfirmationRouteValidator,
  aiChatRuntimeContextValidator,
} from '#validators/ai_chat'

import { dataEnvelope, errorResponseSchema } from '../../openapi/response_schemas.js'

@ApiSecurity('bearerAuth')
@ApiSecurity('integrationApiKey')
@ApiResponse({
  status: 401,
  description: 'Bearer Token 或 API Key 无效',
  schema: errorResponseSchema,
})
@ApiResponse({ status: 403, description: '请求凭据无权访问该资源', schema: errorResponseSchema })
export default class AiChatConfirmationController {
  @ApiOperation({
    summary: '确认 AI 代理受控操作',
    description:
      '执行当前用户在 AI 对话中创建且尚未过期的受控操作确认。会话自动批准仅在首次手动确认后生效。',
  })
  @ApiBody({ type: () => aiChatConfirmationRequestValidator, required: false })
  @ApiResponse({
    status: 200,
    description: '已执行受控操作并返回操作状态及助手消息',
    schema: dataEnvelope(confirmationSchemas.confirmAiAgentAction),
  })
  @ApiResponse({ status: 403, description: '当前用户无权执行该操作', schema: errorResponseSchema })
  @ApiResponse({ status: 404, description: '待确认操作不存在', schema: errorResponseSchema })
  @ApiResponse({
    status: 409,
    description: '会话已有运行或操作状态已改变',
    schema: errorResponseSchema,
  })
  @ApiResponse({ status: 422, description: '待确认操作无效', schema: errorResponseSchema })
  async confirmAiAgentAction(ctx: HttpContext) {
    const { params, request, response, serialize } = ctx
    const runtimeContext = await request.validateUsing(aiChatConfirmationRequestValidator)
    const user = currentUser(ctx)
    const conversation = await conversationsFor(ctx, user.id).where('id', params.id).firstOrFail()
    if (!claimAiAgentConversation(conversation.id, user.id)) {
      return response.conflict({ message: '当前会话已有 AI 请求正在运行，请稍后再试' })
    }
    const abortController = new AbortController()
    registerAiAgentConversationAbortController(conversation.id, user.id, abortController)

    try {
      const { confirmation, message, isToolAction } =
        await executeAiChatConfirmationAndCreateMessage({
          ctx,
          conversation,
          confirmationId: Number(params.confirmationId),
          userId: user.id,
          autoApprove: runtimeContext.autoApprove,
          timeZone: runtimeContext.timeZone,
          signal: abortController.signal,
        })
      const confirmationSummary = { ...confirmation }
      if (isToolAction) delete confirmationSummary.result
      return serialize({
        ...confirmationSummary,
        message: serializeAiChatMessage(message),
      })
    } catch (error) {
      if (error instanceof AiAgentConfirmationError) {
        if (error.status === 404) {
          return response.notFound({ message: error.message })
        }
        if (error.status === 409) {
          return response.conflict({ message: error.message })
        }
        if (error.status === 403) {
          return response.forbidden({ message: error.message })
        }
        return response.unprocessableEntity({ message: error.message })
      }
      throw error
    } finally {
      releaseAiAgentConversation(conversation.id, user.id)
    }
  }

  @ApiOperation({
    summary: '取消 AI 代理受控操作',
    description: '取消当前用户在 AI 对话中创建且尚未执行的受控操作。',
  })
  @ApiBody({ type: () => aiChatRuntimeContextValidator, required: false })
  @ApiResponse({
    status: 200,
    description: '受控操作已取消',
    schema: dataEnvelope(confirmationSchema),
  })
  @ApiResponse({ status: 403, description: '当前用户无权取消该操作', schema: errorResponseSchema })
  @ApiResponse({ status: 404, description: '待确认操作不存在', schema: errorResponseSchema })
  @ApiResponse({
    status: 409,
    description: '会话已有运行或操作状态已改变',
    schema: errorResponseSchema,
  })
  @ApiResponse({ status: 422, description: '待确认操作无效', schema: errorResponseSchema })
  async cancelAiAgentAction(ctx: HttpContext) {
    return this.handleAiAgentActionCancellation(ctx)
  }

  @ApiOperation({
    summary: '流式取消 AI 代理受控操作',
    description: '取消当前用户创建且尚未执行的受控操作，并通过 SSE 返回助手结果。',
  })
  @ApiBody({ type: () => aiChatRuntimeContextValidator, required: false })
  @ApiResponse({
    status: 200,
    description: 'SSE 流返回取消状态和助手回复',
    mediaType: 'text/event-stream',
    schema: confirmationSchemas.cancelAiAgentActionStream,
  })
  async cancelAiAgentActionStream(ctx: HttpContext) {
    return this.handleAiAgentActionCancellation(ctx, true)
  }

  private async handleAiAgentActionCancellation(ctx: HttpContext, streaming = false) {
    const { params, request, response, serialize } = ctx
    const route = await request.validateUsing(aiChatConfirmationRouteValidator, { data: params })
    const runtimeContext = await request.validateUsing(aiChatRuntimeContextValidator)
    const user = currentUser(ctx)
    const conversation = await conversationsFor(ctx, user.id).where('id', route.id).firstOrFail()
    if (!claimAiAgentConversation(conversation.id, user.id)) {
      return response.conflict({ message: '当前会话已有 AI 请求正在运行，请稍后再试' })
    }

    let stopKeepalive: (() => void) | undefined
    if (streaming) {
      response.header('Content-Type', 'text/event-stream; charset=utf-8')
      response.header('Cache-Control', 'no-cache, no-transform')
      response.header('Connection', 'keep-alive')
      response.header('X-Accel-Buffering', 'no')
      response.writeHead(200)
      stopKeepalive = startAiChatSseKeepalive(response)
    }

    try {
      const result = await cancelAiChatConfirmationAndUpdateMessage({
        ctx,
        conversation,
        confirmationId: Number(route.confirmationId),
        userId: user.id,
        timeZone: runtimeContext.timeZone,
        source: 'api',
        response: streaming ? response : undefined,
      })
      if (!streaming) return serialize(result.confirmation)
      if (!result.message) {
        writeAiChatSse(response, 'error', { message: '找不到对应的助手消息' })
        return
      }
      if (result.summaryStreamed) return
      if (result.replyDelta) writeAiChatSse(response, 'delta', { content: result.replyDelta })
      writeAiChatSse(response, 'done', {
        conversation: serializeAiChatConversation(conversation),
        message: serializeAiChatMessage(result.message),
        confirmations: result.pendingConfirmations,
      })
    } catch (error) {
      if (streaming) {
        const message =
          error instanceof AiAgentConfirmationError ? error.message : '取消操作未完成，请稍后重试。'
        if (!(error instanceof AiAgentConfirmationError)) {
          logger.error(
            { err: error, confirmationId: route.confirmationId, conversationId: conversation.id },
            'AI confirmation cancellation stream failed'
          )
        }
        writeAiChatSse(response, 'error', { message })
        return
      }
      if (error instanceof AiAgentConfirmationError) {
        if (error.status === 404) return response.notFound({ message: error.message })
        if (error.status === 409) return response.conflict({ message: error.message })
        if (error.status === 403) return response.forbidden({ message: error.message })
        return response.unprocessableEntity({ message: error.message })
      }
      throw error
    } finally {
      stopKeepalive?.()
      if (streaming && !response.response.writableEnded) response.response.end()
      releaseAiAgentConversation(conversation.id, user.id)
    }
  }

  @ApiOperation({
    summary: '流式确认 AI 代理受控操作',
    description: '执行当前用户创建且尚未过期的受控操作。会话自动批准仅在首次手动确认后生效。',
  })
  @ApiBody({ type: () => aiChatConfirmationRequestValidator, required: false })
  @ApiResponse({
    status: 200,
    description: 'SSE 流返回助手文本、工具执行状态和安全摘要。',
    mediaType: 'text/event-stream',
    schema: confirmationSchemas.confirmAiAgentActionStream,
  })
  async confirmAiAgentActionStream(ctx: HttpContext) {
    const { params, request, response } = ctx
    const runtimeContext = await request.validateUsing(aiChatConfirmationRequestValidator)
    const user = currentUser(ctx)
    const conversation = await conversationsFor(ctx, user.id).where('id', params.id).firstOrFail()
    if (!claimAiAgentConversation(conversation.id, user.id)) {
      return response.conflict({ message: '当前会话已有 AI 请求正在运行，请稍后再试' })
    }

    response.header('Content-Type', 'text/event-stream; charset=utf-8')
    response.header('Cache-Control', 'no-cache, no-transform')
    response.header('Connection', 'keep-alive')
    response.header('X-Accel-Buffering', 'no')
    response.writeHead(200)
    const abortController = new AbortController()
    registerAiAgentConversationAbortController(conversation.id, user.id, abortController)
    const abortOnDisconnect = () => abortController.abort()
    response.response.once('close', abortOnDisconnect)
    const stopKeepalive = startAiChatSseKeepalive(response)
    try {
      await executeAiChatConfirmationAndCreateMessage({
        ctx,
        conversation,
        confirmationId: Number(params.confirmationId),
        userId: user.id,
        autoApprove: runtimeContext.autoApprove,
        timeZone: runtimeContext.timeZone,
        signal: abortController.signal,
        response,
      })
    } catch (error) {
      const message =
        error instanceof AiAgentConfirmationError ? error.message : '确认操作未完成，请稍后重试。'
      if (!(error instanceof AiAgentConfirmationError)) {
        logger.error(
          { err: error, conversationId: conversation.id, confirmationId: params.confirmationId },
          'AI confirmation stream failed'
        )
      }
      writeAiChatSse(response, 'error', { message })
    } finally {
      stopKeepalive()
      response.response.off('close', abortOnDisconnect)
      if (!response.response.writableEnded) response.response.end()
      releaseAiAgentConversation(conversation.id, user.id)
    }
  }
}
