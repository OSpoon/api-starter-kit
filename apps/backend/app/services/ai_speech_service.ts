import { openAsBlob } from 'node:fs'

import logger from '@adonisjs/core/services/logger'

import { assertOutboundUrlAllowed } from '#security/outbound_url_guard'
import { readAsrConfiguration, readTtsConfiguration } from '#services/llm_configuration_service'

export class AiSpeechConfigurationError extends Error {
  constructor() {
    super('语音服务尚未配置')
    this.name = 'AiSpeechConfigurationError'
  }
}

const AUDIO_MIME_TYPES: Record<string, string> = {
  webm: 'audio/webm',
  ogg: 'audio/ogg',
  flac: 'audio/flac',
  wav: 'audio/wav',
  mp3: 'audio/mpeg',
  m4a: 'audio/mp4',
  mp4: 'audio/mp4',
  mpeg: 'audio/mpeg',
  mpga: 'audio/mpeg',
}

export function getAudioMimeType(fileName: string) {
  const extension = fileName.toLowerCase().split('.').pop() ?? ''
  return AUDIO_MIME_TYPES[extension] ?? 'application/octet-stream'
}

async function speechRequest(
  service: 'asr' | 'tts',
  url: string,
  headers: Record<string, string>,
  body: FormData | string,
  parent?: AbortSignal
) {
  const started = performance.now()
  await assertOutboundUrlAllowed(url, { allowHttp: true, allowPrivate: true })
  const timeout = AbortSignal.timeout(service === 'tts' ? 300000 : 120000)
  const signal = parent ? AbortSignal.any([parent, timeout]) : timeout
  let status: number | undefined
  let size = 0
  const limit = service === 'tts' ? 20 * 1024 * 1024 : 256 * 1024
  try {
    const response = await fetch(url, {
      method: 'POST',
      body,
      signal,
      redirect: 'error',
      headers,
    })
    status = response.status
    const type = response.headers.get('content-type')?.split(';')[0]?.trim().toLowerCase()
    if (
      !response.ok ||
      !response.body ||
      Number(response.headers.get('content-length')) > limit ||
      (service === 'tts' &&
        type !== 'audio/mpeg' &&
        type !== 'audio/mp3' &&
        type !== 'application/octet-stream')
    ) {
      await response.body?.cancel()
      throw new Error('Invalid speech response')
    }
    const chunks: Uint8Array[] = []
    for await (const chunk of response.body) {
      size += chunk.byteLength
      if (size > limit) throw new Error('Speech response too large')
      chunks.push(chunk)
    }
    if (!size) throw new Error('Empty speech response')
    logger.info(
      { serviceType: service, status, size, durationMs: Math.round(performance.now() - started) },
      'Speech request completed'
    )
    return Buffer.concat(chunks, size)
  } catch (error) {
    logger.warn(
      {
        serviceType: service,
        status,
        size,
        cancelled: parent?.aborted,
        timedOut: timeout.aborted,
        durationMs: Math.round(performance.now() - started),
        err: error,
      },
      'Speech request failed'
    )
    throw error
  }
}

export async function transcribeAudioFile(
  file: Blob,
  fileName: string,
  signal?: AbortSignal,
  probe = false
) {
  const asr = await readAsrConfiguration()
  if (!asr.baseURL || !asr.model.trim()) throw new AiSpeechConfigurationError()
  const form = new FormData()
  form.append('file', file, fileName)
  form.append('model', asr.model)
  form.append('response_format', 'json')
  const result = await speechRequest(
    'asr',
    asr.baseURL.replace(/\/+$/, '') + '/audio/transcriptions',
    asr.apiKey ? { Authorization: 'Bearer ' + asr.apiKey } : {},
    form,
    signal
  )
  try {
    const data: unknown = JSON.parse(result.toString('utf8'))
    if (
      !data ||
      typeof data !== 'object' ||
      !('text' in data) ||
      typeof data.text !== 'string' ||
      (!probe && !data.text.trim())
    )
      throw new Error('Invalid ASR transcription')
    return data.text.trim()
  } catch (error) {
    logger.warn({ err: error }, 'Invalid ASR transcription')
    throw new Error('Invalid ASR transcription')
  }
}

export async function transcribeAudio(
  filePath: string,
  fileName: string,
  mimeType: string,
  signal?: AbortSignal
) {
  return transcribeAudioFile(await openAsBlob(filePath, { type: mimeType }), fileName, signal)
}

export async function synthesizeAiChatSpeech(text: string, signal?: AbortSignal) {
  const tts = await readTtsConfiguration()
  if (!tts.baseURL || !tts.model.trim()) throw new AiSpeechConfigurationError()
  if (tts.model === 'azure-speech') {
    const base = tts.baseURL.replace(/\/+$/, '')
    const locale = tts.voice?.match(/^([a-z]{2,3}-[A-Z]{2})(?:-[A-Za-z0-9]+)+$/)?.[1]
    if (
      !/^https:\/\/[a-z0-9-]+\.tts\.speech\.microsoft\.com(?:\/cognitiveservices\/v1)?$/.test(
        base
      ) ||
      !tts.apiKey ||
      !locale ||
      tts.cloning
    )
      throw new AiSpeechConfigurationError()

    const content = text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
    return speechRequest(
      'tts',
      new URL('/cognitiveservices/v1', base).href,
      {
        'Ocp-Apim-Subscription-Key': tts.apiKey,
        'Content-Type': 'application/ssml+xml',
        'X-Microsoft-OutputFormat': 'audio-24khz-48kbitrate-mono-mp3',
        'User-Agent': 'AssistantSpeech',
      },
      `<speak version="1.0" xmlns="http://www.w3.org/2001/10/synthesis" xml:lang="${locale}"><voice name="${tts.voice}">${content}</voice></speak>`,
      signal
    )
  }
  const audio = tts.referenceAudio
  if (tts.cloning && (!audio || !tts.referenceText)) throw new AiSpeechConfigurationError()
  return speechRequest(
    'tts',
    tts.baseURL.replace(/\/+$/, '') + '/audio/speech',
    {
      ...(tts.apiKey ? { Authorization: 'Bearer ' + tts.apiKey } : {}),
      'Content-Type': 'application/json',
      Accept: 'audio/mpeg',
    },
    JSON.stringify({
      model: tts.model,
      input: text,
      response_format: 'mp3',
      ...(tts.cloning
        ? { ref_audio: audio, ref_text: tts.referenceText }
        : tts.voice
          ? { voice: tts.voice }
          : {}),
    }),
    signal
  )
}
