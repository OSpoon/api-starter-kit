import { randomUUID } from 'node:crypto'

import OpenAI, { toFile } from 'openai'

import type { AgentModelConfig } from '#ai/agent'
import { createAiPrivacySession } from '#ai/agent/pi/privacy_boundary'
import { createPiModels } from '#ai/agent/pi/provider'
import { synthesizeAiChatSpeech } from '#services/ai_speech_service'
import {
  LLM_REQUEST_TIMEOUT_MS,
  readRuntimeLlmConfiguration,
} from '#services/llm_configuration_service'

export type LlmServiceName = 'chat' | 'asr' | 'tts' | 'embedding'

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
    createAiPrivacySession(`llm-test:${randomUUID()}`)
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

async function testAsrConnection(config: Awaited<ReturnType<typeof readRuntimeLlmConfiguration>>) {
  if (!config.asr.baseURL || !config.asr.apiKey || !config.asr.model.trim()) {
    throw new Error('ASR configuration is incomplete')
  }

  const client = createClient(config.asr.apiKey, config.asr.baseURL)
  await client.audio.transcriptions.create({
    file: await toFile(createTestWav(), 'llm-connection-test.wav', { type: 'audio/wav' }),
    model: config.asr.model,
    response_format: 'json',
  })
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

export async function testLlmConnections(
  service?: LlmServiceName
): Promise<LlmConnectionTestResult> {
  const config = await readRuntimeLlmConfiguration()
  let embeddingResult: LlmConnectionTestResult['embedding']
  const tests: Record<LlmServiceName, () => Promise<void>> = {
    chat: () => testChatConnection(config),
    asr: () => testAsrConnection(config),
    tts: testTtsConnection,
    embedding: async () => {
      embeddingResult = await testEmbeddingConnection(config)
    },
  }
  const services = service ? [service] : (Object.keys(tests) as LlmServiceName[])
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
