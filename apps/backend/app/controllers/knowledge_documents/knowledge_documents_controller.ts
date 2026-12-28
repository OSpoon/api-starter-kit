import { Bouncer } from '@adonisjs/bouncer'
import type { HttpContext } from '@adonisjs/core/http'
import {
  ApiBody,
  ApiOperation,
  ApiQuery,
  ApiResponse,
  ApiSecurity,
} from '@foadonis/openapi/decorators'

import { access } from '#abilities/main'
import {
  parseEnabled,
  parseRoleIds,
  parseTopics,
  readTextFile,
  validateRoleIds,
} from '#controllers/knowledge_documents/helpers'
import {
  knowledgeDocumentSchema,
  knowledgeDocumentsSchemas,
} from '#controllers/knowledge_documents/schemas'
import KnowledgeDocument from '#models/knowledge_document'
import { recordAuditEvent } from '#services/audit_log'
import { deleteKnowledgeDocument, indexKnowledgeDocument } from '#services/knowledge_service'
import { clampLimit } from '#support/pagination'
import { serializeKnowledgeDocument } from '#transformers/knowledge_document_transformer'
import {
  knowledgeDocumentListValidator,
  knowledgeDocumentValidator,
} from '#validators/knowledge_document'

import {
  dataEnvelope,
  errorResponseSchema,
  paginatedDataEnvelope,
} from '../../openapi/response_schemas.js'

@ApiSecurity('bearerAuth')
export default class KnowledgeDocumentsController {
  @ApiOperation({
    summary: '获取知识文档列表',
    description: '返回当前用户按角色可见的知识文档分页列表，标题、摘要和正文分别筛选。',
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
    schema: { type: 'integer', minimum: 1 },
  })
  @ApiQuery({ name: 'title', required: false, schema: { type: 'string', maxLength: 200 } })
  @ApiQuery({ name: 'summary', required: false, schema: { type: 'string' } })
  @ApiQuery({ name: 'content', required: false, schema: { type: 'string', maxLength: 200 } })
  @ApiResponse({
    status: 200,
    description: '按角色可见并包含角色范围的知识文档分页列表',
    schema: paginatedDataEnvelope(knowledgeDocumentSchema),
  })
  async index({ auth, request, serialize }: HttpContext) {
    const payload = await knowledgeDocumentListValidator.validate(request.qs())
    const user = auth.getUserOrFail()
    const bouncer = new Bouncer(() => user, { access })
    const canManage = await bouncer.allows('access', 'knowledge:manage')
    const roles = await user.related('roles').query()
    const query = KnowledgeDocument.query()
      .preload('roles')
      .withCount('chunks')
      .orderBy('updated_at', 'desc')
    if (!canManage) {
      const roleIds = roles.map((role) => role.id)
      query.where((builder) => {
        builder
          .whereDoesntHave('roles', () => undefined)
          .orWhereHas('roles', (roleQuery) => roleQuery.whereIn('roles.id', roleIds))
      })
    }
    if (payload.title) query.whereILike('title', `%${payload.title}%`)
    if (payload.summary) query.whereILike('summary', `%${payload.summary}%`)
    if (payload.content) query.whereILike('content', `%${payload.content}%`)
    const paginator = await query.paginate(payload.page ?? 1, clampLimit(payload.limit, 20, 100))
    return serialize({
      items: paginator.all().map(serializeKnowledgeDocument),
      meta: paginator.getMeta(),
    })
  }

