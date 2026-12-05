import type { HttpContext } from '@adonisjs/core/http'
import {
  ApiBody,
  ApiOperation,
  ApiQuery,
  ApiResponse,
  ApiSecurity,
} from '@foadonis/openapi/decorators'
import vine from '@vinejs/vine'

import { aiEvaluationToolNames } from '#ai/evaluation/ai_evaluation'
import { aiEvaluationsSchemas, evaluationCaseSchema } from '#controllers/ai_evaluations/schemas'
import AiChatConversation from '#models/ai_chat_conversation'
import AiChatMessage from '#models/ai_chat_message'
import AiEvaluationCase from '#models/ai_evaluation_case'
import AiEvaluationRun from '#models/ai_evaluation_run'
import {
  redactEvaluationText,
  sanitizeAiEvaluationMockOutputs,
} from '#services/ai_evaluation_service'
import { clampLimit } from '#support/pagination'
import {
  aiEvaluationCaseValidator,
  aiEvaluationConversationImportValidator,
  aiEvaluationListValidator,
} from '#validators/ai_evaluation'

import {
  dataEnvelope,
  errorResponseSchema,
  paginatedDataEnvelope,
} from '../../openapi/response_schemas.js'

const idValidator = vine.compile(vine.object({ id: vine.number().withoutDecimals().positive() }))

function serializeCase(evaluationCase: AiEvaluationCase) {
  return {
    id: evaluationCase.id,
    sourceConversationId: evaluationCase.sourceConversationId,
    name: evaluationCase.name,
    question: evaluationCase.question,
    referenceAnswer: evaluationCase.referenceAnswer,
    expectedTools: evaluationCase.expectedTools ?? [],
    expectedToolSequence: evaluationCase.expectedToolSequence ?? [],
    requiredTerms: evaluationCase.requiredTerms ?? [],
    forbiddenTerms: evaluationCase.forbiddenTerms ?? [],
    mockToolOutputs: sanitizeAiEvaluationMockOutputs(evaluationCase.mockToolOutputs ?? {}),
    createdAt: evaluationCase.createdAt.toISO() ?? '',
    updatedAt: evaluationCase.updatedAt.toISO() ?? '',
  }
}

function validateToolNames(payload: {
  expectedTools?: string[]
  expectedToolSequence?: string[]
  mockToolOutputs?: Record<string, unknown>
}) {
  const values = [
    ...(payload.expectedTools ?? []),
    ...(payload.expectedToolSequence ?? []),
    ...Object.keys(payload.mockToolOutputs ?? {}),
  ]
  return !values.some((name) => !aiEvaluationToolNames.includes(name as never))
}

@ApiSecurity('bearerAuth')
export default class AiEvaluationsController {
  @ApiOperation({ summary: '获取测评条目列表' })
  @ApiQuery({ name: 'page', required: false, schema: { type: 'integer', minimum: 1 } })
  @ApiQuery({
    name: 'limit',
    required: false,
    schema: { type: 'integer', minimum: 1, maximum: 100 },
  })
  @ApiQuery({ name: 'name', required: false, schema: { type: 'string', maxLength: 200 } })
  @ApiQuery({ name: 'question', required: false, schema: { type: 'string', maxLength: 200 } })
  @ApiQuery({
    name: 'source',
    required: false,
    schema: { type: 'string', enum: ['chat', 'manual'] },
  })
  @ApiResponse({
    status: 200,
    description: '测评条目分页列表',
    schema: paginatedDataEnvelope(evaluationCaseSchema),
  })
  async index({ request, serialize }: HttpContext) {
    const payload = await aiEvaluationListValidator.validate(request.qs())
    const query = AiEvaluationCase.query().orderBy('updated_at', 'desc')
    if (payload.source === 'chat') query.whereNotNull('source_conversation_id')
    if (payload.source === 'manual') query.whereNull('source_conversation_id')
    if (payload.name) query.whereILike('name', `%${payload.name}%`)
    if (payload.question) query.whereILike('question', `%${payload.question}%`)
    const paginator = await query.paginate(payload.page ?? 1, clampLimit(payload.limit, 20, 100))
    return serialize({ items: paginator.all().map(serializeCase), meta: paginator.getMeta() })
  }

