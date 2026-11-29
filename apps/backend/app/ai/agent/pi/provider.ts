import {
  type ApiKeyAuth,
  type AuthResult,
  createProvider,
  InMemoryCredentialStore,
  lazyApi,
  type Model,
} from '@earendil-works/pi-ai'
import { openAICompletionsApi } from '@earendil-works/pi-ai/api/openai-completions.lazy'
import { ModelRuntime } from '@earendil-works/pi-coding-agent'

import type { AgentModelConfig } from '../agent.js'
import { type AiPrivacySession, withAiPrivacyBoundary } from './privacy_boundary.js'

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
  const api = lazyApi(async () => withAiPrivacyBoundary(openAICompletionsApi(), privacy))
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
