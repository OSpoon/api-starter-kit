import { createChannelAiRuntime } from '#channels/create_channel_ai_runtime'
import { FeishuBotAdapter } from '#channels/feishu/feishu_bot_adapter'

export function createFeishuAiRuntime() {
  return createChannelAiRuntime(
    'feishu',
    (config, callbacks) =>
      new FeishuBotAdapter({
        appId: config.identifier,
        secret: config.secret,
        domain: config.endpoint,
        ...callbacks,
      })
  )
}
