import vine from '@vinejs/vine'

export const knowledgeDocumentListValidator = vine.compile(
  vine.object({
    page: vine.number().min(1).max(Number.MAX_SAFE_INTEGER).decimal(0).optional(),
    limit: vine.number().min(1).max(Number.MAX_SAFE_INTEGER).decimal(0).optional(),
    title: vine.string().trim().maxLength(200).optional(),
    summary: vine.string().trim().optional(),
    content: vine.string().trim().maxLength(200).optional(),
  })
)

export const knowledgeDocumentValidator = vine.compile(
  vine.object({
    title: vine.string().trim().minLength(1).maxLength(200),
    content: vine.string().trim().minLength(1),
    summary: vine.string().trim().optional().nullable(),
    topics: vine.array(vine.string().trim().minLength(1)).optional(),
    roleIds: vine.array(vine.number().withoutDecimals().positive()).optional(),
    enabled: vine.boolean().optional(),
  })
)

export const knowledgeDocumentRoleIdsValidator = vine.compile(
  vine.object({
    roleIds: vine.array(vine.number().withoutDecimals().positive()),
  })
)

export const knowledgeMetadataPreviewValidator = vine.compile(
  vine.object({
    title: vine.string().trim().minLength(1).maxLength(200),
    content: vine.string().trim().minLength(1),
  })
)
