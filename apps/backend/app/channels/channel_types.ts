import type { ChannelName } from '#models/channel_identity'

export type NormalizedMessageType = 'text' | 'image' | 'file' | 'voice'

export interface NormalizedInboundMessage {
  channel: ChannelName
  conversationType: 'direct' | 'group'
  externalTenantId: string
  externalUserId: string
  conversationKey: string
  messageId: string
  messageType: NormalizedMessageType
  content: string
  imageData?: Buffer
  receivedAt: Date
  raw?: unknown
}

export interface ChannelTarget {
  channel: ChannelName
  externalTenantId: string
  conversationKey: string
}

export interface ChannelCardActionEvent {
  channel: ChannelName
  externalTenantId: string
  externalUserId: string
  conversationKey: string
  actionKey: string
  taskId: string
  raw?: unknown
}

export interface TextOutboundMessage {
  kind: 'text'
  content: string
}

export interface ConfirmationOutboundMessage {
  kind: 'confirmation'
  title: string
  description: string
  confirmationId: string
  confirmLabel: string
  cancelLabel: string
  targetLabel?: string
  changes?: Array<{ label: string; value: string }>
  impactLabel?: string
}

export type OutboundMessage = TextOutboundMessage | ConfirmationOutboundMessage

export interface ChannelAdapter {
  readonly channel: ChannelName
  readonly identityScopeId: string
  start(): Promise<void>
  stop(): Promise<void>
  send(target: ChannelTarget, message: OutboundMessage): Promise<void>
}
