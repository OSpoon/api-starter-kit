import vine from '@vinejs/vine'

export const aiChatSpeechValidator = vine.compile(
  vine.object({
    text: vine.string().trim().minLength(1).maxLength(4096),
  })
)
