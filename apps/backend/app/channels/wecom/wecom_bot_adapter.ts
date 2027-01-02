import logger from '@adonisjs/core/services/logger'
import AiBot, {
  generateReqId,
  type SendMarkdownMsgBody,
  type SendTemplateCardMsgBody,
  type TemplateCard,
  type WSClientOptions,
  type WsFrame,
} from '@wecom/aibot-node-sdk'

import type {
  ChannelAdapter,
  ChannelCardActionEvent,
  ChannelTarget,
  NormalizedInboundMessage,
  OutboundMessage,
} from '#channels/channel_types'
import { LatestContentStream } from '#channels/latest_content_stream'
import { assertOutboundUrlAllowed } from '#security/outbound_url_guard'
import {
  AiChatImageValidationError,
  getAiChatImageValidationMessage,
  MAX_AI_CHAT_IMAGE_BYTES,
} from '#services/ai_chat_image_service'

export interface WecomBotAdapterOptions {
  botId: string
  secret: string
  wsUrl?: string
  onMessage: (message: NormalizedInboundMessage) => Promise<OutboundMessage | void>
  onMessageStream?: (
    message: NormalizedInboundMessage,
    emit: (content: string) => Promise<void>
  ) => Promise<OutboundMessage | void>
  onTemplateCardEvent?: (input: ChannelCardActionEvent) => Promise<OutboundMessage | void>
  logger?: WSClientOptions['logger']
}

export function createWecomConfirmationCard(
  message: Extract<OutboundMessage, { kind: 'confirmation' }>
): TemplateCard {
  const changes = message.changes ?? []
  const details: NonNullable<TemplateCard['horizontal_content_list']> = []
  if (message.targetLabel) {
    details.push({ keyname: '操作对象', value: message.targetLabel.slice(0, 26) })
  }

  const maximumChanges = Math.max(0, 6 - details.length - Number(Boolean(message.impactLabel)))
  const needsOverflowRow = changes.length > maximumChanges
  const visibleChangeCount = needsOverflowRow ? Math.max(0, maximumChanges - 1) : changes.length
  details.push(
    ...changes.slice(0, visibleChangeCount).map(({ label, value }) => ({
      keyname: label.slice(0, 8),
      value: value.slice(0, 26),
    }))
  )
  if (needsOverflowRow && maximumChanges > 0) {
    details.push({
      keyname: '更多',
      value: `另有 ${changes.length - visibleChangeCount} 项变更`,
    })
  }
  if (message.impactLabel) {
    details.push({ keyname: '影响提示', value: message.impactLabel.slice(0, 26) })
  }

  return {
    card_type: 'button_interaction',
    main_title: { title: message.title },
    sub_title_text: message.description,
    ...(details.length ? { horizontal_content_list: details } : {}),
    task_id: message.confirmationId,
    button_list: [
      { text: message.confirmLabel, key: `confirm:${message.confirmationId}`, style: 1 },
      { text: message.cancelLabel, key: `cancel:${message.confirmationId}`, style: 2 },
    ],
  }
}

/**
 * Enterprise WeCom intelligent-bot WebSocket adapter.
 *
 * This class deliberately stops at channel normalization. The callback is
 * responsible for resolving the bound system user and invoking the shared AI
 * assistant service.
 */
export class WecomBotAdapter implements ChannelAdapter {
  private static readonly MAX_HANDLED_MESSAGE_IDS = 10_000
  private static readonly HANDLED_MESSAGE_TTL_MS = 10 * 60 * 1000
  private static readonly IMAGE_DOWNLOAD_TIMEOUT_MS = 15_000

  readonly channel = 'wecom' as const
  readonly identityScopeId: string
  private readonly log = logger.child({ channel: this.channel })
  private readonly sdkLog = this.log.child({ component: 'wecom_sdk' })
  private readonly client: InstanceType<typeof AiBot.WSClient>
  private readonly logger: NonNullable<WSClientOptions['logger']>
  private readonly handledMessageIds = new Map<string, number>()
  private started = false
  private rejectStartup: ((error: Error) => void) | null = null

