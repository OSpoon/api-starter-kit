import crypto from 'node:crypto'

import logger from '@adonisjs/core/services/logger'
import type { DWClientDownStream, RobotMessage } from 'dingtalk-stream'
import { DWClient, EventAck, TOPIC_CARD, TOPIC_ROBOT } from 'dingtalk-stream'

import {
  asPlainRecord,
  CHANNEL_MESSAGES,
  readAudioTranscript,
  readNonEmptyString,
} from '#channels/channel_adapter_helpers'
import type {
  ChannelAdapter,
  ChannelCardActionEvent,
  ChannelTarget,
  NormalizedInboundMessage,
  OutboundMessage,
} from '#channels/channel_types'
import { formatDingTalkConfirmationDescription } from '#channels/confirmation_details'
import { LatestContentStream } from '#channels/latest_content_stream'
import { OutboundResponseTooLargeError, pinnedHttpsRequest } from '#security/outbound_url_guard'
import {
  AiChatImageValidationError,
  getAiChatImageValidationMessage,
  MAX_AI_CHAT_IMAGE_BYTES,
} from '#services/ai_chat_image_service'

export interface DingTalkBotAdapterOptions {
  clientId: string
  clientSecret: string
  cardTemplateId?: string | null
  streamingCardTemplateId?: string | null
  onMessage: (message: NormalizedInboundMessage) => Promise<OutboundMessage | void>
  onMessageStream?: (
    message: NormalizedInboundMessage,
    emit: (content: string) => Promise<void>
  ) => Promise<OutboundMessage | void>
  onTemplateCardEvent?: (input: ChannelCardActionEvent) => Promise<OutboundMessage | void>
}

interface CachedConversation {
  message: RobotMessage
  externalTenantId: string
  expiresAt: number
}

function parseJson(value: string): Record<string, unknown> {
  try {
    const parsed: unknown = JSON.parse(value)
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : {}
  } catch {
    return {}
  }
}

function normalizeSessionWebhookExpiry(value: unknown) {
  const timestamp = Number(value)
  if (!Number.isFinite(timestamp) || timestamp <= 0) return Date.now() + 60 * 60 * 1000
  return timestamp < 1_000_000_000_000 ? timestamp * 1000 : timestamp
}

async function readDingTalkResponse(response: Response) {
  const raw = await response.text()
  try {
    return JSON.parse(raw) as Record<string, unknown>
  } catch {
    return { message: raw.slice(0, 500) }
  }
}

function readAudioRecognition(message: RobotMessage) {
  const value = message as unknown as Record<string, unknown>
  const candidate = value.audio ?? value.voice ?? value.content
  const content =
    typeof candidate === 'string' ? parseJson(candidate) : (asPlainRecord(candidate) ?? {})
  return readAudioTranscript(content)
}

function readStringValue(value: unknown) {
  return readNonEmptyString(value)
}

function thisRecord(value: unknown): Record<string, unknown> {
  return asPlainRecord(value) ?? {}
}

function formatDingTalkError(status: number, result: Record<string, unknown>) {
  const code = result.code ?? result.errcode ?? result.errorCode ?? 'unknown'
  const message = result.message ?? result.msg ?? result.errorMsg ?? 'unknown error'
  return `DingTalk card request failed: status=${status}, code=${String(code)}, message=${String(message).slice(0, 300)}`
}

export class DingTalkBotAdapter implements ChannelAdapter {
  private static readonly MAX_CONVERSATIONS = 5_000
  private static readonly MAX_HANDLED_MESSAGE_IDS = 10_000
  private static readonly HANDLED_MESSAGE_TTL_MS = 10 * 60 * 1000
  private static readonly REQUEST_TIMEOUT_MS = 15_000

  readonly channel = 'dingtalk' as const
  readonly identityScopeId: string
  private readonly log = logger.child({ channel: this.channel })
  private readonly client: DWClient
  private readonly conversations = new Map<string, CachedConversation>()
  private readonly handledMessageIds = new Map<string, number>()
  private readonly pinnedRequest = pinnedHttpsRequest
  private started = false

  constructor(private readonly options: DingTalkBotAdapterOptions) {
    this.identityScopeId = options.clientId
    // shortcut: DingTalk SDK writes connection logs to console; revisit when it exposes logger injection.
    this.client = new DWClient({
      clientId: options.clientId,
      clientSecret: options.clientSecret,
      debug: false,
      keepAlive: true,
    })
  }

