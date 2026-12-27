import { constants } from 'node:fs'
import { open, readdir } from 'node:fs/promises'
import { join } from 'node:path'

import { logRoot, type logServices } from '#config/logger'

const filename = /^backend\.\d{4}-\d{2}-\d{2}\.\d+\.log$/
const names = ['raw', 'trace', 'debug', 'info', 'warn', 'error', 'fatal']
function levelOf(line: string) {
  try {
    const { level } = JSON.parse(line)
    return names[level / 10] ?? 'raw'
  } catch {
    return 'raw'
  }
}

const pageBytes = 256 * 1024

export async function readLogHistory(
  service: (typeof logServices)[number],
  cursor?: string,
  keyword = '',
  levels?: string
) {
  const search = keyword.toLowerCase()
  const allowed = levels?.split(',')
  const items: string[] = []
  const directory = join(logRoot, service)
  const empty = { items: [] as string[], meta: { nextCursor: null } }
  try {
    const entries = await readdir(directory)
    const files = entries
      .filter((file) => filename.test(file))
      .sort((a, b) => b.localeCompare(a, 'en', { numeric: true }))
    const [name, offset] = cursor?.split(':') ?? []
    let index = name ? files.indexOf(name) : 0
    if (index < 0) return empty
    let limit = offset ? Number(offset) : undefined
    for (let window = 0; window < 4 && items.length < 500; window++) {
      const file = files[index]
      if (!file) break
      const handle = await open(join(directory, file), constants.O_RDONLY | constants.O_NOFOLLOW)
      try {
        const { size } = await handle.stat()
        const end = Math.min(limit ?? size, size)
        const start = Math.max(0, end - pageBytes)
        const buffer = Buffer.alloc(end - start)
        const { bytesRead } = await handle.read(buffer, 0, buffer.length, start)
        const bytes = buffer.subarray(0, bytesRead)

        let position = bytes.lastIndexOf(10)
        // Only return complete lines. Skip a record larger than the read window.
        while (position > 0 && items.length < 500) {
          const previous = bytes.lastIndexOf(10, position - 1)
          if (previous < 0 && start > 0) break
          const line = bytes.toString('utf8', previous + 1, position)
          if (
            (!search || line.toLowerCase().includes(search)) &&
            (!allowed || allowed.includes(levelOf(line)))
          )
            items.push(line)
          position = previous
        }
        const before = start + position + 1
        limit = before > 0 && before < end ? before : start || undefined
        if (limit === undefined) index++
      } finally {
        await handle.close()
      }
    }
    const nextCursor = files[index] ? files[index] + (limit ? ':' + limit : '') : null
    return { items: items.reverse(), meta: { nextCursor } }
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return empty
    throw error
  }
}
