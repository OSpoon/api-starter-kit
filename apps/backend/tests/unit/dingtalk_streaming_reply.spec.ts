import { test } from '@japa/runner'

import type { NormalizedInboundMessage, OutboundMessage } from '#channels/channel_types'
import { DingTalkBotAdapter } from '#channels/dingtalk/dingtalk_bot_adapter'

const confirmation: OutboundMessage = {
  kind: 'confirmation',
  title: '确认调用工具',
  description: '请确认是否执行以下操作。',
  confirmationId: '42',
  confirmLabel: '确认执行',
  cancelLabel: '取消',
}

const robotMessage = {
  conversationId: 'conversation-1',
  conversationType: '1',
  senderStaffId: 'user-1',
  senderId: 'user-1',
  sessionWebhook: 'https://93.184.216.34/reply',
}

const normalizedMessage: NormalizedInboundMessage = {
  channel: 'dingtalk',
  conversationType: 'direct',
  externalTenantId: 'tenant-1',
  externalUserId: 'user-1',
  conversationKey: 'conversation-1',
  messageId: 'message-1',
  messageType: 'text',
  content: '查询最新日志',
  receivedAt: new Date(),
}

type AdapterInternals = {
  client: {
    getAccessToken: () => Promise<string>
    socketCallBackResponse: (...args: unknown[]) => void
  }
  conversations: Map<
    string,
    { message: { sessionWebhook: string }; externalTenantId: string; expiresAt: number }
  >
  pinnedRequest: (
    url: string,
    options?: { method?: string; headers?: Record<string, string | number>; body?: string | Buffer }
  ) => Promise<{ statusCode: number; headers: Record<string, unknown>; body: Buffer }>
  handleStreamingReply: (
    message: typeof robotMessage,
    normalized: NormalizedInboundMessage
  ) => Promise<OutboundMessage | void>
  handleCardEvent: (event: {
    data: string
    headers: { messageId: string; eventCorpId: string }
  }) => Promise<void>
  deliverConfirmationCard: (
    message: typeof robotMessage,
    externalTenantId: string,
    conversationKey: string,
    confirmation: Extract<OutboundMessage, { kind: 'confirmation' }>
  ) => Promise<void>
  markMessageHandled: (messageId: string) => boolean
  cacheConversation: (
    conversationKey: string,
    entry: { message: { sessionWebhook: string }; externalTenantId: string; expiresAt: number }
  ) => void
}

function internals(adapter: DingTalkBotAdapter) {
  return adapter as unknown as AdapterInternals
}

function createAdapter(
  onMessageStream: NonNullable<
    ConstructorParameters<typeof DingTalkBotAdapter>[0]['onMessageStream']
  >,
  extra?: Partial<ConstructorParameters<typeof DingTalkBotAdapter>[0]>
) {
  return new DingTalkBotAdapter({
    clientId: 'test-client',
    clientSecret: 'test-secret',
    streamingCardTemplateId: 'stream-template',
    cardTemplateId: 'confirm-template',
    onMessage: async () => undefined,
    onMessageStream,
    onTemplateCardEvent: async () => ({ kind: 'text', content: '确认后的独立结果' }),
    ...extra,
  })
}

