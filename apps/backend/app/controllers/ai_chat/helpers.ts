import type { HttpContext } from '@adonisjs/core/http'

import AiChatConversation from '#models/ai_chat_conversation'

export function currentUser(ctx: HttpContext) {
  return ctx.integrationUser ?? ctx.auth.getUserOrFail()
}

export function conversationsFor(ctx: HttpContext, userId: number) {
  const query = AiChatConversation.query().where('user_id', userId).whereNull('automation_run_id')
  if (!ctx.integrationApiKey) return query.whereNull('api_key_id')

  query.where('api_key_id', ctx.integrationApiKey.id)
  if (ctx.embedSessionId) query.where('embed_session_id', ctx.embedSessionId)
  else query.whereNull('embed_session_id')
  return query
}