  @ApiOperation({ summary: '更新并重新索引知识文档' })
  @ApiBody({
    mediaType: 'multipart/form-data',
    schema: knowledgeDocumentsSchemas.updateBody,
  })
  @ApiResponse({
    status: 200,
    description: '已更新的知识文档',
    schema: dataEnvelope(knowledgeDocumentSchema),
  })
  @ApiResponse({ status: 404, description: '知识文档不存在', schema: errorResponseSchema })
  @ApiResponse({
    status: 422,
    description: '文件、元数据或角色选择无效',
    schema: errorResponseSchema,
  })
  async update(ctx: HttpContext) {
    const { auth, params, request, response, serialize } = ctx
    const document = await KnowledgeDocument.findOrFail(params.id)
    await document.load('roles')
    const previousRoleIds = document.roles.map((role) => role.id).sort((a, b) => a - b)
    const textFile = await readTextFile(ctx, false)
    try {
      const payload = await knowledgeDocumentValidator.validate({
        title: textFile?.title ?? document.title,
        content: textFile?.content ?? document.content,
        summary: request.input('summary') || null,
        topics: parseTopics(request.input('topics', JSON.stringify(document.topics ?? []))),
        enabled: parseEnabled(request.input('enabled'), document.enabled),
        roleIds: parseRoleIds(request.input('roleIds', JSON.stringify(previousRoleIds))),
      })
      payload.roleIds = await validateRoleIds(payload.roleIds ?? [])
      const nextRoleIds = [...(payload.roleIds ?? [])].sort((a, b) => a - b)
      const shouldReindex =
        document.title !== payload.title ||
        document.content !== payload.content ||
        document.summary !== (payload.summary ?? null) ||
        JSON.stringify(document.topics ?? []) !== JSON.stringify(payload.topics ?? [])
      const changedFields = [
        document.title !== payload.title ? 'title' : null,
        document.content !== payload.content ? 'content' : null,
        document.summary !== (payload.summary ?? null) ? 'summary' : null,
        JSON.stringify(document.topics ?? []) !== JSON.stringify(payload.topics ?? [])
          ? 'topics'
          : null,
        document.enabled !== (payload.enabled ?? document.enabled) ? 'enabled' : null,
        JSON.stringify(previousRoleIds) !== JSON.stringify(nextRoleIds) ? 'roles' : null,
      ].filter((field): field is string => field !== null)
      document.merge({
        title: payload.title,
        content: payload.content,
        summary: payload.summary ?? null,
        topics: payload.topics ?? [],
        enabled: payload.enabled ?? document.enabled,
      })
      if (shouldReindex) {
        await indexKnowledgeDocument(document)
      } else {
        await document.save()
      }
      await document.related('roles').sync(payload.roleIds ?? [])
      await document.load('roles')
      await recordAuditEvent(ctx, {
        actorUserId: auth.getUserOrFail().id,
        action: 'knowledge_document.updated',
        targetType: 'knowledge_document',
        targetId: document.id,
        metadata: {
          title: document.title,
          changedFields,
          reindexed: shouldReindex,
          enabled: document.enabled,
          roleIds: nextRoleIds,
        },
      })
      return serialize(serializeKnowledgeDocument(document))
    } catch (error) {
      if (
        error instanceof Error &&
        /启用状态|角色选择|不存在的角色|上传|文本文件|MinerU|PDF 解析/.test(error.message)
      ) {
        return response.unprocessableEntity({ message: error.message })
      }
      throw error
    }
  }

  @ApiOperation({ summary: '使用当前内容重建知识文档向量索引' })
  @ApiResponse({
    status: 200,
    description: '已重新索引的知识文档',
    schema: dataEnvelope(knowledgeDocumentSchema),
  })
  @ApiResponse({ status: 404, description: '知识文档不存在', schema: errorResponseSchema })
  async reindex(ctx: HttpContext) {
    const { auth, params, serialize } = ctx
    const document = await KnowledgeDocument.findOrFail(params.id)
    await indexKnowledgeDocument(document)
    const indexedDocument = await KnowledgeDocument.query()
      .where('id', document.id)
      .preload('roles')
      .withCount('chunks')
      .firstOrFail()
    await recordAuditEvent(ctx, {
      actorUserId: auth.getUserOrFail().id,
      action: 'knowledge_document.reindexed',
      targetType: 'knowledge_document',
      targetId: document.id,
      metadata: { title: document.title },
    })
    return serialize(serializeKnowledgeDocument(indexedDocument))
  }

  @ApiOperation({ summary: '删除知识文档' })
  @ApiResponse({
    status: 200,
    description: '知识文档已删除',
    schema: dataEnvelope(knowledgeDocumentsSchemas.destroy),
  })
  @ApiResponse({ status: 404, description: '知识文档不存在', schema: errorResponseSchema })
  async destroy(ctx: HttpContext) {
    const { auth, params, serialize } = ctx
    const document = await KnowledgeDocument.findOrFail(params.id)
    const title = document.title
    await deleteKnowledgeDocument(document)
    await recordAuditEvent(ctx, {
      actorUserId: auth.getUserOrFail().id,
      action: 'knowledge_document.deleted',
      targetType: 'knowledge_document',
      targetId: document.id,
      metadata: { title },
    })
    return serialize({ id: document.id, deleted: true })
  }
}