  constructor(private readonly options: WecomBotAdapterOptions) {
    this.identityScopeId = options.botId
    this.logger = options.logger ?? {
      debug: () => undefined,
      info: (message) => this.sdkLog.info(message),
      warn: (message) => this.sdkLog.warn(message),
      error: (message) => this.sdkLog.error(message),
    }
    this.client = new AiBot.WSClient({
      botId: options.botId,
      secret: options.secret,
      wsUrl: options.wsUrl,
      maxReconnectAttempts: -1,
      logger: this.logger,
    })

    this.client.on('message.text', (frame) => {
      void this.handleText(frame).catch((error) =>
        this.logHandlerError(error, {
          eventType: 'message.text',
          messageId: frame.body?.msgid ?? null,
          conversationKey: frame.body?.chatid ?? frame.body?.from?.userid ?? null,
        })
      )
    })
    this.client.on('message.image', (frame) => {
      void this.handleImage(frame).catch((error) =>
        this.logHandlerError(error, {
          eventType: 'message.image',
          messageId: frame.body?.msgid ?? null,
          conversationKey: frame.body?.chatid ?? frame.body?.from?.userid ?? null,
        })
      )
    })
    this.client.on('message.mixed', (frame) => {
      void this.handleMixed(frame).catch((error) =>
        this.logHandlerError(error, {
          eventType: 'message.mixed',
          messageId: frame.body?.msgid ?? null,
          conversationKey: frame.body?.chatid ?? frame.body?.from?.userid ?? null,
        })
      )
    })
    this.client.on('message.voice', (frame) => {
      void this.handleVoice(frame).catch((error) =>
        this.logHandlerError(error, {
          eventType: 'message.voice',
          messageId: frame.body?.msgid ?? null,
          conversationKey: frame.body?.chatid ?? frame.body?.from?.userid ?? null,
        })
      )
    })
    this.client.on('event.template_card_event', (frame) => {
      void this.handleTemplateCardEvent(frame).catch((error) =>
        this.logHandlerError(error, {
          eventType: 'event.template_card_event',
          messageId: frame.body?.msgid ?? null,
          conversationKey: frame.body?.chatid ?? frame.body?.from?.userid ?? null,
        })
      )
    })
  }

  async start() {
    if (this.started) return
    this.started = true

    await new Promise<void>((resolve, reject) => {
      let settled = false
      const timeout = setTimeout(() => {
        finish(new Error('WebSocket authentication timed out'))
      }, 15_000)
      const finish = (error?: Error) => {
        if (settled) return
        settled = true
        clearTimeout(timeout)
        this.client.off('authenticated', onAuthenticated)
        this.client.off('error', onError)
        if (this.rejectStartup === cancel) this.rejectStartup = null
        if (error) reject(error)
        else resolve()
      }
      const onAuthenticated = () => {
        this.log.info('WeCom WebSocket authenticated')
        finish()
      }
      const onError = (error: Error) => finish(error)
      const cancel = (error: Error) => finish(error)

      this.rejectStartup = cancel
      this.client.once('authenticated', onAuthenticated)
      this.client.once('error', onError)
      this.client.connect()
    }).catch((error) => {
      this.started = false
      this.client.disconnect()
      throw error
    })
  }

  async stop() {
    if (!this.started) return
    this.started = false
    this.rejectStartup?.(new Error('WebSocket startup cancelled'))
    this.rejectStartup = null
    this.handledMessageIds.clear()
    this.client.disconnect()
  }

  async send(target: ChannelTarget, message: OutboundMessage) {
    if (target.channel !== this.channel) {
      throw new Error(`Unsupported channel target: ${target.channel}`)
    }

    if (message.kind === 'text') {
      const body: SendMarkdownMsgBody = {
        msgtype: 'markdown',
        markdown: { content: message.content },
      }
      await this.client.sendMessage(target.conversationKey, body)
      return
    }

    await this.client.sendMessage(target.conversationKey, {
      msgtype: 'template_card',
      template_card: this.toTemplateCard(message),
    } satisfies SendTemplateCardMsgBody)
  }

  private toTemplateCard(
    message: Extract<OutboundMessage, { kind: 'confirmation' }>
  ): TemplateCard {
    return createWecomConfirmationCard(message)
  }

  private async handleText(frame: WsFrame) {
    const body = frame.body
    if (!body?.from?.userid || !body.text?.content) return
    if (body.msgid && !this.markMessageHandled(body.msgid)) return

    await this.handleNormalizedMessage(
      frame,
      this.normalizeMessage(frame, 'text', body.text.content)
    )
  }

  private async handleImage(frame: WsFrame) {
    const body = frame.body
    if (!body?.from?.userid) return
    if (body.msgid && !this.markMessageHandled(body.msgid)) return
    const image = body.image
    if (typeof image?.url !== 'string' || !image.url) {
      await this.sendImageError(
        frame,
        new Error('WeCom image message has no media URL'),
        '未能读取图片，请重新发送。'
      )
      return
    }

    try {
      const buffer = await this.downloadImageWithLimits(image.url, image.aeskey)
      await this.handleNormalizedMessage(frame, this.normalizeMessage(frame, 'image', '', buffer))
    } catch (error) {
      this.log.warn(
        { messageId: body.msgid ?? null, conversationKey: body.chatid ?? body.from.userid },
        'WeCom image download failed'
      )
      await this.sendImageError(frame, error)
    }
  }

