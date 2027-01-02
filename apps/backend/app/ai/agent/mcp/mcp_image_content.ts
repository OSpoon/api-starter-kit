import { constants } from 'node:fs'
import { open, realpath } from 'node:fs/promises'
import { isAbsolute, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

import type { CallToolResult } from '@earendil-works/pi-mcp'

import type { AiAgentToolContext } from '#ai/core/ai_agent_tool_context'
import {
  type AiAgentMcpServer,
  decryptAiAgentMcpSecrets,
} from '#services/ai_agent_mcp_configuration_service'
import {
  MAX_AI_CHAT_IMAGE_BYTES,
  readAiChatImageStream,
  validateAiChatImage,
} from '#services/ai_chat_image_service'

async function readLocalImage(server: AiAgentMcpServer, path: string, signal?: AbortSignal) {
  signal?.throwIfAborted()
  if ((server.transport ?? 'stdio') !== 'stdio') throw new Error('Remote image path')
  const directory = decryptAiAgentMcpSecrets(server.environment)?.STORAGE_LOCAL_DIR
  if (!directory || !isAbsolute(directory)) throw new Error('Image directory not configured')
  const root = await realpath(directory)
  const target = await realpath(path.startsWith('file:') ? fileURLToPath(path) : path)
  const child = relative(root, target)
  if (
    !child ||
    child === '..' ||
    child.startsWith('../') ||
    child.startsWith('..\\') ||
    isAbsolute(child)
  )
    throw new Error('Image outside configured directory')
  signal?.throwIfAborted()
  const file = await open(
    resolve(root, child),
    constants.O_RDONLY | constants.O_NOFOLLOW | (constants.O_NONBLOCK ?? 0)
  )
  try {
    const stat = await file.stat()
    if (!stat.isFile() || stat.size > MAX_AI_CHAT_IMAGE_BYTES) throw new Error('Invalid image size')
    return await readAiChatImageStream(
      file.createReadStream({ autoClose: false, end: MAX_AI_CHAT_IMAGE_BYTES, signal })
    )
  } finally {
    await file.close()
  }
}

export async function attachAiAgentMcpResultImage(
  server: AiAgentMcpServer,
  result: CallToolResult,
  attach?: AiAgentToolContext['onMcpImage'],
  signal?: AbortSignal
): Promise<CallToolResult> {
  if (!attach || result.isError) return result
  const content: CallToolResult['content'] = []
  for (const block of result.content) {
    signal?.throwIfAborted()
    const path = block.type === 'text' ? block.text.trim() : ''
    const localImage =
      (isAbsolute(path) || path.startsWith('file:')) && /\.(png|jpe?g|webp)$/i.test(path)
    if (!localImage) {
      content.push(block)
      continue
    }
    let data: Buffer
    let mimeType: string
    try {
      data = await readLocalImage(server, path, signal)
      signal?.throwIfAborted()
      mimeType = validateAiChatImage(data)
    } catch (error) {
      if (signal?.aborted || (error instanceof Error && error.name === 'AbortError')) {
        throw error
      }
      content.push(block)
      continue
    }
    try {
      const attached = await attach({ data, mimeType })
      content.push({
        type: 'text',
        text: attached
          ? 'The returned image is saved with this message. Include it in the answer using exactly ![Chart](attachment:image), alongside the explanation of the data and its scope. Do not embed a filesystem path or invent an image URL.'
          : 'This message already has an image attachment. This additional image was not attached; do not claim it is displayed.',
      })
    } catch (error) {
      if (signal?.aborted || (error instanceof Error && error.name === 'AbortError')) {
        throw error
      }
      content.push({
        type: 'text',
        text: 'The MCP image preview could not be saved. Continue answering from available data; do not claim the image is displayed or repeat a successful tool call just to retry its preview.',
      })
    }
  }
  return { ...result, content }
}