  async start() {
    if (this.started) return
    this.started = true
    this.client
      .registerCallbackListener(TOPIC_ROBOT, (event) => {
        void this.handleRobotEvent(event).catch((error) =>
          this.logError(error, { eventType: TOPIC_ROBOT, messageId: event.headers.messageId })
        )
      })
      .registerCallbackListener(TOPIC_CARD, (event) => {
        void this.handleCardEvent(event).catch((error) =>
          this.logError(error, { eventType: TOPIC_CARD, messageId: event.headers.messageId })
        )
      })
    await this.client.connect()
    this.log.info('DingTalk AI bot WebSocket worker started')
  }

  async stop() {
    if (!this.started) return
    this.started = false
    this.client.disconnect()
    this.conversations.clear()
    this.handledMessageIds.clear()
  }

  async send(target: ChannelTarget, message: OutboundMessage) {
    if (target.channel !== this.channel) {
      throw new Error(`Unsupported channel target: ${target.channel}`)
    }
    const cached = this.conversations.get(target.conversationKey)
    if (!cached || cached.expiresAt <= Date.now()) {
      this.conversations.delete(target.conversationKey)
      throw new Error('DingTalk session webhook is unavailable or expired')
    }

    if (message.kind === 'confirmation') {
      try {
        await this.deliverConfirmationCard(
          cached.message,
          target.externalTenantId,
          target.conversationKey,
          message
        )
      } catch (error) {
        this.logError(error, {
          operation: 'send_confirmation_card',
          conversationKey: target.conversationKey,
          confirmationId: message.confirmationId,
        })
        await this.postSessionWebhook(cached.message.sessionWebhook, {
          msgtype: 'text',
          text: { content: '受控操作确认卡发送失败，本次操作未执行，请稍后重试或联系管理员。' },
        })
      }
      return
    }
    await this.postSessionWebhook(cached.message.sessionWebhook, {
      msgtype: 'markdown',
      markdown: { title: 'AI 助手', text: message.content },
    })
  }

