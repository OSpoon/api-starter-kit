import {
  type ApiKeyAuth,
  type AuthResult,
  createProvider,
  InMemoryCredentialStore,
  lazyApi,
  type Model,
  type ProviderStreams,
} from '@earendil-works/pi-ai'
import { openAICompletionsApi } from '@earendil-works/pi-ai/api/openai-completions.lazy'
import { estimateTokens, ModelRuntime } from '@earendil-works/pi-coding-agent'

import { isRecord } from '#support/is_record'

import type { AgentModelConfig } from '../agent.js'
import { type AiPrivacySession, withAiPrivacyBoundary } from './privacy_boundary.js'

// Pi 1.11 reserves 4096 tokens even for a 4K model. Recheck only collapsed limits.
function withSmallWindowBudget(
  stream: ProviderStreams['streamSimple']
): ProviderStreams['streamSimple'] {
  return (model, context, options) => {
    const requested = Math.min(model.maxTokens, options?.maxTokens ?? model.maxTokens)
    if (requested <= 1) return stream(model, context, options)
    return stream(model, context, {
      ...options,
      onPayload(payload, requestModel) {
        if (isRecord(payload)) {
          const field = 'max_tokens' in payload ? 'max_tokens' : 'max_completion_tokens'
          if (payload[field] === 1) {
            // Estimate prompt tokens (including system prompt) with Pi's estimator instead of raw UTF-8 bytes.
            const systemPrompt = (context as { systemPrompt?: unknown }).systemPrompt
            const systemPromptTokens =
              typeof systemPrompt === 'string' &&
              !context.messages.some((message) => message.role === 'system')
                ? estimateTokens({ role: 'user', content: systemPrompt, timestamp: 0 })
                : 0
            const estimatedPromptTokens =
              systemPromptTokens +
              context.messages.reduce((sum, message) => sum + estimateTokens(message), 0)
            const room = requestModel.contextWindow - estimatedPromptTokens - 256
            if (room > 1) payload[field] = Math.min(requested, room)
          }
        }
        return options?.onPayload?.(payload, requestModel)
      },
    })
  }
}

export async function createPiModels(config: AgentModelConfig, privacy: AiPrivacySession) {
  const model: Model<'openai-completions'> = {
    id: config.modelId,
    name: config.modelId,
    api: config.api,
    provider: config.providerId,
    baseUrl: config.baseUrl,
    reasoning: config.reasoning,
    input: ['text', 'image'],
    cost: config.cost,
    contextWindow: config.contextWindow,
    maxTokens: config.maxTokens,
  }
  const auth: ApiKeyAuth = {
    name: 'AI OpenAI-compatible API key',
    async resolve(input): Promise<AuthResult | undefined> {
      const key = input.credential?.key ?? config.apiKey ?? 'no-key'
      if (!key && !config.baseUrl) return undefined
      return {
        auth: {
          ...(key ? { apiKey: key } : {}),
          baseUrl: config.baseUrl,
        },
      }
    },
  }
  const runtime = await ModelRuntime.create({
    credentials: new InMemoryCredentialStore(),
    modelsPath: null,
    refreshOnCreate: false,
  })
  const api = lazyApi(async () => {
    const streams = openAICompletionsApi()
    return withAiPrivacyBoundary(
      config.contextWindow <= 8192
        ? { ...streams, streamSimple: withSmallWindowBudget(streams.streamSimple) }
        : streams,
      privacy
    )
  })
  runtime.registerNativeProvider(
    createProvider({
      id: config.providerId,
      name: config.providerId,
      baseUrl: config.baseUrl,
      auth: { apiKey: auth },
      models: [model],
      api,
    })
  )
  return runtime
}
