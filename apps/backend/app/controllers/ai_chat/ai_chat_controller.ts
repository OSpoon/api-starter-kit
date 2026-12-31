import type { HttpContext } from '@adonisjs/core/http'
import {
  ApiBody,
  ApiOperation,
  ApiParam,
  ApiQuery,
  ApiResponse,
  ApiSecurity,
} from '@foadonis/openapi/decorators'

import { releaseAiPrivacySession } from '#ai/agent/pi/privacy_boundary'
import { resetAiConversationState } from '#ai/chat/ai_conversation_state'
import { listConversationConfirmations } from '#ai/core/ai_agent_confirmation'
import {
  claimAiAgentConversation,
  releaseAiAgentConversation,
  stopAiAgentConversation,
} from '#ai/runtime/ai_agent_run_registry'
import { conversationsFor, currentUser } from '#controllers/ai_chat/helpers'
import {
  aiChatConversationDetailSchema,
  aiChatCreatedConversationSchema,
  aiChatSchemas,
  conversationSchema,
} from '#controllers/ai_chat/schemas'
import AiChatConversation from '#models/ai_chat_conversation'
import AiChatMessage from '#models/ai_chat_message'
import { recordAuditEvent } from '#services/audit_log'
import { clampLimit } from '#support/pagination'
import {
  serializeAiChatConversation,
  serializeAiChatConversationWithMessages,
  serializeAiChatMessage,
} from '#transformers/ai_chat_transformer'
import {
  aiChatApprovalModeValidator,
  aiChatConversationRouteValidator,
  createConversationValidator,
} from '#validators/ai_chat'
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
export default class AiChatController {
  @ApiOperation({
    summary: '获取 AI 会话列表',
    description: '返回当前管理员的 AI 聊天历史会话。',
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
  @ApiResponse({
    status: 200,
    description: 'AI 会话分页列表',
    schema: paginatedDataEnvelope(conversationSchema),
  })
  async index(ctx: HttpContext) {
    const { request, serialize } = ctx
    const user = currentUser(ctx)
    const payload = await paginationSearchQueryValidator.validate(request.qs())
    const paginator = await conversationsFor(ctx, user.id)
      .orderBy('updated_at', 'desc')
      .orderBy('id', 'desc')
      .paginate(payload.page ?? 1, clampLimit(payload.limit, 20, 100))

    return serialize({
      items: paginator.all().map(serializeAiChatConversation),
      meta: paginator.getMeta(),
    })
  }

  @ApiOperation({
    summary: '创建 AI 会话',
    description: '创建一个新的纯聊天会话。',
  })
  @ApiBody({ type: () => createConversationValidator, required: true })
  @ApiResponse({
    status: 200,
    description: '已创建的 AI 会话及其消息列表',
    schema: dataEnvelope(aiChatCreatedConversationSchema),
  })
  @ApiResponse({ status: 422, description: '会话字段无效', schema: errorResponseSchema })
  async store(ctx: HttpContext) {
    const { request, serialize } = ctx
    const user = currentUser(ctx)
    const payload = await request.validateUsing(createConversationValidator)
    const conversation = await AiChatConversation.create({
      userId: user.id,
      apiKeyId: ctx.integrationApiKey?.id ?? null,
      embedSessionId: ctx.embedSessionId ?? null,
      title: payload.title ?? 'New chat',
    })

    await conversation.load('messages', (query) => query.orderBy('created_at', 'asc'))
    return serialize(serializeAiChatConversationWithMessages(conversation))
  }

  @ApiOperation({
    summary: '获取 AI 会话详情',
    description: '返回指定会话及其消息分页，消息按时间顺序排列。',
  })
  @ApiQuery({
    name: 'page',
    required: false,
    description: '消息页码，从 1 开始，第一页为最新消息',
    schema: { type: 'integer', minimum: 1 },
  })
  @ApiQuery({
    name: 'limit',
    required: false,
    description: '每页消息数，默认 50，最大 100',
    schema: { type: 'integer', minimum: 1, maximum: 100 },
  })
  @ApiResponse({
    status: 200,
    description: 'AI 会话详情、消息分页和待确认操作',
    schema: dataEnvelope(aiChatConversationDetailSchema),
  })
  async show(ctx: HttpContext) {
    const { params, request, serialize } = ctx
    const user = currentUser(ctx)
    const payload = await paginationSearchQueryValidator.validate(request.qs())
    const conversation = await conversationsFor(ctx, user.id).where('id', params.id).firstOrFail()

    const confirmations = await listConversationConfirmations(conversation.id, user.id)
    const paginator = await AiChatMessage.query()
      .select([
        'id',
        'conversationId',
        'role',
        'content',
        'imageMimeType',
        'pdfName',
        'citations',
        'runtimeDetails',
        'createdAt',
        'updatedAt',
      ])
      .where('conversation_id', conversation.id)
      .orderBy('created_at', 'desc')
      .orderBy('id', 'desc')
      .paginate(payload.page ?? 1, clampLimit(payload.limit, 50, 100))
    return serialize({
      ...serializeAiChatConversation(conversation),
      messages: paginator.all().reverse().map(serializeAiChatMessage),
      messagesMeta: paginator.getMeta(),
      confirmations,
    })
  }

  @ApiOperation({
    summary: '更新 AI 会话批准模式',
    description:
      '设置当前会话的批准模式。选择自动批准后，首次手动批准普通操作成功后，本会话自动批准普通查询、新增和编辑。删除及敏感操作仍需人工批准。运行中可撤销。',
  })
  @ApiParam({ name: 'id', description: 'AI 会话 ID', schema: { type: 'integer', minimum: 1 } })
  @ApiBody({ type: () => aiChatApprovalModeValidator, required: true })
  @ApiResponse({
    status: 200,
    description: '已更新的 AI 会话',
    schema: dataEnvelope(conversationSchema),
  })
  @ApiResponse({ status: 404, description: '会话不存在', schema: errorResponseSchema })
  @ApiResponse({
    status: 409,
    description: '会话正在运行，暂时无法开启自动批准',
    schema: errorResponseSchema,
  })
  @ApiResponse({ status: 422, description: '批准模式无效', schema: errorResponseSchema })
  async updateApprovalMode(ctx: HttpContext) {
    const { params, request, response, serialize } = ctx
    const route = await request.validateUsing(aiChatConversationRouteValidator, { data: params })
    const user = currentUser(ctx)
    const payload = await request.validateUsing(aiChatApprovalModeValidator)
    const conversation = await AiChatConversation.query()
      .where('user_id', user.id)
      .whereNull('api_key_id')
      .whereNull('embed_session_id')
      .where('id', route.id)
      .firstOrFail()
    const claimed = claimAiAgentConversation(conversation.id, user.id)
    if (!claimed && payload.approvalMode !== 'manual') {
      return response.conflict({ message: '会话正在运行，暂时无法开启自动批准' })
    }
    try {
      const previousApprovalMode = conversation.approvalMode ?? 'manual'
      const previousAutoApprovalGranted = Boolean(conversation.sessionAutoApprovalGrantedAt)
      conversation.approvalMode = payload.approvalMode
      if (payload.approvalMode === 'manual') {
        conversation.sessionAutoApprovalGrantedAt = null
      }
      const sessionAutoApprovalGranted = Boolean(conversation.sessionAutoApprovalGrantedAt)
      const changed =
        previousApprovalMode !== payload.approvalMode ||
        previousAutoApprovalGranted !== sessionAutoApprovalGranted
      if (!changed) return serialize(serializeAiChatConversation(conversation))

      // A running confirmation can grant approval after the conversation was read.
      if (payload.approvalMode === 'manual') {
        await AiChatConversation.query()
          .where('id', conversation.id)
          .where('user_id', user.id)
          .update({ approvalMode: 'manual', sessionAutoApprovalGrantedAt: null })
      } else {
        await conversation.save()
      }
      await recordAuditEvent(ctx, {
        actorUserId: user.id,
        action: 'agent.chat_approval_mode_updated',
        targetType: 'ai_chat_conversation',
        targetId: conversation.id,
        metadata: {
          previousApprovalMode,
          approvalMode: payload.approvalMode,
          sessionAutoApprovalGranted,
        },
      })
      return serialize(serializeAiChatConversation(conversation))
    } finally {
      if (claimed) releaseAiAgentConversation(conversation.id, user.id)
    }
  }

  @ApiOperation({
    summary: '删除 AI 会话',
    description: '停止当前运行，删除指定 AI 会话及其历史消息，并释放内存中的隐私映射。',
  })
  @ApiResponse({
    status: 200,
    description: '会话已删除',
    schema: dataEnvelope(aiChatSchemas.destroy),
  })
  async destroy(ctx: HttpContext) {
    const { params, serialize } = ctx
    const user = currentUser(ctx)
    const conversation = await conversationsFor(ctx, user.id).where('id', params.id).firstOrFail()

    await stopAiAgentConversation(conversation.id, user.id)
    await resetAiConversationState({ conversationId: conversation.id, userId: user.id })
    await conversation.delete()
    // Re-stop after delete to close the await window for concurrent requests.
    await stopAiAgentConversation(conversation.id, user.id)
    releaseAiPrivacySession(`ai-chat:${conversation.id}`)
    return serialize({ id: Number(params.id), deleted: true })
  }
}
