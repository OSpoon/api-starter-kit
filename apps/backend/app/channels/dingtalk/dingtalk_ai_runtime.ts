import { createChannelAiRuntime } from '#channels/create_channel_ai_runtime'
import { DingTalkBotAdapter } from '#channels/dingtalk/dingtalk_bot_adapter'

export function createDingTalkAiRuntime() {
  return createChannelAiRuntime(
    'dingtalk',
    (config, callbacks) =>
      new DingTalkBotAdapter({
        clientId: config.identifier,
        clientSecret: config.secret,
        cardTemplateId: config.cardTemplateId,
        streamingCardTemplateId: config.streamingCardTemplateId,
        ...callbacks,
      })
  )
}
