import vine from '@vinejs/vine'

const validTimeZone = vine.createRule((value: unknown, _options, field) => {
  if (typeof value !== 'string') return
  try {
    Intl.DateTimeFormat('en-US', { timeZone: value }).format(0)
  } catch {
    field.report('IANA 时区无效', 'ai_chat.invalid_timezone', field)
  }
})

const timeZone = () => vine.string().trim().maxLength(100).use(validTimeZone())

export const aiChatRuntimeContextValidator = vine.compile(
  vine.object({ timeZone: timeZone().optional() })
)

export const createConversationValidator = vine.compile(
  vine.object({
    title: vine.string().trim().minLength(1).maxLength(160).optional(),
  })
)

export const sendAiChatMessageValidator = vine.compile(
  vine.object({
    content: vine.string().trim().minLength(1).optional(),
    timeZone: timeZone().optional(),
    pdfMineruConsent: vine.boolean().optional(),
    regenerateAssistantMessageId: vine.number().positive().optional(),
    contextRoute: vine.string().trim().maxLength(200).optional(),
    contextTitle: vine.string().trim().maxLength(160).optional(),
    context: vine
      .object({
        route: vine.string().trim().maxLength(200),
        title: vine.string().trim().maxLength(160),
      })
      .optional(),
  })
)

export const queueAiChatMessageValidator = vine.compile(
  vine.object({
    content: vine.string().trim().minLength(1),
  })
)

const positiveRouteId = () =>
  vine
    .string()
    .trim()
    .maxLength(15)
    .regex(/^[1-9]\d*$/)

export const aiChatConfirmationRouteValidator = vine.compile(
  vine.object({
    id: positiveRouteId(),
    confirmationId: positiveRouteId(),
  })
)

export const aiChatMessageImageRouteValidator = vine.compile(
  vine.object({
    id: positiveRouteId(),
    messageId: positiveRouteId(),
  })
)
