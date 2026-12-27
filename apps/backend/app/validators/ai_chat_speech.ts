import vine from '@vinejs/vine'

export const aiChatSpeechValidator = vine.compile(
  vine.object({
    messageId: vine.number().withoutDecimals().positive().max(Number.MAX_SAFE_INTEGER),
  })
)
export const transcriptionValidator = vine.compile(
  vine.object({
    audio: vine.file({
      size: '20mb',
      extnames: ['webm', 'ogg', 'wav', 'mp3', 'm4a', 'mp4', 'mpeg', 'mpga'],
    }),
  })
)
