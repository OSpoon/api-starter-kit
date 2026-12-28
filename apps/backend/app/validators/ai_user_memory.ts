import vine from '@vinejs/vine'

const categories = ['preference', 'context', 'glossary'] as const

export const createAiUserMemoryValidator = vine.compile(
  vine.object({
    category: vine.enum(categories).optional(),
    content: vine.string().trim().minLength(1).maxLength(4000),
    enabled: vine.boolean().optional(),
  })
)

export const updateAiUserMemoryValidator = vine.compile(
  vine.object({
    category: vine.enum(categories).optional(),
    content: vine.string().trim().minLength(1).maxLength(4000).optional(),
    enabled: vine.boolean().optional(),
  })
)
