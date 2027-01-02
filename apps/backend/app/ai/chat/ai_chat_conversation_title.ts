import { randomUUID } from 'node:crypto'

import logger from '@adonisjs/core/services/logger'

import type { AgentAssistantMessage } from '#ai/agent'
import { createPiAgentSession } from '#ai/agent/pi'
import { releaseAiPrivacySession } from '#ai/agent/pi/privacy_boundary'
import { aiAgentConversationTitlePrompt } from '#ai/policy/ai_agent_prompt_policy'
import { getAiAgentModelConfig, matchesPrimaryModelConfig } from '#ai/runtime/ai_agent_runtime'
import { resolveTaskModelCandidates } from '#services/ai_model_routing_service'
import { recordAiUsageEvent } from '#services/ai_usage_service'
import { readRuntimeLlmConfiguration } from '#services/llm_configuration_service'

export function createAiChatConversationTitle(content: string) {
  const title = content.replace(/\s+/g, ' ').trim()
  return title.length > 60 ? `${title.slice(0, 57)}...` : title || 'New chat'
}

export async function generateAiChatConversationTitleFromImage(input: {
  content: string
  imageData: Buffer
  imageMimeType: string
  userId: number
  conversationId: number
  pageTitle?: string
  signal?: AbortSignal
}) {
  const [primaryModel, runtimeConfig] = await Promise.all([
    getAiAgentModelConfig(),
    readRuntimeLlmConfiguration(),
  ])
  const [selected] = resolveTaskModelCandidates(
    'lightweight',
    {
      model: primaryModel.modelId,
      baseURL: primaryModel.baseUrl,
      apiKey: primaryModel.apiKey ?? null,
    },
    {
      lightweightModel: runtimeConfig.lightweight.model,
      lightweightBaseUrl: runtimeConfig.lightweight.baseURL,
      lightweightApiKey: runtimeConfig.lightweight.apiKey ?? null,
    }
  )
  const model =
    selected && !matchesPrimaryModelConfig(selected, primaryModel)
      ? await getAiAgentModelConfig({
          modelId: selected.model,
          baseUrl: selected.baseURL,
          apiKey: selected.apiKey,
          reasoningLevel: 'off',
          contextWindow: Math.min(primaryModel.contextWindow, 32_768),
          maxTokens: Math.min(primaryModel.maxTokens || 2048, 4096),
        })
      : primaryModel
  const agentRunId = randomUUID()
  const sessionId = `ai-chat-title:${agentRunId}`
  let generatedText = ''
  let usageMessage: AgentAssistantMessage | undefined

  try {
    const session = await createPiAgentSession({
      model,
      systemPrompt: aiAgentConversationTitlePrompt,
      tools: [],
      messages: [],
      initialPrompt: [
        input.content.trim() || '请根据图片中表达的用户意图概括会话标题。',
        input.pageTitle ? `当前页面（仅作背景）：${input.pageTitle}` : '',
      ]
        .filter(Boolean)
        .join('\n'),
      initialImage: { data: input.imageData.toString('base64'), mimeType: input.imageMimeType },
      sessionId,
      signal: input.signal,
      telemetry: { enabled: false },
    })

    try {
      for await (const event of session.events) {
        if (event.type === 'text_delta') generatedText += event.delta
        if (event.type === 'message_end') usageMessage = event.message
      }
      await session.completion
    } catch (error) {
      session.control.abort()
      throw error
    }

    if (usageMessage) {
      void recordAiUsageEvent({
        userId: input.userId,
        conversationId: input.conversationId,
        agentRunId,
        callSequence: 0,
        providerId: usageMessage.providerId,
        modelId: usageMessage.modelId,
        baseUrl: session.model.baseUrl,
        usage: {
          input: usageMessage.usage.input,
          output: usageMessage.usage.output,
          cacheRead: usageMessage.usage.cacheRead,
          cacheWrite: usageMessage.usage.cacheWrite,
          totalTokens: usageMessage.usage.totalTokens,
        },
        status: usageMessage.stopReason === 'error' ? 'failed' : 'completed',
      }).catch((error) => {
        logger.warn(
          { err: error, conversationId: input.conversationId },
          'AI title usage was not recorded'
        )
      })
    }
  } finally {
    releaseAiPrivacySession(sessionId)
  }

  if (usageMessage?.stopReason === 'error') {
    throw new Error('Image conversation title generation failed')
  }

  const title = usageMessage?.text || generatedText
  return title.trim() ? createAiChatConversationTitle(title) : ''
}
