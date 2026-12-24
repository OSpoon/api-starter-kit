import { createChannelAiRuntime } from '#channels/create_channel_ai_runtime'
import { WecomBotAdapter } from '#channels/wecom/wecom_bot_adapter'

export function createWecomAiRuntime() {
  return createChannelAiRuntime(
    'wecom',
    (config, callbacks) =>
      new WecomBotAdapter({
        botId: config.identifier,
        secret: config.secret,
        wsUrl: config.endpoint,
        ...callbacks,
      })
  )
}
