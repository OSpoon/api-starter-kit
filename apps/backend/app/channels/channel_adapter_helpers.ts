export const CHANNEL_MESSAGES = {
  streamPlaceholder: '正在输入……',
  requestFailed: '本次请求处理失败，请稍后重试。',
  singleImageOnly: '目前每条消息只支持一张图片，请拆开发送。',
  imageUnreadable: '未能读取图片，请重新发送。',
  imageFetchFailed: '图片获取失败，请重新发送或稍后重试。',
} as const

export function readNonEmptyString(value: unknown): string | null {
  return typeof value === 'string' && value.trim() ? value.trim() : null
}

export function asPlainRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' ? (value as Record<string, unknown>) : null
}

export function readAudioTranscript(content: Record<string, unknown>): string | null {
  for (const key of ['recognition', 'transcript', 'transcription'] as const) {
    const value = readNonEmptyString(content[key])
    if (value) return value
  }
  return null
}