  private async handleMixed(frame: WsFrame) {
    const body = frame.body
    if (!body?.from?.userid) return
    if (body.msgid && !this.markMessageHandled(body.msgid)) return
    const mixed = body.mixed as { msg_item?: unknown[] } | undefined
    const items = Array.isArray(mixed?.msg_item) ? mixed.msg_item : []
    const textParts: string[] = []
    const images: Array<{ url: string; aeskey?: string }> = []
    let hasImage = false
    for (const value of items) {
      if (!value || typeof value !== 'object') continue
      const item = value as Record<string, unknown>
      if (item.msgtype === 'text') {
        const text = (item.text as { content?: unknown } | undefined)?.content
        if (typeof text === 'string' && text.trim()) textParts.push(text.trim())
      }
      if (item.msgtype === 'image') {
        hasImage = true
        const image = item.image as { url?: unknown; aeskey?: unknown } | undefined
        if (typeof image?.url === 'string' && image.url) {
          images.push({
            url: image.url,
            ...(typeof image.aeskey === 'string' ? { aeskey: image.aeskey } : {}),
          })
        }
      }
    }
    if (images.length > 1) {
      await this.sendImageError(
        frame,
        new Error('Only one image is supported per message'),
        '目前每条消息只支持一张图片，请拆开发送。'
      )
      return
    }
    if (!images.length) {
      if (hasImage || !textParts.length) {
        await this.sendImageError(
          frame,
          new Error('WeCom mixed message has no usable image or text'),
          hasImage ? '未能读取图片，请重新发送。' : '没有收到可处理的消息内容。'
        )
        return
      }
      await this.handleNormalizedMessage(
        frame,
        this.normalizeMessage(frame, 'text', textParts.join('\n'))
      )
      return
    }

    try {
      const buffer = await this.downloadImageWithLimits(images[0].url, images[0].aeskey)
      await this.handleNormalizedMessage(
        frame,
        this.normalizeMessage(frame, 'image', textParts.join('\n'), buffer)
      )
    } catch (error) {
      this.log.warn(
        { messageId: body.msgid ?? null, conversationKey: body.chatid ?? body.from.userid },
        'WeCom mixed-message image download failed'
      )
      await this.sendImageError(frame, error)
    }
  }

  private normalizeMessage(
    frame: WsFrame,
    messageType: NormalizedInboundMessage['messageType'],
    content: string,
    imageData?: Buffer
  ): NormalizedInboundMessage {
    const body = frame.body!
    const externalUserId = body.from.userid
    return {
      channel: this.channel,
      conversationType: body.chatid ? 'group' : 'direct',
      externalTenantId: this.identityScopeId,
      externalUserId,
      conversationKey: body.chatid ?? externalUserId,
      messageId: body.msgid,
      messageType,
      content,
      ...(imageData ? { imageData } : {}),
      receivedAt: new Date(),
      raw: frame,
    }
  }

  private async handleNormalizedMessage(frame: WsFrame, message: NormalizedInboundMessage) {
    try {
      if (this.options.onMessageStream) {
        await this.handleStreamingReply(frame, message)
        return
      }
      const reply = await this.options.onMessage(message)
      if (!reply) return
      if (reply.kind === 'confirmation') {
        await this.client.replyTemplateCard(frame, this.toTemplateCard(reply))
        return
      }
      await this.send(
        {
          channel: this.channel,
          externalTenantId: this.identityScopeId,
          conversationKey: message.conversationKey,
        },
        reply
      )
    } catch (error) {
      this.logHandlerError(error, {
        operation: 'handle_inbound_message',
        messageId: message.messageId,
        conversationKey: message.conversationKey,
      })
      await this.send(
        {
          channel: this.channel,
          externalTenantId: this.identityScopeId,
          conversationKey: message.conversationKey,
        },
        { kind: 'text', content: '本次请求处理失败，请稍后重试。' }
      )
    }
  }

  private async sendImageError(frame: WsFrame, error: unknown, fallbackContent?: string) {
    const body = frame.body
    const userId = body?.from?.userid
    if (!userId) return
    await this.send(
      {
        channel: this.channel,
        externalTenantId: this.identityScopeId,
        conversationKey: body.chatid ?? userId,
      },
      {
        kind: 'text',
        content:
          getAiChatImageValidationMessage(error) ??
          fallbackContent ??
          '图片获取失败，请重新发送或稍后重试。',
      }
    )
  }