  private async handleRobotEvent(event: DWClientDownStream) {
    const message = parseJson(event.data) as unknown as RobotMessage
    const rawMessage = message as unknown as Record<string, unknown>
    this.client.socketCallBackResponse(event.headers.messageId, EventAck.SUCCESS)
    if (message.msgId && !this.markMessageHandled(message.msgId)) {
      this.log.debug({ messageId: message.msgId }, 'DingTalk message event deduplicated')
      return
    }
    const messageType = readStringValue(rawMessage.msgtype) ?? 'text'
    const isVoice = messageType === 'voice' || messageType === 'audio'
    const isPicture = messageType === 'picture'
    const isRichText = messageType === 'richText'
    if (
      !isVoice &&
      !isPicture &&
      !isRichText &&
      (messageType !== 'text' || !message.text?.content)
    ) {
      this.log.info({ messageId: message.msgId }, 'DingTalk non-text message ignored')
      return
    }
    const externalUserId = message.senderStaffId || message.senderId
    const conversationKey = message.conversationId || externalUserId
    if (!externalUserId || !conversationKey || !message.sessionWebhook) {
      this.log.warn({ messageId: message.msgId }, 'DingTalk message lacks routing identity')
      return
    }
    this.cacheConversation(conversationKey, {
      message,
      externalTenantId: this.identityScopeId,
      expiresAt: normalizeSessionWebhookExpiry(message.sessionWebhookExpiredTime),
    })
    const messageContent =
      typeof rawMessage.content === 'string'
        ? parseJson(rawMessage.content)
        : thisRecord(rawMessage.content)
    let content = message.text?.content?.trim() ?? ''
    let imageDownloadCode: string | null = null
    let multipleImages = false
    let hasImage = isPicture
    if (isVoice) {
      content = readAudioRecognition(message) ?? ''
      this.log.info(
        {
          messageId: message.msgId,
          conversationKey,
          hasRecognition: Boolean(content),
        },
        'DingTalk voice recognition resolved'
      )
      if (!content) {
        this.log.warn(
          { messageId: message.msgId, conversationKey },
          'DingTalk voice has no recognition text'
        )
        return
      }
    }
    if (isPicture) {
      imageDownloadCode = readStringValue(messageContent.downloadCode)
    } else if (isRichText) {
      const textParts: string[] = []
      const downloadCodes: string[] = []
      let imageCount = 0
      const richText = Array.isArray(messageContent.richText) ? messageContent.richText : []
      for (const value of richText) {
        const item = thisRecord(value)
        if (typeof item.text === 'string' && item.text.trim()) textParts.push(item.text.trim())
        if (item.type === 'picture') {
          hasImage = true
          imageCount += 1
          const code =
            readStringValue(item.downloadCode) ?? readStringValue(item.pictureDownloadCode)
          if (code) downloadCodes.push(code)
        }
      }
      content = textParts.join('\n')
      multipleImages = imageCount > 1
      imageDownloadCode = downloadCodes[0] ?? null
    }
    if (!content && !imageDownloadCode && !multipleImages && !hasImage) {
      this.log.warn(
        { messageId: message.msgId, conversationKey },
        'DingTalk message has no usable content'
      )
      return
    }
    if (multipleImages) {
      await this.postSessionWebhook(message.sessionWebhook, {
        msgtype: 'text',
        text: { content: '目前每条消息只支持一张图片，请拆开发送。' },
      })
      return
    }

    let imageData: Buffer | undefined
    if (imageDownloadCode) {
      try {
        imageData = await this.downloadImage(
          imageDownloadCode,
          readStringValue(rawMessage.robotCode) ?? this.options.clientId
        )
      } catch (error) {
        this.log.warn(
          {
            messageId: message.msgId,
            conversationKey,
            errorName: error instanceof Error ? error.name : 'Error',
          },
          'DingTalk image download failed'
        )
        await this.postSessionWebhook(message.sessionWebhook, {
          msgtype: 'text',
          text: {
            content:
              getAiChatImageValidationMessage(error) ?? '图片获取失败，请重新发送或稍后重试。',
          },
        })
        return
      }
    } else if (hasImage) {
      await this.postSessionWebhook(message.sessionWebhook, {
        msgtype: 'text',
        text: { content: '未能读取图片，请重新发送。' },
      })
      return
    }

    const normalized: NormalizedInboundMessage = {
      channel: this.channel,
      conversationType: message.conversationType === '2' ? 'group' : 'direct',
      externalTenantId: this.identityScopeId,
      externalUserId,
      conversationKey,
      messageId: message.msgId,
      messageType: imageData ? 'image' : 'text',
      content,
      ...(imageData ? { imageData } : {}),
      receivedAt: new Date(message.createAt || Date.now()),
      raw: message,
    }
    this.log.info(
      {
        messageId: normalized.messageId,
        conversationKey,
        externalUserId,
        contentLength: normalized.content.length,
      },
      'DingTalk message normalized; handing off to AI bridge'
    )
    const reply =
      this.options.onMessageStream && this.options.streamingCardTemplateId
        ? await this.handleStreamingReply(message, normalized)
        : await this.options.onMessage(normalized)
    if (reply) {
      await this.send(
        { channel: this.channel, externalTenantId: normalized.externalTenantId, conversationKey },
        reply
      )
      this.log.info(
        {
          messageId: normalized.messageId,
          conversationKey,
          kind: reply.kind,
        },
        'DingTalk AI reply sent'
      )
    }
  }

