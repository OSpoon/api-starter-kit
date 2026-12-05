import type { HttpContext } from '@adonisjs/core/http'
import logger from '@adonisjs/core/services/logger'

import { AiAgentContextOverflowError } from '#ai/agent/pi/context_compaction'
import { failUnattachedAgentRunConfirmations } from '#ai/core/ai_agent_confirmation'

const MAX_CONFIRMATION_CLEANUP_ATTEMPTS = 3
const CONFIRMATION_CLEANUP_RETRY_DELAY_MS = 150

function isAbortError(error: unknown) {
  return error instanceof Error && error.name === 'AbortError'
}

export function shouldPreserveInterruptedRun(error: unknown) {
  return isAbortError(error)
}

export function getSafeAiErrorMessage(error: unknown) {
  if (isAbortError(error)) return '本次回复已停止'
  if (error instanceof AiAgentContextOverflowError) {
    return '对话内容过长，暂时无法生成回复。请缩短问题或新建会话后重试。'
  }
  if (
    error instanceof Error &&
    error.message.startsWith('Model output contains an unrecoverable tool call.')
  ) {
    return '本次回复未能完成，请稍后重试；如果问题持续出现，请联系管理员。'
  }
  return '本次回复未能完成，请稍后重试。'
}

export async function failUnattachedConfirmationsWithRetry(input: {
  conversationId: number
  userId: number
  agentRunId: string
  ctx: HttpContext
}) {
  const attributes = {
    conversationId: input.conversationId,
    userId: input.userId,
    agentRunId: input.agentRunId,
  }
  for (let attempt = 1; attempt <= MAX_CONFIRMATION_CLEANUP_ATTEMPTS; attempt += 1) {
    try {
      await failUnattachedAgentRunConfirmations(input)
      return
    } catch (error) {
      if (attempt === MAX_CONFIRMATION_CLEANUP_ATTEMPTS) {
        logger.error(
          { err: error, ...attributes },
          'AI unattached confirmation cleanup failed after retries'
        )
        return
      }
      await new Promise((resolve) =>
        setTimeout(resolve, CONFIRMATION_CLEANUP_RETRY_DELAY_MS * attempt)
      )
    }
  }
}
