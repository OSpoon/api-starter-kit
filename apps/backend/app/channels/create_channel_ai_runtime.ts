import { AiChannelBridge } from '#channels/ai_channel_bridge'
import type {
  ChannelAdapter,
  ChannelCardActionEvent,
  NormalizedInboundMessage,
  OutboundMessage,
} from '#channels/channel_types'
import { createMultiBotRuntime } from '#channels/multi_bot_runtime'
import type { ChannelName } from '#models/channel_identity'
import { listRuntimeImBots } from '#services/im_configuration_service'

type RuntimeBotConfig = Awaited<ReturnType<typeof listRuntimeImBots>>[number]

export type ChannelAdapterCallbacks = {
  onMessage: (message: NormalizedInboundMessage) => Promise<OutboundMessage>
  onMessageStream: (
    message: NormalizedInboundMessage,
    emit: (content: string) => Promise<void>
  ) => Promise<OutboundMessage>
  onTemplateCardEvent: (event: ChannelCardActionEvent) => Promise<OutboundMessage>
}

export async function createChannelAiRuntime(
  channel: ChannelName,
  createAdapter: (config: RuntimeBotConfig, callbacks: ChannelAdapterCallbacks) => ChannelAdapter
) {
  const bots = await listRuntimeImBots(channel)
  return createMultiBotRuntime(channel, bots, (config) => {
    let bridge: AiChannelBridge
    const adapter = createAdapter(config, {
      onMessage: (message) => bridge.handleMessage(message),
      onMessageStream: (message, emit) => bridge.handleMessageStream(message, emit),
      onTemplateCardEvent: (event) => bridge.handleTemplateCardEvent(event),
    })
    bridge = new AiChannelBridge(adapter, undefined, config.id, config.legacyIdentity)
    return bridge
  })
}
