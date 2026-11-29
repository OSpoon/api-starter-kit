import { randomUUID } from 'node:crypto'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

import { getPiAgentPath } from '#ai/agent/pi/paths'

function outputDirectory(conversationId: number) {
  return getPiAgentPath('mcp', 'outputs', String(conversationId))
}

export async function saveAiAgentMcpOutput(
  conversationId: number,
  data: string | Uint8Array,
  extension: string
) {
  const outputId = randomUUID()
  const safeExtension = /^\.[A-Za-z0-9]{1,8}$/.test(extension) ? extension : '.bin'
  const directory = outputDirectory(conversationId)
  await mkdir(directory, { recursive: true, mode: 0o700 })
  await writeFile(join(directory, `${outputId}${safeExtension}`), data, {
    flag: 'wx',
    mode: 0o600,
  })
  return `mcp-output://${outputId}${safeExtension}`
}

export async function readAiAgentMcpOutput(conversationId: number, outputId: string) {
  const match = /^mcp-output:\/\/([0-9a-f-]{36})(\.[a-z0-9]{1,8})?$/i.exec(outputId)
  if (!match) throw new Error('MCP 输出引用无效')
  const [, id, extension = '.bin'] = match
  return {
    data: await readFile(join(outputDirectory(conversationId), `${id}${extension}`)),
    extension,
  }
}