  private async handleStreamingReply(frame: WsFrame, message: NormalizedInboundMessage) {
    const streamId = this.createStreamId()
    const initialContent = '正在输入……'
    const stream = new LatestContentStream(initialContent, async (content) => {
      await this.client.replyStream(frame, streamId, content, false)
    })
    await this.client.replyStream(frame, streamId, initialContent, false)

    try {
      const reply = await this.options.onMessageStream!(message, async (content) => {
        stream.publish(content)
      })
      const updateError = await stream.finish()
      if (updateError) {
        this.logHandlerError(updateError, {
          operation: 'finish_text_stream',
          messageId: message.messageId,
          conversationKey: message.conversationKey,
        })
        await this.sendFallbackReply(message, reply)
        return
      }
      const latestContent = stream.latest
      this.log.info(
        {
          kind: reply?.kind ?? 'none',
          conversationKey: message.conversationKey,
        },
        'WeCom stream handler completed'
      )
      if (reply?.kind === 'confirmation') {
        this.log.info(
          {
            confirmationId: reply.confirmationId,
            conversationKey: message.conversationKey,
          },
          'WeCom confirmation card prepared'
        )
        await this.sendConfirmationCard(
          frame,
          streamId,
          message.conversationKey,
          latestContent || '请在下方确认卡片中确认操作。',
          reply
        )
        return
      }
      await this.client.replyStream(
        frame,
        streamId,
        reply?.kind === 'text' ? reply.content : latestContent,
        true
      )
    } catch (error) {
      this.logHandlerError(error, {
        operation: 'handle_streaming_reply',
        messageId: message.messageId,
        conversationKey: message.conversationKey,
      })
      await stream.finish()
      await this.sendFallbackReply(message, {
        kind: 'text',
        content: '本次请求处理失败，请稍后重试。',
      })
    }
  }

  private async sendFallbackReply(
    message: NormalizedInboundMessage,
    reply: OutboundMessage | void
  ) {
    if (reply) {
      await this.send(
        {
          channel: this.channel,
          externalTenantId: message.externalTenantId,
          conversationKey: message.conversationKey,
        },
        reply
      )
      return
    }
    await this.send(
      {
        channel: this.channel,
        externalTenantId: message.externalTenantId,
        conversationKey: message.conversationKey,
      },
      { kind: 'text', content: '本次请求处理失败，请稍后重试。' }
    )
  }

  private async sendConfirmationCard(
    frame: WsFrame,
    streamId: string,
    conversationKey: string,
    content: string,
    message: Extract<OutboundMessage, { kind: 'confirmation' }>
  ) {
    this.log.info(
      { confirmationId: message.confirmationId, conversationKey, streamId },
      'Sending WeCom confirmation card'
    )
    try {
      // Finish the text stream first. Some WeCom clients acknowledge a
      // template card embedded in the final stream frame but do not render it.
      await this.client.replyStream(frame, streamId, content, true)
      await this.client.replyTemplateCard(frame, this.toTemplateCard(message))
      this.log.info(
        { confirmationId: message.confirmationId, conversationKey },
        'WeCom confirmation card sent as a separate reply'
      )
    } catch (error) {
      this.log.warn(
        { confirmationId: message.confirmationId, conversationKey },
        'WeCom confirmation card stream send failed; trying a proactive reply'
      )
      this.logHandlerError(error, {
        operation: 'send_confirmation_card_stream',
        confirmationId: message.confirmationId,
        conversationKey,
        streamId,
      })
      try {
        await this.send(
          {
            channel: this.channel,
            externalTenantId: this.identityScopeId,
            conversationKey,
          },
          message
        )
        this.log.info(
          { confirmationId: message.confirmationId, conversationKey },
          'WeCom confirmation card sent proactively'
        )
      } catch (fallbackError) {
        this.logHandlerError(fallbackError, {
          operation: 'send_confirmation_card_fallback',
          confirmationId: message.confirmationId,
          conversationKey,
          streamId,
        })
        throw new Error(`确认卡片发送失败（confirmationId=${message.confirmationId}）`)
      }
    }
  }

