import vine from '@vinejs/vine'

export const createExternalDataSourceValidator = vine.compile(
  vine.object({
    name: vine.string().trim().minLength(1).maxLength(120),
    dialect: vine.enum(['postgres', 'mysql'] as const),
    host: vine.string().trim().minLength(1).maxLength(255),
    port: vine.number().withoutDecimals().min(1).max(65535),
    database: vine.string().trim().minLength(1).maxLength(255),
    username: vine.string().trim().minLength(1).maxLength(255),
    password: vine.string().minLength(0).maxLength(2000),
    sslMode: vine.string().trim().maxLength(32).optional(),
    businessSchema: vine.string().trim().maxLength(120).optional(),
    tableAllowlist: vine.array(vine.string().trim().minLength(1).maxLength(120)).optional(),
    domainRules: vine.string().trim().maxLength(20000).optional(),
  })
)

export const updateDataSourceValidator = vine.compile(
  vine.object({
    name: vine.string().trim().minLength(1).maxLength(120).optional(),
    dialect: vine.enum(['postgres', 'mysql'] as const).optional(),
    host: vine.string().trim().minLength(1).maxLength(255).optional(),
    port: vine.number().withoutDecimals().min(1).max(65535).optional(),
    database: vine.string().trim().minLength(1).maxLength(255).optional(),
    username: vine.string().trim().minLength(1).maxLength(255).optional(),
    password: vine.string().minLength(0).maxLength(2000).optional(),
    sslMode: vine.string().trim().maxLength(32).nullable().optional(),
    businessSchema: vine.string().trim().maxLength(120).nullable().optional(),
    tableAllowlist: vine
      .array(vine.string().trim().minLength(1).maxLength(120))
      .nullable()
      .optional(),
    domainRules: vine.string().trim().maxLength(20000).nullable().optional(),
    status: vine.enum(['active', 'disabled'] as const).optional(),
  })
)
