import type { HttpContext } from '@adonisjs/core/http'
import {
  ApiBody,
  ApiOperation,
  ApiParam,
  ApiResponse,
  ApiSecurity,
} from '@foadonis/openapi/decorators'

import {
  getAiAgentRun,
  resolveAiAgentExtensionUiRequest,
  stopAiAgentConversation,
} from '#ai/runtime/ai_agent_run_registry'
import { conversationsFor, currentUser } from '#controllers/ai_chat/helpers'
import {
  aiChatExtensionUiResponseSchema,
  aiChatQueuedMessageSchema,
  messagesSchemas,
} from '#controllers/ai_chat/schemas'
import AiChatMessage from '#models/ai_chat_message'
import { serializeAiChatMessage } from '#transformers/ai_chat_transformer'
import {
  aiChatConversationRouteValidator,
  aiChatExtensionUiRouteValidator,
  aiChatMessageImageRouteValidator,
  queueAiChatMessageValidator,
  respondAiChatExtensionUiValidator,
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
export default class AiChatMessagesController {
  @ApiOperation({
    summary: '停止 AI 会话运行',
    description: '中止当前会话的 AI 生成，并等待运行结束后返回。',
  })
  @ApiParam({ name: 'id', description: 'AI 会话 ID', schema: { type: 'integer', minimum: 1 } })
  @ApiResponse({
    status: 200,
    description: '停止请求已处理；stopped 表示调用时会话有运行中的请求',
    schema: dataEnvelope(messagesSchemas.stopMessage),
  })
  @ApiResponse({ status: 404, description: '会话不存在', schema: errorResponseSchema })
  async stopMessage(ctx: HttpContext) {
    const { params, request, serialize } = ctx
    const route = await request.validateUsing(aiChatConversationRouteValidator, { data: params })
    const user = currentUser(ctx)
    const conversation = await conversationsFor(ctx, user.id).where('id', route.id).firstOrFail()
    const stopped = await stopAiAgentConversation(conversation.id, user.id)
    return serialize({ stopped })
  }

  @ApiOperation({ summary: '获取 AI 聊天图片附件' })
  @ApiResponse({
    status: 200,
    description: '图片二进制数据',
    mediaType: 'image/*',
    schema: messagesSchemas.showMessageImage,
  })
  @ApiResponse({
    status: 404,
    description: '图片不存在或不属于当前会话',
    schema: errorResponseSchema,
  })
  async showMessageImage(ctx: HttpContext) {
    const { params, request, response } = ctx
    const user = currentUser(ctx)
    const route = await request.validateUsing(aiChatMessageImageRouteValidator, { data: params })
    const conversation = await conversationsFor(ctx, user.id).where('id', route.id).firstOrFail()
    const message = await AiChatMessage.query()
      .where('conversation_id', conversation.id)
      .where('id', route.messageId)
      .firstOrFail()

    if (!message.imageData || !message.imageMimeType) {
      return response.notFound()
    }

    response.header('Content-Type', message.imageMimeType)
    response.header('Content-Disposition', 'inline')
    response.header('X-Content-Type-Options', 'nosniff')
    response.header('Cache-Control', 'private, no-store')
    return response.send(message.imageData)
  }

  @ApiOperation({
    summary: '向运行中的 AI Agent 注入指令',
    description: '使用 Pi 原生 steer 队列，将人工指令注入当前运行。',
  })
  @ApiBody({ type: () => queueAiChatMessageValidator, required: true })
  @ApiResponse({
    status: 200,
    description: 'Agent 已接受排队指令',
    schema: dataEnvelope(aiChatQueuedMessageSchema),
  })
  @ApiResponse({
    status: 409,
    description: '当前会话没有可接收指令的运行',
    schema: errorResponseSchema,
  })
  async steer(ctx: HttpContext) {
    return this.queueAgentMessage(ctx, 'steer')
  }

  @ApiOperation({
    summary: '向 AI Agent 排队后续指令',
    description: '使用 Pi 原生 follow-up 队列，在当前运行结束后处理人工指令。',
  })
  @ApiBody({ type: () => queueAiChatMessageValidator, required: true })
  @ApiResponse({
    status: 200,
    description: 'Agent 已接受排队指令',
    schema: dataEnvelope(aiChatQueuedMessageSchema),
  })
  @ApiResponse({
    status: 409,
    description: '当前会话没有可接收指令的运行',
    schema: errorResponseSchema,
  })
  async followUp(ctx: HttpContext) {
    return this.queueAgentMessage(ctx, 'followUp')
  }

  @ApiOperation({
    summary: '响应 Pi 扩展交互弹窗请求',
    description: '将用户在 select / confirm / input 弹窗中的结果回传给当前运行中的 Pi 扩展。',
  })
  @ApiParam({ name: 'id', schema: { type: 'integer', minimum: 1 }, required: true })
  @ApiParam({ name: 'requestId', schema: { type: 'string', format: 'uuid' }, required: true })
  @ApiBody({ type: () => respondAiChatExtensionUiValidator, required: true })
  @ApiResponse({
    status: 200,
    description: '已回传用户选择或输入',
    schema: dataEnvelope(aiChatExtensionUiResponseSchema),
  })
  @ApiResponse({
    status: 409,
    description: '对应的扩展交互请求已过期、已取消或不存在',
    schema: errorResponseSchema,
  })
  async respondExtensionUi(ctx: HttpContext) {
    const { params, request, response, serialize } = ctx
    const user = currentUser(ctx)
    const routeParams = await aiChatExtensionUiRouteValidator.validate(params)
    const payload = await request.validateUsing(respondAiChatExtensionUiValidator)
    const conversation = await conversationsFor(ctx, user.id)
      .where('id', Number(routeParams.id))
      .firstOrFail()

    const resolved = resolveAiAgentExtensionUiRequest(
      conversation.id,
      user.id,
      routeParams.requestId,
      payload.value === null ? undefined : payload.value
    )
    if (!resolved) {
      return response.conflict({ message: '扩展交互请求不存在或已失效' })
    }
    return serialize({ resolved: true, requestId: routeParams.requestId })
  }

  private async queueAgentMessage(ctx: HttpContext, mode: 'steer' | 'followUp') {
    const { params, request, response, serialize } = ctx
    const user = currentUser(ctx)
    const payload = await request.validateUsing(queueAiChatMessageValidator)
    const conversation = await conversationsFor(ctx, user.id).where('id', params.id).firstOrFail()

    const run = getAiAgentRun(conversation.id, user.id)
    if (!run) {
      return response.conflict({ message: '当前会话没有正在运行的 AI Agent' })
    }

    const userMessage = await AiChatMessage.create({
      conversationId: conversation.id,
      role: 'user',
      content: payload.content,
    })
    run.control[mode](payload.content)
    return serialize({
      queued: true,
      mode,
      agentRunId: run.agentRunId,
      message: serializeAiChatMessage(userMessage),
    })
  }
}
