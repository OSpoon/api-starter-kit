export function getAiChatSpeechText(content: string) {
  return content
    .replace(/```[\s\S]*?(?:```|$)/g, ' ')
    .replace(/~~~[\s\S]*?(?:~~~|$)/g, ' ')
    .replace(/`+[^`]*`+/g, '')
    .replace(/[ \t]+([，。！？；：,.!?;:])/g, '$1')
    .replace(/\n[ \t]+/g, '\n')
    .trim()
}