  private async handleVoice(frame: WsFrame) {
    const body = frame.body
    if (!body?.from?.userid || !body.voice?.content) return
    if (body.msgid && !this.markMessageHandled(body.msgid)) return
    const conversationKey = body.chatid ?? body.from.userid

    try {
      const reply = await this.options.onMessage({
        channel: this.channel,
        conversationType: body.chatid ? 'group' : 'direct',
        externalTenantId: this.identityScopeId,
        externalUserId: body.from.userid,
        conversationKey,
        messageId: body.msgid,
        messageType: 'voice',
        content: body.voice.content,
        receivedAt: new Date(),
        raw: frame,
      })
      if (reply) {
        if (reply.kind === 'confirmation') {
          await this.client.replyTemplateCard(frame, this.toTemplateCard(reply))
          return
        }
        await this.send(
          {
            channel: this.channel,
            externalTenantId: this.identityScopeId,
            conversationKey,
          },
          reply
        )
      }
    } catch (error) {
      this.logHandlerError(error, {
        operation: 'handle_voice_message',
        messageId: body.msgid ?? null,
        conversationKey,
      })
      await this.send(
        {
          channel: this.channel,
          externalTenantId: this.identityScopeId,
          conversationKey,
        },
        { kind: 'text', content: '语音消息处理失败，请稍后重试。' }
      ).catch(() => undefined)
    }
  }

  private async handleTemplateCardEvent(frame: WsFrame) {
    const body = frame.body
    const eventEnvelope = body?.event
    const event = eventEnvelope?.template_card_event ?? eventEnvelope
    if (
      !body?.from?.userid ||
      !event ||
      (eventEnvelope?.eventtype !== 'template_card_event' && !eventEnvelope?.template_card_event)
    ) {
      return
    }
    if (!event.event_key || !event.task_id || !this.options.onTemplateCardEvent) return
    const conversationKey = body.chatid ?? body.from.userid

    this.log.info(
      {
        eventKey: event.event_key,
        taskId: event.task_id,
        conversationKey,
      },
      'WeCom template card action received'
    )

    try {
      const reply = await this.options.onTemplateCardEvent({
        externalUserId: body.from.userid,
        conversationKey,
        actionKey: event.event_key,
        taskId: event.task_id,
        channel: this.channel,
        externalTenantId: this.identityScopeId,
      })
      if (reply) {
        await this.send(
          {
            channel: this.channel,
            externalTenantId: this.identityScopeId,
            conversationKey,
          },
          reply
        )
      }
    } catch (error) {
      this.logHandlerError(error, {
        operation: 'handle_template_card_event',
        eventKey: event.event_key,
        taskId: event.task_id,
        conversationKey,
      })
      await this.send(
        {
          channel: this.channel,
          externalTenantId: this.identityScopeId,
          conversationKey,
        },
        { kind: 'text', content: '确认操作未完成，请稍后重试。' }
      ).catch(() => undefined)
    }
  }

  private async downloadImageWithLimits(url: string, aeskey?: string) {
    await assertOutboundUrlAllowed(url, { requireHttps: true })
    let timeout: ReturnType<typeof setTimeout> | undefined
    try {
      // @wecom/aibot-node-sdk downloadFile(url, aesKey) does not accept an AbortSignal,
      // so we bound wait time with Promise.race and clear the timer in finally.
      const { buffer } = await Promise.race([
        this.client.downloadFile(url, aeskey),
        new Promise<never>((_resolve, reject) => {
          timeout = setTimeout(
            () => reject(new Error('WeCom image download timed out')),
            WecomBotAdapter.IMAGE_DOWNLOAD_TIMEOUT_MS
          )
        }),
      ])
      if (buffer.length > MAX_AI_CHAT_IMAGE_BYTES) {
        throw new AiChatImageValidationError('too_large')
      }
      return buffer
    } finally {
      if (timeout) clearTimeout(timeout)
    }
  }

  private markMessageHandled(messageId: string) {
    const now = Date.now()
    for (const [id, expiresAt] of this.handledMessageIds) {
      if (expiresAt > now) break
      this.handledMessageIds.delete(id)
    }
    if (this.handledMessageIds.has(messageId)) return false
    while (this.handledMessageIds.size >= WecomBotAdapter.MAX_HANDLED_MESSAGE_IDS) {
      const oldestId = this.handledMessageIds.keys().next().value
      if (oldestId === undefined) break
      this.handledMessageIds.delete(oldestId)
    }
    this.handledMessageIds.set(messageId, now + WecomBotAdapter.HANDLED_MESSAGE_TTL_MS)
    return true
  }

  private logHandlerError(error: unknown, context: Record<string, unknown>) {
    this.log.error({ err: error, ...context }, 'WeCom bot operation failed')
  }

  createStreamId() {
    return generateReqId('ai')
  }
}
