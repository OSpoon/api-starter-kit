import { test } from '@japa/runner'

import { WecomBotAdapter } from '#channels/wecom/wecom_bot_adapter'
import { OutboundUrlError } from '#security/outbound_url_guard'
import {
  AiChatImageValidationError,
  MAX_AI_CHAT_IMAGE_BYTES,
} from '#services/ai_chat_image_service'

test.group('WeCom bot adapter hardening', () => {
  test('deduplicates repeated inbound message IDs', ({ assert }) => {
    const adapter = new WecomBotAdapter({
      botId: 'bot-1',
      secret: 'secret-1',
      onMessage: async () => undefined,
    })
    const internals = adapter as unknown as {
      markMessageHandled: (messageId: string) => boolean
      handledMessageIds: Map<string, number>
    }
    assert.isTrue(internals.markMessageHandled('wecom-msg-1'))
    assert.isFalse(internals.markMessageHandled('wecom-msg-1'))
    assert.equal(internals.handledMessageIds.size, 1)
  })

  test('rejects oversized downloaded images', async ({ assert }) => {
    const adapter = new WecomBotAdapter({
      botId: 'bot-1',
      secret: 'secret-1',
      onMessage: async () => undefined,
    })
    const internals = adapter as unknown as {
      client: { downloadFile: (url: string, aeskey?: string) => Promise<{ buffer: Buffer }> }
      downloadImageWithLimits: (url: string, aeskey?: string) => Promise<Buffer>
    }
    internals.client = {
      downloadFile: async () => ({ buffer: Buffer.alloc(MAX_AI_CHAT_IMAGE_BYTES + 1) }),
    }
    await assert.rejects(
      () => internals.downloadImageWithLimits('https://93.184.216.34/big.png'),
      AiChatImageValidationError
    )
  })

  test('rejects disallowed SSRF URLs before invoking WeCom downloadFile', async ({ assert }) => {
    const adapter = new WecomBotAdapter({
      botId: 'bot-1',
      secret: 'secret-1',
      onMessage: async () => undefined,
    })
    let called = false
    const internals = adapter as unknown as {
      client: { downloadFile: (url: string, aeskey?: string) => Promise<{ buffer: Buffer }> }
      downloadImageWithLimits: (url: string, aeskey?: string) => Promise<Buffer>
    }
    internals.client = {
      downloadFile: async () => {
        called = true
        return { buffer: Buffer.from('x') }
      },
    }
    for (const url of [
      'http://93.184.216.34/img.png',
      'https://127.0.0.1/img.png',
      'https://169.254.169.254/latest/meta-data',
      'https://[fd00:0ec2::254]/latest/meta-data',
    ]) {
      await assert.rejects(() => internals.downloadImageWithLimits(url), OutboundUrlError)
    }
    assert.isFalse(called)
  })

  test('sends safe fallback text when handleVoice throws', async ({ assert }) => {
    const sent: Array<{ content: string }> = []
    const adapter = new WecomBotAdapter({
      botId: 'bot-1',
      secret: 'secret-1',
      onMessage: async () => {
        throw new Error('boom')
      },
    })
    adapter.send = async (_target, msg) => {
      if (msg.kind === 'text') sent.push({ content: msg.content })
    }
    const internals = adapter as unknown as { handleVoice: (frame: unknown) => Promise<void> }
    await internals.handleVoice({
      body: {
        msgid: 'voice-1',
        from: { userid: 'user-1' },
        voice: { content: 'hello' },
      },
    })
    assert.deepEqual(sent, [{ content: '语音消息处理失败，请稍后重试。' }])
  })
})