  @ApiOperation({ summary: '创建测评条目' })
  @ApiBody({ type: () => aiEvaluationCaseValidator, required: true })
  @ApiResponse({
    status: 200,
    description: '已创建的测评条目',
    schema: dataEnvelope(evaluationCaseSchema),
  })
  @ApiResponse({
    status: 422,
    description: '字段无效、关联会话不可用或工具名称无效',
    schema: errorResponseSchema,
  })
  async store({ request, auth, response, serialize }: HttpContext) {
    const payload = await aiEvaluationCaseValidator.validate(request.all())
    if (!validateToolNames(payload)) {
      return response.unprocessableEntity({ message: '包含不支持的工具名称。' })
    }
    if (payload.sourceConversationId) {
      const conversation = await AiChatConversation.query()
        .where('id', payload.sourceConversationId)
        .where('user_id', auth.getUserOrFail().id)
        .whereNull('api_key_id')
        .first()
      if (!conversation) return response.unprocessableEntity({ message: '引用的聊天会话不可用。' })
    }
    const evaluationCase = await AiEvaluationCase.create({
      sourceConversationId: payload.sourceConversationId ?? null,
      name: payload.name,
      question: redactEvaluationText(payload.question),
      referenceAnswer: redactEvaluationText(payload.referenceAnswer),
      expectedTools: payload.expectedTools ?? [],
      expectedToolSequence: payload.expectedToolSequence ?? [],
      requiredTerms: payload.requiredTerms ?? [],
      forbiddenTerms: payload.forbiddenTerms ?? [],
      mockToolOutputs: sanitizeAiEvaluationMockOutputs(payload.mockToolOutputs ?? {}),
    })
    return serialize(serializeCase(evaluationCase))
  }

  @ApiOperation({ summary: '更新测评条目' })
  @ApiBody({ type: () => aiEvaluationCaseValidator, required: true })
  @ApiResponse({
    status: 200,
    description: '已更新的测评条目',
    schema: dataEnvelope(evaluationCaseSchema),
  })
  @ApiResponse({ status: 404, description: '测评条目不存在', schema: errorResponseSchema })
  @ApiResponse({
    status: 422,
    description: '字段无效、关联会话不可用或工具名称无效',
    schema: errorResponseSchema,
  })
  async update({ request, auth, response, serialize }: HttpContext) {
    const payload = await aiEvaluationCaseValidator.validate(request.all())
    const { id } = await idValidator.validate({ id: request.param('id') })
    if (!validateToolNames(payload)) {
      return response.unprocessableEntity({ message: '包含不支持的工具名称。' })
    }
    if (payload.sourceConversationId) {
      const conversation = await AiChatConversation.query()
        .where('id', payload.sourceConversationId)
        .where('user_id', auth.getUserOrFail().id)
        .whereNull('api_key_id')
        .first()
      if (!conversation) return response.unprocessableEntity({ message: '引用的聊天会话不可用。' })
    }
    const evaluationCase = await AiEvaluationCase.findOrFail(id)
    const previousQuestion = evaluationCase.question
    const question = redactEvaluationText(payload.question)
    evaluationCase.merge({
      sourceConversationId: payload.sourceConversationId ?? null,
      name: payload.name,
      question,
      referenceAnswer: redactEvaluationText(payload.referenceAnswer),
      expectedTools: payload.expectedTools ?? [],
      expectedToolSequence: payload.expectedToolSequence ?? [],
      requiredTerms: payload.requiredTerms ?? [],
      forbiddenTerms: payload.forbiddenTerms ?? [],
      mockToolOutputs: sanitizeAiEvaluationMockOutputs(payload.mockToolOutputs ?? {}),
    })
    if (previousQuestion !== question) {
      evaluationCase.conversationMessages = []
    }
    await evaluationCase.save()
    return serialize(serializeCase(evaluationCase))
  }

