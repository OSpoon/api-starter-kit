import type { HttpContext } from '@adonisjs/core/http'
import {
  ApiBody,
  ApiOperation,
  ApiParam,
  ApiResponse,
  ApiSecurity,
} from '@foadonis/openapi/decorators'

import {
  createUserMemory,
  deleteUserMemory,
  listUserMemories,
  serializeAiUserMemory,
  updateUserMemory,
  UserMemoryLimitError,
} from '#services/ai_user_memory_service'
import {
  createAiUserMemoryValidator,
  updateAiUserMemoryValidator,
} from '#validators/ai_user_memory'

import { dataEnvelope, errorResponseSchema } from '../../openapi/response_schemas.js'

const memoryItemSchema = {
  type: 'object' as const,
  required: ['id', 'category', 'content', 'enabled', 'createdAt', 'updatedAt'],
  properties: {
    id: { type: 'integer' as const },
    category: { type: 'string' as const, enum: ['preference', 'context', 'glossary'] },
    content: { type: 'string' as const, maxLength: 4000 },
    enabled: { type: 'boolean' as const },
    createdAt: { type: 'string' as const, nullable: true },
    updatedAt: { type: 'string' as const, nullable: true },
  },
}

@ApiSecurity('bearerAuth')
export default class AiChatMemoriesController {
  @ApiOperation({
    summary: '获取当前用户的长期记忆列表',
    description: '仅返回当前登录用户本人的 AI 长期记忆，按更新时间倒序排列。',
  })
  @ApiResponse({
    status: 200,
    description: '当前用户的长期记忆列表',
    schema: dataEnvelope({ type: 'array', items: memoryItemSchema }),
  })
  async index({ auth, serialize }: HttpContext) {
    const user = auth.getUserOrFail()
    const items = await listUserMemories(user.id)
    return serialize(items.map(serializeAiUserMemory))
  }

  @ApiOperation({
    summary: '新增当前用户的长期记忆',
    description: '每位用户最多保存 30 条记忆，单条最多 4000 字符；记忆仅作为不可信上下文注入。',
  })
  @ApiBody({
    schema: {
      type: 'object',
      required: ['content'],
      properties: {
        category: { type: 'string', enum: ['preference', 'context', 'glossary'] },
        content: { type: 'string', minLength: 1, maxLength: 4000 },
        enabled: { type: 'boolean' },
      },
    },
  })
  @ApiResponse({
    status: 200,
    description: '已创建的长期记忆',
    schema: dataEnvelope(memoryItemSchema),
  })
  @ApiResponse({ status: 422, description: '参数无效或超出数量上限', schema: errorResponseSchema })
  async store({ auth, request, response, serialize }: HttpContext) {
    const user = auth.getUserOrFail()
    const payload = await request.validateUsing(createAiUserMemoryValidator)
    try {
      const memory = await createUserMemory({
        userId: user.id,
        category: payload.category ?? 'preference',
        content: payload.content,
        enabled: payload.enabled,
      })
      return serialize(serializeAiUserMemory(memory))
    } catch (error) {
      if (error instanceof UserMemoryLimitError) {
        return response.unprocessableEntity({ message: error.message })
      }
      throw error
    }
  }

  @ApiOperation({ summary: '更新当前用户的长期记忆' })
  @ApiParam({ name: 'id', required: true, schema: { type: 'integer', minimum: 1 } })
  @ApiBody({
    schema: {
      type: 'object',
      properties: {
        category: { type: 'string', enum: ['preference', 'context', 'glossary'] },
        content: { type: 'string', minLength: 1, maxLength: 4000 },
        enabled: { type: 'boolean' },
      },
    },
  })
  @ApiResponse({
    status: 200,
    description: '已更新的长期记忆',
    schema: dataEnvelope(memoryItemSchema),
  })
  @ApiResponse({ status: 404, description: '记忆不存在', schema: errorResponseSchema })
  async update({ auth, params, request, serialize }: HttpContext) {
    const user = auth.getUserOrFail()
    const payload = await request.validateUsing(updateAiUserMemoryValidator)
    const memory = await updateUserMemory({
      userId: user.id,
      id: Number(params.id),
      category: payload.category,
      content: payload.content,
      enabled: payload.enabled,
    })
    return serialize(serializeAiUserMemory(memory))
  }

  @ApiOperation({ summary: '删除当前用户的长期记忆' })
  @ApiParam({ name: 'id', required: true, schema: { type: 'integer', minimum: 1 } })
  @ApiResponse({
    status: 200,
    description: '删除成功',
    schema: dataEnvelope({
      type: 'object',
      required: ['id', 'deleted'],
      properties: { id: { type: 'integer' }, deleted: { type: 'boolean' } },
    }),
  })
  @ApiResponse({ status: 404, description: '记忆不存在', schema: errorResponseSchema })
  async destroy({ auth, params, serialize }: HttpContext) {
    const user = auth.getUserOrFail()
    const id = await deleteUserMemory({ userId: user.id, id: Number(params.id) })
    return serialize({ id, deleted: true })
  }
}
