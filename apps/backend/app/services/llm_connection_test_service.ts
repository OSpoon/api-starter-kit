import { randomUUID } from 'node:crypto'

import OpenAI from 'openai'

import type { AgentModelConfig } from '#ai/agent'
import { AiPrivacySession } from '#ai/agent/pi/privacy_boundary'
import { createPiModels } from '#ai/agent/pi/provider'
import { assertOutboundUrlAllowed, isSameOrigin } from '#security/outbound_url_guard'
import { synthesizeAiChatSpeech, transcribeAudioFile } from '#services/ai_speech_service'
import {
  LLM_REQUEST_TIMEOUT_MS,
  readRuntimeLlmConfiguration,
} from '#services/llm_configuration_service'
import env from '#start/env'

export type LlmServiceName = 'chat' | 'asr' | 'tts' | 'embedding' | 'lightweight' | 'rerank'

export type LlmConnectionTestResult = {
  ok: boolean
  failedServices: LlmServiceName[]
  embedding?: {
    nativeDimensions: number
    supportedDimensions: number[]
  }
}

const CANDIDATE_EMBEDDING_DIMENSIONS = [256, 512, 768, 1024, 1536, 2048, 2560, 3072, 4000]

function createTestWav() {
  const sampleRate = 8_000
  const sampleCount = sampleRate / 2
  const dataSize = sampleCount * 2
  const wav = Buffer.alloc(44 + dataSize)

  wav.write('RIFF', 0)
  wav.writeUInt32LE(36 + dataSize, 4)
  wav.write('WAVE', 8)
  wav.write('fmt ', 12)
  wav.writeUInt32LE(16, 16)
  wav.writeUInt16LE(1, 20)
  wav.writeUInt16LE(1, 22)
  wav.writeUInt32LE(sampleRate, 24)
  wav.writeUInt32LE(sampleRate * 2, 28)
  wav.writeUInt16LE(2, 32)
  wav.writeUInt16LE(16, 34)
  wav.write('data', 36)
  wav.writeUInt32LE(dataSize, 40)

  return wav
}

function createClient(apiKey: string | null, baseURL: string | null) {
  return new OpenAI({
    apiKey: apiKey ?? 'no-key',
    baseURL: baseURL ?? undefined,
    timeout: LLM_REQUEST_TIMEOUT_MS,
  })
}

async function testChatConnection(config: Awaited<ReturnType<typeof readRuntimeLlmConfiguration>>) {
  if (!config.chat.model.trim()) throw new Error('Chat model is not configured')
  const baseUrl = config.chat.baseURL ?? 'https://api.openai.com/v1'
  const modelConfig: AgentModelConfig = {
    providerId: config.chat.providerId,
    api: config.chat.api,
    modelId: config.chat.model,
    baseUrl,
    apiKey: config.chat.apiKey ?? undefined,
    contextWindow: config.chat.contextWindow,
    maxTokens: config.chat.maxTokens,
    reasoning: false,
    reasoningLevel: 'off',
    cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
  }
  const models = await createPiModels(
    modelConfig,
    new AiPrivacySession(`llm-test:${randomUUID()}`, env.get('APP_KEY').release())
  )
  const model = models.getModel(modelConfig.providerId, modelConfig.modelId)
  if (!model) throw new Error('Configured chat model is unavailable')
  const response = await models.completeSimple(
    model,
    { messages: [{ role: 'user', content: 'Reply with OK.', timestamp: Date.now() }] },
    { maxTokens: 16, signal: AbortSignal.timeout(LLM_REQUEST_TIMEOUT_MS) }
  )
  if (response.stopReason === 'error')
    throw new Error(response.errorMessage ?? 'Chat request failed')
}

async function testAsrConnection() {
  await transcribeAudioFile(
    new Blob([new Uint8Array(createTestWav())], { type: 'audio/wav' }),
    'llm-connection-test.wav',
    undefined,
    true
  )
}