  private async handleStreamingReply(message: RobotMessage, normalized: NormalizedInboundMessage) {
    const initialContent = CHANNEL_MESSAGES.streamPlaceholder
    let outTrackId: string
    try {
      outTrackId = await this.createStreamingCard(message, initialContent)
    } catch (error) {
      this.logError(error, {
        operation: 'create_streaming_card',
        messageId: normalized.messageId,
        conversationKey: normalized.conversationKey,
      })
      this.log.warn(
        {
          messageId: normalized.messageId,
          conversationKey: normalized.conversationKey,
        },
        'DingTalk streaming card creation failed; falling back to text reply'
      )
      return this.options.onMessage(normalized)
    }

    const stream = new LatestContentStream(initialContent, (content) =>
      this.updateStreamingCard(outTrackId, content)
    )
    let reply: OutboundMessage | void
    try {
      reply = await this.options.onMessageStream!(normalized, async (content) => {
        stream.publish(content)
      })
    } catch (error) {
      await stream.finish()
      this.logError(error, {
        operation: 'stream_reply',
        messageId: normalized.messageId,
        conversationKey: normalized.conversationKey,
      })
      try {
        await this.updateStreamingCard(outTrackId, CHANNEL_MESSAGES.requestFailed)
        return undefined
      } catch (cardError) {
        this.logError(cardError, {
          operation: 'finalize_failed_streaming_card',
          messageId: normalized.messageId,
          conversationKey: normalized.conversationKey,
        })
        return { kind: 'text' as const, content: CHANNEL_MESSAGES.requestFailed }
      }
    }
    const updateError = await stream.finish()
    let streamingCardFailed = Boolean(updateError)
    if (streamingCardFailed) {
      this.logError(updateError, {
        operation: 'update_streaming_card',
        messageId: normalized.messageId,
        conversationKey: normalized.conversationKey,
      })
      this.log.warn(
        {
          messageId: normalized.messageId,
          conversationKey: normalized.conversationKey,
        },
        'DingTalk streaming card update failed; final reply will use text'
      )
    }

    const finalContent = reply?.kind === 'text' ? reply.content : stream.latest
    if (!streamingCardFailed) {
      try {
        await this.updateStreamingCard(outTrackId, finalContent)
        this.log.info(
          {
            messageId: normalized.messageId,
            conversationKey: normalized.conversationKey,
            outTrackId,
          },
          'DingTalk streaming card completed'
        )
      } catch (error) {
        streamingCardFailed = true
        this.logError(error, {
          operation: 'finalize_streaming_card',
          messageId: normalized.messageId,
          conversationKey: normalized.conversationKey,
        })
        this.log.warn(
          {
            messageId: normalized.messageId,
            conversationKey: normalized.conversationKey,
          },
          'DingTalk final streaming card update failed; falling back to text reply'
        )
      }
    }
    if (streamingCardFailed) {
      return reply ?? (stream.latest ? { kind: 'text', content: stream.latest } : undefined)
    }
    return reply?.kind === 'confirmation' ? reply : undefined
  }

  private async handleCardEvent(event: DWClientDownStream) {
    const body = parseJson(event.data)
    const content = typeof body.content === 'string' ? parseJson(body.content) : body
    const privateData = this.asRecord(content.cardPrivateData)
    const params = this.asRecord(privateData.params)
    const actionKey = this.readString(params.actionKey) ?? this.readString(content.actionKey)
    const taskId = this.readString(params.taskId) ?? this.readString(content.taskId)
    const conversationKey =
      this.readString(body.conversationId) ?? this.readString(body.openSpaceId)?.split('.').pop()
    const externalUserId = this.readString(body.senderStaffId) ?? this.readString(body.userId)
    const externalTenantId = this.identityScopeId
    if (!actionKey || !taskId || !conversationKey || !externalUserId) {
      this.client.socketCallBackResponse(event.headers.messageId, EventAck.SUCCESS)
      this.log.warn(
        { messageId: event.headers.messageId },
        'DingTalk card callback lacks action context'
      )
      return
    }
    this.client.socketCallBackResponse(event.headers.messageId, {
      cardUpdateOptions: { updateCardDataByKey: true, updatePrivateDataByKey: true },
      userPrivateData: { cardParamMap: { actionKey, taskId } },
    })
    const reply = await this.options.onTemplateCardEvent?.({
      channel: this.channel,
      externalTenantId,
      externalUserId,
      conversationKey,
      actionKey,
      taskId,
      raw: body,
    })
    if (reply) {
      await this.send(
        {
          channel: this.channel,
          externalTenantId,
          conversationKey,
        },
        reply
      )
    }
  }