test.group('DingTalk streaming reply', () => {
  test('updates the typing card with the generated preamble and sends the result separately', async ({
    assert,
  }) => {
    const originalFetch = globalThis.fetch
    const requests: Array<{ url: string; init?: RequestInit }> = []
    globalThis.fetch = async (input, init) => {
      requests.push({ url: String(input), init })
      return new Response('{"success":true}', { status: 200 })
    }

    try {
      const adapter = createAdapter(async (_message, emit) => {
        await emit('我来帮您查询最新日志。')
        await new Promise((resolve) => setTimeout(resolve, 270))
        return confirmation
      })
      const state = internals(adapter)
      state.client = {
        getAccessToken: async () => 'test-token',
        socketCallBackResponse: () => undefined,
      }
      state.pinnedRequest = async (url, init) => {
        requests.push({
          url,
          init: {
            method: init?.method,
            body: typeof init?.body === 'string' ? init.body : undefined,
          },
        })
        return { statusCode: 200, headers: {}, body: Buffer.from('{"success":true}') }
      }

      const reply = await state.handleStreamingReply(robotMessage, normalizedMessage)
      assert.deepEqual(reply, confirmation)
      assert.lengthOf(requests, 3)
      assert.include(requests[0]?.url, '/v1.0/card/instances/createAndDeliver')
      const initialCard = JSON.parse(String(requests[0]?.init?.body)) as {
        cardData: { cardParamMap: { content: string } }
      }
      assert.equal(initialCard.cardData.cardParamMap.content, '正在输入……')
      assert.equal(requests[1]?.init?.method, 'PUT')
      const streamedCard = JSON.parse(String(requests[1]?.init?.body)) as {
        cardData: { cardParamMap: { content: string } }
      }
      assert.equal(streamedCard.cardData.cardParamMap.content, '我来帮您查询最新日志。')

      state.conversations.set('conversation-1', {
        message: { sessionWebhook: 'https://93.184.216.34/reply' },
        externalTenantId: 'tenant-1',
        expiresAt: Date.now() + 60_000,
      })
      await state.handleCardEvent({
        data: JSON.stringify({
          conversationId: 'conversation-1',
          senderStaffId: 'user-1',
          content: JSON.stringify({
            cardPrivateData: {
              params: {
                actionKey: 'confirm:42',
                taskId: '42',
                conversationKey: 'spoofed-conv',
                externalUserId: 'spoofed-user',
              },
            },
          }),
        }),
        headers: { messageId: 'callback-1', eventCorpId: 'tenant-1' },
      })

      assert.lengthOf(requests, 4)
      assert.equal(requests[3]?.url, 'https://93.184.216.34/reply')
      assert.lengthOf(
        requests.filter(({ url }) => url.includes('/v1.0/card/instances')),
        3
      )
      const resultReply = JSON.parse(String(requests[3]?.init?.body)) as {
        markdown: { text: string }
      }
      assert.equal(resultReply.markdown.text, '确认后的独立结果')
    } finally {
      globalThis.fetch = originalFetch
    }
  })

  test('disables forwarding on confirmation cards', async ({ assert }) => {
    const originalFetch = globalThis.fetch
    let capturedBody: { imRobotOpenSpaceModel?: { supportForward: boolean } } | undefined
    globalThis.fetch = async (_input, init) => {
      capturedBody = JSON.parse(String(init?.body)) as {
        imRobotOpenSpaceModel?: { supportForward: boolean }
      }
      return new Response('{"success":true}', { status: 200 })
    }

    try {
      const adapter = createAdapter(async () => undefined)
      const state = internals(adapter)
      state.client = {
        getAccessToken: async () => 'test-token',
        socketCallBackResponse: () => undefined,
      }

      await state.deliverConfirmationCard(robotMessage, 'tenant-1', 'conversation-1', confirmation)
      assert.deepEqual(capturedBody?.imRobotOpenSpaceModel, { supportForward: false })
    } finally {
      globalThis.fetch = originalFetch
    }
  })

  test('ignores spoofed cardPrivateData identity and uses trusted DingTalk envelope fields', async ({
    assert,
  }) => {
    const capturedEvents: Array<{ externalUserId: string; conversationKey: string }> = []
    const adapter = createAdapter(async () => undefined, {
      onTemplateCardEvent: async (input) => {
        capturedEvents.push({
          externalUserId: input.externalUserId,
          conversationKey: input.conversationKey,
        })
        return undefined
      },
    })
    const state = internals(adapter)
    state.client = {
      getAccessToken: async () => 'test-token',
      socketCallBackResponse: () => undefined,
    }

    await state.handleCardEvent({
      data: JSON.stringify({
        content: JSON.stringify({
          cardPrivateData: {
            params: {
              actionKey: 'confirm:42',
              taskId: '42',
              conversationKey: 'spoofed-conv',
              externalUserId: 'admin-user',
            },
          },
        }),
      }),
      headers: { messageId: 'callback-no-envelope', eventCorpId: 'tenant-1' },
    })
    assert.lengthOf(capturedEvents, 0)

    await state.handleCardEvent({
      data: JSON.stringify({
        openSpaceId: 'dtv1.card//IM_ROBOT.real-conv',
        userId: 'real-user',
        content: JSON.stringify({
          cardPrivateData: {
            params: {
              actionKey: 'confirm:42',
              taskId: '42',
              conversationKey: 'spoofed-conv',
              externalUserId: 'admin-user',
            },
          },
        }),
      }),
      headers: { messageId: 'callback-real-envelope', eventCorpId: 'tenant-1' },
    })
    assert.deepEqual(capturedEvents, [
      { externalUserId: 'real-user', conversationKey: 'real-conv' },
    ])
  })

  test('updates the streaming card with a safe error message when onMessageStream throws', async ({
    assert,
  }) => {
    const originalFetch = globalThis.fetch
    const requests: Array<{ url: string; init?: RequestInit }> = []
    globalThis.fetch = async (input, init) => {
      requests.push({ url: String(input), init })
      return new Response('{"success":true}', { status: 200 })
    }

    try {
      const adapter = createAdapter(async () => {
        throw new Error('upstream crashed')
      })
      const state = internals(adapter)
      state.client = {
        getAccessToken: async () => 'test-token',
        socketCallBackResponse: () => undefined,
      }

      const reply = await state.handleStreamingReply(robotMessage, normalizedMessage)
      assert.isUndefined(reply)
      assert.lengthOf(requests, 2)
      const finalCard = JSON.parse(String(requests[1]?.init?.body)) as {
        cardData: { cardParamMap: { content: string } }
      }
      assert.equal(finalCard.cardData.cardParamMap.content, '本次请求处理失败，请稍后重试。')
    } finally {
      globalThis.fetch = originalFetch
    }
  })

  test('deduplicates inbound message IDs and caps cached conversations', ({ assert }) => {
    const adapter = createAdapter(async () => undefined)
    const state = internals(adapter)

    assert.isTrue(state.markMessageHandled('msg-1'))
    assert.isFalse(state.markMessageHandled('msg-1'))

    state.cacheConversation('expired', {
      message: { sessionWebhook: 'https://93.184.216.34/reply' },
      externalTenantId: 'tenant-1',
      expiresAt: Date.now() - 1000,
    })
    state.cacheConversation('fresh', {
      message: { sessionWebhook: 'https://93.184.216.34/reply' },
      externalTenantId: 'tenant-1',
      expiresAt: Date.now() + 60_000,
    })
    assert.isFalse(state.conversations.has('expired'))
    assert.isTrue(state.conversations.has('fresh'))
  })
})
