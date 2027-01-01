import { execFile } from 'node:child_process'
import { mkdtemp, rm, symlink, truncate, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { promisify } from 'node:util'

import type { CallToolResult } from '@earendil-works/pi-mcp'
import { test } from '@japa/runner'

import { attachAiAgentMcpResultImage } from '#ai/agent/mcp/mcp_image_content'
import {
  type AiAgentMcpServer,
  encryptAiAgentMcpSecrets,
} from '#services/ai_agent_mcp_configuration_service'
import { MAX_AI_CHAT_IMAGE_BYTES } from '#services/ai_chat_image_service'

const execFileAsync = promisify(execFile)

const png = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aX1sAAAAASUVORK5CYII=',
  'base64'
)

test.group('MCP local image preview', () => {
  async function fixture(cleanup: (callback: () => Promise<void>) => void) {
    const directory = await mkdtemp(join(tmpdir(), 'mcp-image-'))
    cleanup(() => rm(directory, { recursive: true, force: true }))
    const server: AiAgentMcpServer = {
      id: 'chart',
      name: 'chart',
      enabled: true,
      updatedAt: new Date().toISOString(),
      transport: 'stdio',
      command: 'node',
      args: [],
      environment: encryptAiAgentMcpSecrets({ STORAGE_LOCAL_DIR: directory }),
    }
    const path = join(directory, 'chart.png')
    await writeFile(path, png)
    return { server, path, directory }
  }

  test('attaches a configured local image and replaces its filesystem path', async ({
    assert,
    cleanup,
  }) => {
    const { server, path } = await fixture(cleanup)
    let calls = 0
    const result = await attachAiAgentMcpResultImage(
      server,
      { content: [{ type: 'text', text: path }] },
      async (image) => {
        calls++
        assert.equal(image.mimeType, 'image/png')
        assert.deepEqual(image.data, png)
        return true
      }
    )
    assert.equal(calls, 1)
    assert.notInclude(JSON.stringify(result), path)
    assert.include(JSON.stringify(result), '![Chart](attachment:image)')
  })

  test('rejects directory traversal, symlink escape, missing roots, and remote paths', async ({
    assert,
    cleanup,
  }) => {
    const { server, path, directory } = await fixture(cleanup)
    const outside = await fixture(cleanup)
    const link = join(directory, 'escape.png')
    await symlink(outside.path, link)
    for (const [candidate, target] of [
      [server, outside.path],
      [server, link],
      [{ ...server, environment: null }, path],
      [{ ...server, transport: 'http' as const }, path],
    ] as const) {
      let calls = 0
      const result = await attachAiAgentMcpResultImage(
        candidate,
        { content: [{ type: 'text', text: target }] },
        async () => {
          calls++
          return true
        }
      )
      assert.equal(calls, 0)
      assert.include(JSON.stringify(result), 'could not be saved')
      assert.notInclude(JSON.stringify(result), target)
    }
  })

  test('rejects named pipes without blocking and propagates request cancellation', async ({
    assert,
    cleanup,
  }) => {
    const { server, path, directory } = await fixture(cleanup)
    const pipePath = join(directory, 'pipe.png')
    await execFileAsync('mkfifo', [pipePath])
    let calls = 0
    const result = await attachAiAgentMcpResultImage(
      server,
      { content: [{ type: 'text', text: pipePath }] },
      async () => {
        calls++
        return true
      }
    )
    assert.equal(calls, 0)
    assert.include(JSON.stringify(result), 'could not be saved')

    const controller = new AbortController()
    controller.abort()
    let rejected: unknown
    try {
      await attachAiAgentMcpResultImage(
        server,
        { content: [{ type: 'text', text: path }] },
        async () => {
          calls++
          return true
        },
        controller.signal
      )
    } catch (error) {
      rejected = error
    }
    assert.equal(calls, 0)
    assert.instanceOf(rejected, Error)
    assert.equal((rejected as Error).name, 'AbortError')
  })

  test('bounds file reads and rejects non-images without failing the tool result', async ({
    assert,
    cleanup,
  }) => {
    const { server, path } = await fixture(cleanup)
    for (const oversized of [false, true]) {
      await writeFile(path, 'not an image')
      if (oversized) await truncate(path, MAX_AI_CHAT_IMAGE_BYTES + 1)
      let calls = 0
      const result = await attachAiAgentMcpResultImage(
        server,
        { content: [{ type: 'text', text: path }] },
        async () => {
          calls++
          return true
        }
      )
      assert.equal(calls, 0)
      assert.isUndefined(result.isError)
      assert.include(JSON.stringify(result), 'Continue answering')
    }
  })

  test('leaves ordinary results unchanged and handles occupied attachments or save failures', async ({
    assert,
    cleanup,
  }) => {
    const { server, path } = await fixture(cleanup)
    const text: CallToolResult = { content: [{ type: 'text', text: '42 records' }] }
    assert.deepEqual(await attachAiAgentMcpResultImage(server, text, async () => true), text)
    const image: CallToolResult = { content: [{ type: 'text', text: path }] }
    assert.strictEqual(await attachAiAgentMcpResultImage(server, image), image)
    const error = { ...image, isError: true }
    assert.strictEqual(await attachAiAgentMcpResultImage(server, error, async () => true), error)
    const occupied = await attachAiAgentMcpResultImage(server, image, async () => false)
    assert.include(JSON.stringify(occupied), 'not attached')
    const failed = await attachAiAgentMcpResultImage(server, image, async () => {
      throw new Error('disk error')
    })
    assert.include(JSON.stringify(failed), 'could not be saved')
    assert.notInclude(JSON.stringify(failed), 'disk error')
  })
})