async function testEmbeddingConnection(
  config: Awaited<ReturnType<typeof readRuntimeLlmConfiguration>>
) {
  if (!config.embedding.model) {
    throw new Error('Embedding model is not configured')
  }

  const client = createClient(config.embedding.apiKey, config.embedding.baseURL)
  const response = await client.embeddings.create({
    model: config.embedding.model,
    input: 'connection test',
  })
  const nativeDimensions = response.data[0]?.embedding?.length ?? 0
  if (!nativeDimensions) throw new Error('Embedding service returned no vector')

  const candidates = CANDIDATE_EMBEDDING_DIMENSIONS.filter(
    (dim) => dim < nativeDimensions && dim <= 4000
  )
  const supported = new Set<number>()
  if (nativeDimensions <= 4000) supported.add(nativeDimensions)
  const probes = await Promise.allSettled(
    candidates.map(async (dimensions) => {
      const probe = await client.embeddings.create({
        model: config.embedding.model,
        input: 'connection test',
        dimensions,
      })
      return probe.data[0]?.embedding?.length === dimensions ? dimensions : null
    })
  )
  for (const probe of probes) {
    if (probe.status === 'fulfilled' && probe.value) supported.add(probe.value)
  }

  return {
    nativeDimensions,
    supportedDimensions: [...supported].sort((a, b) => a - b),
  }
}

async function testTtsConnection() {
  await synthesizeAiChatSpeech('连接测试')
}

async function testLightweightConnection(
  config: Awaited<ReturnType<typeof readRuntimeLlmConfiguration>>
) {
  const modelId = config.lightweight.model?.trim()
  if (!modelId) throw new Error('Lightweight model is not configured')
  const baseUrl = config.lightweight.baseURL ?? config.chat.baseURL ?? 'https://api.openai.com/v1'
  const canShareChatKey =
    !config.lightweight.baseURL?.trim() ||
    isSameOrigin(config.lightweight.baseURL, config.chat.baseURL)
  const apiKey = config.lightweight.apiKey ?? (canShareChatKey ? config.chat.apiKey : undefined)
  const modelConfig: AgentModelConfig = {
    providerId: config.chat.providerId,
    api: config.chat.api,
    modelId,
    baseUrl,
    apiKey,
    contextWindow: config.chat.contextWindow,
    maxTokens: config.chat.maxTokens,
    reasoning: false,
    reasoningLevel: 'off',
    cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
  }
  const models = await createPiModels(
    modelConfig,
    new AiPrivacySession(`llm-lightweight-test:${randomUUID()}`, env.get('APP_KEY').release())
  )
  const model = models.getModel(modelConfig.providerId, modelConfig.modelId)
  if (!model) throw new Error('Configured lightweight model is unavailable')
  const response = await models.completeSimple(
    model,
    { messages: [{ role: 'user', content: 'Reply with OK.', timestamp: Date.now() }] },
    { maxTokens: 16, signal: AbortSignal.timeout(LLM_REQUEST_TIMEOUT_MS) }
  )
  if (response.stopReason === 'error') {
    throw new Error(response.errorMessage ?? 'Lightweight model request failed')
  }
}

async function testRerankConnection(
  config: Awaited<ReturnType<typeof readRuntimeLlmConfiguration>>
) {
  const url = config.rerank.url?.trim()
  if (!url) throw new Error('Rerank URL is not configured')
  const { url: validatedUrl } = await assertOutboundUrlAllowed(url, {
    allowHttp: true,
    allowPrivate: true,
  })
  const headers: Record<string, string> = { 'Content-Type': 'application/json' }
  if (config.rerank.apiKey) headers.Authorization = `Bearer ${config.rerank.apiKey}`
  const response = await fetch(validatedUrl, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      ...(config.rerank.model ? { model: config.rerank.model } : {}),
      query: 'connection test',
      documents: ['test document'],
      top_n: 1,
    }),
    redirect: 'error',
    signal: AbortSignal.timeout(15_000),
  })
  if (!response.ok) {
    throw new Error(`Rerank service returned HTTP ${response.status}`)
  }
}

export async function testLlmConnections(
  service?: LlmServiceName
): Promise<LlmConnectionTestResult> {
  const config = await readRuntimeLlmConfiguration()
  let embeddingResult: LlmConnectionTestResult['embedding']
  const tests: Record<LlmServiceName, () => Promise<void>> = {
    chat: () => testChatConnection(config),
    asr: testAsrConnection,
    tts: testTtsConnection,
    embedding: async () => {
      embeddingResult = await testEmbeddingConnection(config)
    },
    lightweight: () => testLightweightConnection(config),
    rerank: () => testRerankConnection(config),
  }
  const services = service ? [service] : (['chat', 'asr', 'tts', 'embedding'] as LlmServiceName[])
  const results = await Promise.allSettled(services.map((name) => tests[name]()))
  const failedServices = results.flatMap((result, index) =>
    result.status === 'rejected' ? [services[index]!] : []
  )

  return {
    ok: failedServices.length === 0,
    failedServices,
    ...(embeddingResult ? { embedding: embeddingResult } : {}),
  }
}