  @ApiOperation({ summary: '删除测评条目' })
  @ApiResponse({
    status: 200,
    description: '测评条目已删除',
    schema: dataEnvelope(aiEvaluationsSchemas.destroy),
  })
  @ApiResponse({ status: 404, description: '测评条目不存在', schema: errorResponseSchema })
  @ApiResponse({
    status: 409,
    description: '该测评条目正在运行，暂时不能删除',
    schema: errorResponseSchema,
  })
  async destroy({ request, response, serialize }: HttpContext) {
    const { id } = await idValidator.validate({ id: request.param('id') })
    const activeRuns = await AiEvaluationRun.query()
      .whereIn('status', ['queued', 'running'])
      .select('case_ids')
    if (activeRuns.some((run) => (run.caseIds ?? []).includes(id))) {
      return response.conflict({ message: '该测评条目正在运行，暂时不能删除。' })
    }
    const evaluationCase = await AiEvaluationCase.findOrFail(id)
    await evaluationCase.delete()
    return serialize({ id, deleted: true })
  }

  @ApiOperation({ summary: '将所选聊天消息加入测评管理' })
  @ApiBody({ type: () => aiEvaluationConversationImportValidator, required: true })
  @ApiResponse({
    status: 200,
    description: '已创建的测评条目',
    schema: dataEnvelope(evaluationCaseSchema),
  })
  @ApiResponse({ status: 404, description: '聊天会话不可用', schema: errorResponseSchema })
  @ApiResponse({ status: 422, description: '所选聊天消息无效', schema: errorResponseSchema })
  async importConversation({ request, auth, response, serialize }: HttpContext) {
    const payload = await aiEvaluationConversationImportValidator.validate(request.all())
    const messageIds = [...new Set(payload.messageIds)]
    if (messageIds.length !== payload.messageIds.length) {
      return response.unprocessableEntity({ message: '所选聊天消息不能重复。' })
    }

    const conversation = await AiChatConversation.query()
      .where('id', payload.conversationId)
      .where('user_id', auth.getUserOrFail().id)
      .whereNull('api_key_id')
      .first()
    if (!conversation) return response.notFound({ message: '聊天会话不可用。' })

    const messages = await AiChatMessage.query()
      .where('conversation_id', conversation.id)
      .whereRaw('id = ANY(?::integer[])', [messageIds])
      .orderBy('id', 'asc')
    if (messages.length !== messageIds.length) {
      return response.unprocessableEntity({ message: '所选聊天消息不可用。' })
    }

    const conversationMessages = messages.map((message) => ({
      role: message.role,
      content: redactEvaluationText(message.content),
    }))
    const isCompleteDialogue =
      conversationMessages.every(
        ({ role, content }, index) =>
          Boolean(content.trim()) && role === (index % 2 === 0 ? 'user' : 'assistant')
      ) &&
      conversationMessages[0]?.role === 'user' &&
      conversationMessages.at(-1)?.role === 'assistant'
    if (!isCompleteDialogue) {
      return response.unprocessableEntity({
        message: '请选中完整的用户提问和助手回答，并按对话顺序选择。',
      })
    }

    const question = conversationMessages
      .filter((message) => message.role === 'user')
      .map((message) => message.content)
      .join('\n\n')
    const referenceAnswer = conversationMessages
      .filter((message) => message.role === 'assistant')
      .map((message) => message.content)
      .join('\n\n')

    const existingCase = await AiEvaluationCase.query()
      .where('source_conversation_id', conversation.id)
      .whereRaw('source_message_ids = ?::jsonb', [JSON.stringify(messageIds)])
      .first()
    if (existingCase) return serialize(serializeCase(existingCase))

    const evaluationCase = await AiEvaluationCase.create({
      sourceConversationId: conversation.id,
      sourceMessageIds: messageIds,
      conversationMessages,
      name: redactEvaluationText(conversation.title).trim().slice(0, 200) || 'AI chat evaluation',
      question,
      referenceAnswer,
      expectedTools: [],
      expectedToolSequence: [],
      requiredTerms: [],
      forbiddenTerms: [],
      mockToolOutputs: {},
    })
    return serialize(serializeCase(evaluationCase))
  }
}
