import type { HttpContext } from '@adonisjs/core/http'
import { ApiBody, ApiOperation, ApiResponse, ApiSecurity } from '@foadonis/openapi/decorators'

import {
  parseEnabled,
  parseRoleIds,
  parseTopics,
  readTextFile,
  readTextFiles,
  validateRoleIds,
} from '#controllers/knowledge_documents/helpers'
import { ingestionSchemas, knowledgeDocumentSchema } from '#controllers/knowledge_documents/schemas'
import KnowledgeDocument from '#models/knowledge_document'
import { recordAuditEvent } from '#services/audit_log'
import { suggestKnowledgeMetadata } from '#services/knowledge_metadata_service'
import { createKnowledgeDocument } from '#services/knowledge_service'
import { serializeKnowledgeDocument } from '#transformers/knowledge_document_transformer'
import {
  knowledgeDocumentRoleIdsValidator,
  knowledgeDocumentValidator,
  knowledgeMetadataPreviewValidator,
} from '#validators/knowledge_document'

import { dataEnvelope, errorResponseSchema } from '../../openapi/response_schemas.js'

@ApiSecurity('bearerAuth')
export default class KnowledgeDocumentIngestionController {
  @ApiOperation({ summary: '生成知识文档目录元数据建议' })
  @ApiBody({
    mediaType: 'multipart/form-data',
    required: true,
    schema: ingestionSchemas.metadataPreviewBody,
  })
  @ApiResponse({
    status: 200,
    description: 'LLM 提取的待确认元数据建议',
    schema: dataEnvelope(ingestionSchemas.metadataPreview),
  })
  @ApiResponse({
    status: 422,
    description: '文本文件无效或元数据提取失败',
    schema: errorResponseSchema,
  })
  async metadataPreview(ctx: HttpContext) {
    const { response, serialize } = ctx
    const textFile = await readTextFile(ctx, true)
    const payload = await knowledgeMetadataPreviewValidator.validate({
      title: textFile!.title,
      content: textFile!.content,
    })
    try {
      return serialize(await suggestKnowledgeMetadata(payload))
    } catch (error) {
      return response.unprocessableEntity({
        message: error instanceof Error ? error.message : '知识文档元数据提取失败',
      })
    }
  }

  @ApiOperation({ summary: '创建并索引知识文档' })
  @ApiBody({
    mediaType: 'multipart/form-data',
    required: true,
    schema: ingestionSchemas.storeBody,
  })
  @ApiResponse({
    status: 200,
    description: '已创建的知识文档',
    schema: dataEnvelope(knowledgeDocumentSchema),
  })
  @ApiResponse({
    status: 422,
    description: '文件、元数据或角色选择无效',
    schema: errorResponseSchema,
  })
  async store(ctx: HttpContext) {
    const { auth, request, response, serialize } = ctx
    const textFile = await readTextFile(ctx, true)
    try {
      const payload = await knowledgeDocumentValidator.validate({
        title: textFile!.title,
        content: textFile!.content,
        summary: request.input('summary') || null,
        topics: parseTopics(request.input('topics', '[]')),
        enabled: parseEnabled(request.input('enabled'), true),
        roleIds: parseRoleIds(request.input('roleIds', '[]')),
      })
      payload.roleIds = await validateRoleIds(payload.roleIds ?? [])
      const document = await createKnowledgeDocument(payload)
      await document.load('roles')
      await recordAuditEvent(ctx, {
        actorUserId: auth.getUserOrFail().id,
        action: 'knowledge_document.created',
        targetType: 'knowledge_document',
        targetId: document.id,
        metadata: {
          title: document.title,
          enabled: document.enabled,
          roleIds: payload.roleIds,
        },
      })
      return serialize(serializeKnowledgeDocument(document))
    } catch (error) {
      if (
        error instanceof Error &&
        /启用状态|角色选择|不存在的角色|上传|文本文件|主题|元数据|MinerU|PDF 解析/.test(
          error.message
        )
      ) {
        return response.unprocessableEntity({ message: error.message })
      }
      throw error
    }
  }

  @ApiOperation({ summary: '批量创建并索引知识文档' })
  @ApiBody({
    mediaType: 'multipart/form-data',
    required: true,
    schema: ingestionSchemas.storeBatchBody,
  })
  @ApiResponse({
    status: 200,
    description: '批量创建结果，包含成功和失败文件',
    schema: dataEnvelope(ingestionSchemas.storeBatch),
  })
  @ApiResponse({
    status: 422,
    description: '未成功创建任何文档或批量字段无效',
    schema: errorResponseSchema,
  })
  async storeBatch(ctx: HttpContext) {
    const { request, response, serialize } = ctx
    try {
      const textFiles = await readTextFiles(ctx)
      const actorUserId = ctx.auth.getUserOrFail().id
      const enabled = parseEnabled(request.input('enabled'), true)
      const { roleIds: requestedRoleIds } = await knowledgeDocumentRoleIdsValidator.validate({
        roleIds: parseRoleIds(request.input('roleIds', '[]')),
      })
      const roleIds = await validateRoleIds(requestedRoleIds)
      const created: KnowledgeDocument[] = []
      const failed: Array<{ fileName: string; message: string }> = []

      for (const textFile of textFiles) {
        try {
          created.push(
            await createKnowledgeDocument({
              title: textFile.title,
              content: textFile.content,
              enabled,
              roleIds,
            })
          )
        } catch (error) {
          failed.push({
            fileName: `${textFile.title}`,
            message: error instanceof Error ? error.message : '文件处理失败',
          })
        }
      }

      if (!created.length) {
        return response.unprocessableEntity({
          message: failed.map((item) => `${item.fileName}: ${item.message}`).join('；'),
        })
      }

      for (const document of created) {
        await recordAuditEvent(ctx, {
          actorUserId,
          action: 'knowledge_document.created',
          targetType: 'knowledge_document',
          targetId: document.id,
          metadata: {
            title: document.title,
            enabled: document.enabled,
            roleIds,
            batch: true,
          },
        })
      }

      const documents = await KnowledgeDocument.query()
        .whereIn(
          'id',
          created.map((document) => document.id)
        )
        .preload('roles')
        .withCount('chunks')
        .orderBy('created_at', 'asc')

      return serialize({
        items: documents.map(serializeKnowledgeDocument),
        failed,
      })
    } catch (error) {
      if (
        error instanceof Error &&
        /启用状态|角色选择|不存在的角色|上传|文件|纯文本|MinerU|PDF 解析/.test(error.message)
      ) {
        return response.unprocessableEntity({ message: error.message })
      }
      throw error
    }
  }
}