  private async createAndDeliverCard(
    message: RobotMessage,
    cardTemplateId: string,
    outTrackId: string,
    cardParamMap: Record<string, string>,
    cardOptions?: { supportForward?: boolean }
  ) {
    const accessToken = await this.client.getAccessToken()
    if (!accessToken) throw new Error('Unable to obtain DingTalk access token')
    const rawMessage = message as unknown as Record<string, unknown>
    const robotCode = readStringValue(rawMessage.robotCode) ?? this.options.clientId
    const supportForward = cardOptions?.supportForward ?? true
    const payload: Record<string, unknown> = {
      cardTemplateId,
      outTrackId,
      callbackType: 'STREAM',
      cardData: { cardParamMap },
      openSpaceId:
        message.conversationType === '2'
          ? `dtv1.card//IM_GROUP.${message.conversationId}`
          : `dtv1.card//IM_ROBOT.${message.senderStaffId}`,
    }
    if (message.conversationType === '2') {
      payload.imGroupOpenSpaceModel = { supportForward }
      payload.imGroupOpenDeliverModel = { robotCode }
    } else {
      payload.imRobotOpenSpaceModel = { supportForward }
      payload.imRobotOpenDeliverModel = { spaceType: 'IM_ROBOT' }
    }
    const response = await fetch('https://api.dingtalk.com/v1.0/card/instances/createAndDeliver', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-acs-dingtalk-access-token': accessToken },
      body: JSON.stringify(payload),
      redirect: 'error',
      signal: AbortSignal.timeout(DingTalkBotAdapter.REQUEST_TIMEOUT_MS),
    })
    const result = await readDingTalkResponse(response)
    if (!response.ok || result.success === false) {
      throw new Error(formatDingTalkError(response.status, result))
    }
    return { response, result, payload }
  }

  private async deliverConfirmationCard(
    message: RobotMessage,
    externalTenantId: string,
    conversationKey: string,
    confirmation: Extract<OutboundMessage, { kind: 'confirmation' }>
  ) {
    const cardTemplateId = this.options.cardTemplateId?.trim()
    if (!cardTemplateId) {
      await this.postSessionWebhook(message.sessionWebhook, {
        msgtype: 'text',
        text: { content: '受控操作确认卡未配置，请管理员在 IM 配置中填写钉钉互动卡片模板 ID。' },
      })
      this.log.warn(
        {
          conversationKey,
          confirmationId: confirmation.confirmationId,
        },
        'DingTalk confirmation card template is missing'
      )
      return
    }
    const outTrackId = `ai-${confirmation.confirmationId}-${crypto.randomUUID()}`
    const cardData = {
      description: formatDingTalkConfirmationDescription(confirmation),
      confirmLabel: confirmation.confirmLabel,
      cancelLabel: confirmation.cancelLabel,
      confirmActionKey: `confirm:${confirmation.confirmationId}`,
      cancelActionKey: `cancel:${confirmation.confirmationId}`,
      taskId: String(confirmation.confirmationId),
      conversationKey,
      externalUserId: String(message.senderStaffId || message.senderId),
      externalTenantId,
    }
    this.log.info(
      {
        confirmationId: confirmation.confirmationId,
        conversationKey,
        cardTemplateId,
        conversationType: message.conversationType,
        openSpaceId:
          message.conversationType === '2'
            ? `dtv1.card//IM_GROUP.${message.conversationId}`
            : `dtv1.card//IM_ROBOT.${message.senderStaffId}`,
        cardDataKeys: Object.keys(cardData),
      },
      'Sending DingTalk confirmation card'
    )
    const { response, result } = await this.createAndDeliverCard(
      message,
      cardTemplateId,
      outTrackId,
      cardData,
      { supportForward: false }
    )
    this.log.info(
      {
        confirmationId: confirmation.confirmationId,
        conversationKey,
        outTrackId,
        httpStatus: response.status,
        providerSuccess: result.success ?? null,
      },
      'DingTalk confirmation card sent'
    )
  }

  private async downloadImage(downloadCode: string, robotCode: string) {
    const accessToken = await this.client.getAccessToken()
    if (!accessToken) throw new Error('Unable to obtain DingTalk access token')
    const response = await fetch('https://api.dingtalk.com/v1.0/robot/messageFiles/download', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-acs-dingtalk-access-token': accessToken,
      },
      body: JSON.stringify({ downloadCode, robotCode }),
      redirect: 'error',
      signal: AbortSignal.timeout(DingTalkBotAdapter.REQUEST_TIMEOUT_MS),
    })
    const result = await readDingTalkResponse(response)
    if (!response.ok) throw new Error(formatDingTalkError(response.status, result))
    const downloadUrl = readNonEmptyString(result.downloadUrl)
    if (!downloadUrl) throw new Error('DingTalk image download URL is missing')
    let imageResponse: Awaited<ReturnType<typeof pinnedHttpsRequest>>
    try {
      imageResponse = await this.pinnedRequest(downloadUrl, {
        method: 'GET',
        timeoutMs: DingTalkBotAdapter.REQUEST_TIMEOUT_MS,
        maxResponseBytes: MAX_AI_CHAT_IMAGE_BYTES,
      })
    } catch (error) {
      if (error instanceof OutboundResponseTooLargeError) {
        throw new AiChatImageValidationError('too_large')
      }
      throw error
    }
    if (imageResponse.statusCode < 200 || imageResponse.statusCode >= 300) {
      throw new Error(`DingTalk image download failed: ${imageResponse.statusCode}`)
    }
    if (!imageResponse.body.length) throw new Error('Image download returned no body')
    return imageResponse.body
  }

  private async createStreamingCard(message: RobotMessage, content: string) {
    const cardTemplateId = this.options.streamingCardTemplateId?.trim()
    if (!cardTemplateId) throw new Error('DingTalk streaming card template is missing')
    const outTrackId = `ai-stream-${crypto.randomUUID()}`
    await this.createAndDeliverCard(message, cardTemplateId, outTrackId, { content })
    this.log.info({ outTrackId }, 'DingTalk streaming card created')
    return outTrackId
  }

  private async updateStreamingCard(outTrackId: string, content: string) {
    const accessToken = await this.client.getAccessToken()
    if (!accessToken) throw new Error('Unable to obtain DingTalk access token')
    const response = await fetch('https://api.dingtalk.com/v1.0/card/instances', {
      method: 'PUT',
      headers: { 'content-type': 'application/json', 'x-acs-dingtalk-access-token': accessToken },
      body: JSON.stringify({
        outTrackId,
        cardData: { cardParamMap: { content } },
        cardUpdateOptions: { updateCardDataByKey: true },
      }),
      redirect: 'error',
      signal: AbortSignal.timeout(DingTalkBotAdapter.REQUEST_TIMEOUT_MS),
    })
    if (!response.ok) {
      const result = await readDingTalkResponse(response)
      throw new Error(formatDingTalkError(response.status, result))
    }
    this.log.debug({ outTrackId, httpStatus: response.status }, 'DingTalk streaming card updated')
  }

  private async postSessionWebhook(url: string, payload: Record<string, unknown>) {
    const response = await this.pinnedRequest(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(payload),
      timeoutMs: DingTalkBotAdapter.REQUEST_TIMEOUT_MS,
      maxResponseBytes: 64 * 1024,
    })
    if (response.statusCode < 200 || response.statusCode >= 300) {
      throw new Error(`DingTalk session webhook failed: ${response.statusCode}`)
    }
  }

  private cacheConversation(conversationKey: string, entry: CachedConversation) {
    const now = Date.now()
    for (const [key, value] of this.conversations) {
      if (value.expiresAt <= now) this.conversations.delete(key)
    }
    if (this.conversations.has(conversationKey)) {
      this.conversations.delete(conversationKey)
    }
    while (this.conversations.size >= DingTalkBotAdapter.MAX_CONVERSATIONS) {
      const oldestKey = this.conversations.keys().next().value
      if (oldestKey === undefined) break
      this.conversations.delete(oldestKey)
    }
    this.conversations.set(conversationKey, entry)
  }

  private markMessageHandled(messageId: string) {
    const now = Date.now()
    for (const [id, expiresAt] of this.handledMessageIds) {
      if (expiresAt > now) break
      this.handledMessageIds.delete(id)
    }
    if (this.handledMessageIds.has(messageId)) return false
    while (this.handledMessageIds.size >= DingTalkBotAdapter.MAX_HANDLED_MESSAGE_IDS) {
      const oldestId = this.handledMessageIds.keys().next().value
      if (oldestId === undefined) break
      this.handledMessageIds.delete(oldestId)
    }
    this.handledMessageIds.set(messageId, now + DingTalkBotAdapter.HANDLED_MESSAGE_TTL_MS)
    return true
  }

  private asRecord(value: unknown) {
    return asPlainRecord(value) ?? {}
  }

  private readString(value: unknown) {
    return readNonEmptyString(value)
  }

  private logError(error: unknown, context: Record<string, unknown>) {
    this.log.error({ err: error, ...context }, 'DingTalk bot operation failed')
  }
}
