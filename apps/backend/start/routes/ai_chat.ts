import router from '@adonisjs/core/services/router'

import { middleware } from '#start/kernel'

const AiChatController = () => import('#controllers/ai_chat/ai_chat_controller')
const AiChatConfirmationController = () => import('#controllers/ai_chat/confirmation_controller')
const AiChatMemoriesController = () => import('#controllers/ai_chat/memories_controller')
const AiChatMessageSendingController = () =>
  import('#controllers/ai_chat/message_sending_controller')
const AiChatMessagesController = () => import('#controllers/ai_chat/messages_controller')
const AiChatSupportController = () => import('#controllers/ai_chat/support_controller')

function registerAiChatRoutes(mode: 'user' | 'api-key' | 'embed') {
  const isApiKey = mode !== 'user'
  const prefix =
    mode === 'api-key' ? 'integrations/ai-chat' : `${mode === 'embed' ? 'embed' : ''}/ai-chat`
  const group = router
    .group(() => {
      router.get('skills', [AiChatSupportController, 'skills'])
      router.get('conversations', [AiChatController, 'index'])
      router
        .get('usage', [AiChatSupportController, 'usage'])
        .use(middleware.permission(['ai-usage:read']))
      router.post('conversations', [AiChatController, 'store'])
      router.get('conversations/:id', [AiChatController, 'show'])
      if (mode === 'user') {
        router.patch('conversations/:id/approval-mode', [AiChatController, 'updateApprovalMode'])
        router.get('memories', [AiChatMemoriesController, 'index'])
        router.post('memories', [AiChatMemoriesController, 'store'])
        router.patch('memories/:id', [AiChatMemoriesController, 'update'])
        router.delete('memories/:id', [AiChatMemoriesController, 'destroy'])
      }
      router.post('transcribe', [AiChatSupportController, 'transcribe'])
      router
        .post('speech', [AiChatSupportController, 'speech'])
        .use(middleware.throttle({ max: 5, windowSeconds: 60, key: 'ip' }))
      router.post('conversations/:id/messages', [AiChatMessageSendingController, 'sendMessage'])
      router.post('conversations/:id/stop', [AiChatMessagesController, 'stopMessage'])
      router.get('conversations/:id/messages/:messageId/image', [
        AiChatMessagesController,
        'showMessageImage',
      ])
      router.post('conversations/:id/steer', [AiChatMessagesController, 'steer'])
      router.post('conversations/:id/follow-up', [AiChatMessagesController, 'followUp'])
      router.post('conversations/:id/confirmations/:confirmationId/confirm', [
        AiChatConfirmationController,
        'confirmAiAgentAction',
      ])
      router.post('conversations/:id/confirmations/:confirmationId/cancel', [
        AiChatConfirmationController,
        'cancelAiAgentAction',
      ])
      if (!isApiKey) {
        router.post('conversations/:id/confirmations/:confirmationId/confirm/stream', [
          AiChatConfirmationController,
          'confirmAiAgentActionStream',
        ])
        router.post('conversations/:id/confirmations/:confirmationId/cancel/stream', [
          AiChatConfirmationController,
          'cancelAiAgentActionStream',
        ])
      }
      router.delete('conversations/:id', [AiChatController, 'destroy'])
    })
    .prefix(prefix)

  if (mode === 'api-key') {
    group.as('integrations.ai_chat')
    group.use(middleware.apiKey())
    group.use(middleware.throttle({ max: 20, windowSeconds: 60, key: 'ip' }))
    return
  }

  if (mode === 'embed') {
    group.as('embed.ai_chat')
    group.use(middleware.embedApiKey())
    group.use(middleware.throttle({ max: 20, windowSeconds: 60, key: 'ip' }))
    return
  }

  group.use(middleware.auth())
  group.use(middleware.throttle({ max: 20, windowSeconds: 60, key: 'user' }))
}

export function registerAiChatCapabilityRoutes() {
  registerAiChatRoutes('user')
  registerAiChatRoutes('api-key')
  registerAiChatRoutes('embed')
}
