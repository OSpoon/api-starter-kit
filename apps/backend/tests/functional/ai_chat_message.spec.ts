import { readFile } from 'node:fs/promises'

import testUtils from '@adonisjs/core/services/test_utils'
import db from '@adonisjs/lucid/services/db'
import openapi from '@foadonis/openapi/services/main'
import { test } from '@japa/runner'

import { createAiPrivacySession, releaseAiPrivacySession } from '#ai/agent/pi/privacy_boundary'
import { registerAiAgentRun, releaseAiAgentRun } from '#ai/runtime/ai_agent_run_registry'
import AiChatConversation from '#models/ai_chat_conversation'
import AiChatMessage from '#models/ai_chat_message'
import User from '#models/user'
import { generateInitialPassword } from '#security/user_credentials'
import { attachAiChatMessageImage } from '#services/ai_chat_image_service'
import {
  createAiChatPdfMessage,
  listAiChatPdfAttachments,
  readAiChatPdf,
} from '#services/ai_chat_pdf_service'
import { synthesizeAiChatSpeech } from '#services/ai_speech_service'
import { updateLlmConfiguration, updateTtsConfiguration } from '#services/llm_configuration_service'
import { updateMineruToken } from '#services/mineru_configuration_service'
import { serializeAiChatMessage } from '#transformers/ai_chat_transformer'

test.group('AI chat messages', (group) => {
  group.each.setup(() => testUtils.db().wrapInGlobalTransaction())

  test('persists an assistant chart for history and restricts attachment and image reads to its owner', async ({
    client,
    assert,
  }) => {
    const users = await User.createMany(
      ['owner', 'other'].map((name) => ({
        fullName: name,
        email: `${name}-${crypto.randomUUID()}@example.com`,
        password: generateInitialPassword(),
      }))
    )
    const [owner, other] = users as [User, User]
    const conversation = await AiChatConversation.create({ userId: owner.id, title: 'Chart' })
    const message = await AiChatMessage.create({
      conversationId: conversation.id,
      role: 'assistant',
      content: 'Sales rose.',
    })
    const image = Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aX1sAAAAASUVORK5CYII=',
      'base64'
    )
    const input = { messageId: message.id, conversationId: conversation.id, userId: owner.id }
    assert.isFalse(await attachAiChatMessageImage({ ...input, userId: other.id }, image))
    assert.isTrue(await attachAiChatMessageImage(input, image))
    assert.isFalse(await attachAiChatMessageImage(input, image))
    await message.refresh()
    assert.deepEqual(message.imageData, image)
    assert.deepEqual(serializeAiChatMessage(message).image, { mimeType: 'image/png' })
    const path = `/api/v1/ai-chat/conversations/${conversation.id}/messages/${message.id}/image`
    const ownerAccess = await User.accessTokens.create(owner)
    const otherAccess = await User.accessTokens.create(other)
    const ownerToken = ownerAccess.value!.release()
    const otherToken = otherAccess.value!.release()
    const allowed = await client.get(path).bearerToken(ownerToken)
    allowed.assertStatus(200)
    assert.include(allowed.header('content-type') ?? '', 'image/png')
    assert.equal(allowed.header('cache-control'), 'private, no-store')
    const denied = await client.get(path).bearerToken(otherToken)
    denied.assertStatus(404)
    const anonymous = await client.get(path)
    anonymous.assertStatus(401)
    const history = await client
      .get(`/api/v1/ai-chat/conversations/${conversation.id}`)
      .bearerToken(ownerToken)
    history.assertStatus(200)
    assert.include(JSON.stringify(history.body()), 'image/png')
    assert.notInclude(JSON.stringify(history.body()), image.toString('base64'))
  })

  test('only the owner can delete a conversation, stopping its run and releasing privacy state', async ({
    client,
    assert,
  }) => {
    const owner = await User.create({
      fullName: 'Conversation owner',
      email: `owner-${crypto.randomUUID()}@example.com`,
      password: generateInitialPassword(),
    })
    const other = await User.create({
      fullName: 'Other',
      email: `other-${crypto.randomUUID()}@example.com`,
      password: generateInitialPassword(),
    })
    const conversation = await AiChatConversation.create({ userId: owner.id, title: 'Lifecycle' })
    const scope = `ai-chat:${conversation.id}`
    const privacy = createAiPrivacySession(scope)
    const path = `/api/v1/ai-chat/conversations/${conversation.id}`
    let stopped = false
    const agentRunId = crypto.randomUUID()
    registerAiAgentRun({
      conversationId: conversation.id,
      userId: owner.id,
      agentRunId,
      control: {
        steer: async () => {},
        followUp: async () => {},
        abort: () => {
          stopped = true
          releaseAiAgentRun(conversation.id, owner.id, agentRunId)
        },
      },
    })
    try {
      const otherToken = await User.accessTokens.create(other)
      const denied = await client.delete(path).bearerToken(otherToken.value!.release())
      denied.assertStatus(404)
      assert.isFalse(stopped)
      assert.strictEqual(createAiPrivacySession(scope), privacy)
      const ownerToken = await User.accessTokens.create(owner)
      const deleted = await client.delete(path).bearerToken(ownerToken.value!.release())
      deleted.assertStatus(200)
      deleted.assertBodyContains({ data: { id: conversation.id, deleted: true } })
      assert.isTrue(stopped)
      assert.isNull(await AiChatConversation.find(conversation.id))
      assert.notStrictEqual(createAiPrivacySession(scope), privacy)
    } finally {
      releaseAiAgentRun(conversation.id, owner.id, agentRunId)
      releaseAiPrivacySession(scope)
    }
  })

  test('validates speech requests and documents the binary TTS response', async ({
    client,
    assert,
  }) => {
    const unauthenticated = await client.post('/api/v1/ai-chat/speech').json({ messageId: 1 })
    unauthenticated.assertStatus(401)

    const user = await User.create({
      fullName: 'TTS request test',
      email: `tts-${crypto.randomUUID()}@example.com`,
      password: generateInitialPassword(),
    })
    const accessToken = await User.accessTokens.create(user)
    const token = accessToken.value!.release()
    const invalid = await client
      .post('/api/v1/ai-chat/speech')
      .bearerToken(token)
      .json({ messageId: 0 })
    invalid.assertStatus(422)

    const conversation = await AiChatConversation.create({ userId: user.id, title: 'TTS' })
    const reply = await AiChatMessage.create({
      conversationId: conversation.id,
      role: 'assistant',
      content: '**你好**，阿哲。',
    })
    const prompt = await AiChatMessage.create({
      conversationId: conversation.id,
      role: 'user',
      content: 'hello',
    })
    const other = await User.create({
      fullName: 'Other',
      email: 'other-' + crypto.randomUUID() + '@example.com',
      password: generateInitialPassword(),
    })
    const otherToken = await User.accessTokens.create(other)
    const denied = await client
      .post('/api/v1/ai-chat/speech')
      .bearerToken(otherToken.value!.release())
      .json({ messageId: reply.id })
    denied.assertStatus(404)
    const notAssistant = await client
      .post('/api/v1/ai-chat/speech')
      .bearerToken(token)
      .json({ messageId: prompt.id })
    notAssistant.assertStatus(404)
    const referenceAudio = Buffer.from('synthetic-reference-audio')
    await updateTtsConfiguration({
      apiKey: 'synthetic-tts-secret',
      baseUrl: 'http://tts.example.test/v1',
      model: 'Breeze-TTS-2-mlx-4bit',
      referenceAudio: { data: referenceAudio, extension: 'wav' },
      referenceText: 'reference transcript',
    })
    const originalFetch = globalThis.fetch
    globalThis.fetch = async (input, init) => {
      assert.equal(String(input), 'http://tts.example.test/v1/audio/speech')
      assert.equal(new Headers(init?.headers).get('Authorization'), 'Bearer synthetic-tts-secret')
      const { ref_audio: referenceAudioBase64, ...body } = JSON.parse(String(init?.body)) as Record<
        string,
        string
      >
      assert.deepEqual(body, {
        model: 'Breeze-TTS-2-mlx-4bit',
        input: '你好，阿哲。',
        ref_text: 'reference transcript',
        response_format: 'mp3',
      })
      assert.equal(referenceAudioBase64, referenceAudio.toString('base64'))
      return new Response(Buffer.from('synthetic-mp3'), {
        headers: { 'Content-Type': 'audio/mpeg' },
      })
    }
    try {
      const generated = await client
        .post('/api/v1/ai-chat/speech')
        .bearerToken(token)
        .json({ messageId: reply.id })
      generated.assertStatus(200)
      assert.include(generated.header('content-type') ?? '', 'audio/mpeg')
      assert.equal(generated.header('cache-control'), 'no-store')
    } finally {
      globalThis.fetch = originalFetch
    }
    const document = await openapi.buildDocument()
    const asr = document.paths['/api/v1/embed/ai-chat/transcribe']?.post
    assert.include(JSON.stringify(asr?.requestBody), 'multipart/form-data')
    assert.isDefined(asr?.responses['502'])
    assert.isDefined(asr?.responses['503'])
    if (process.env.OPENAPI_DOCS_ENABLED === 'true') {
      const docs = await client.get('/api-docs.json')
      docs.assertStatus(200)
      const published = docs.body() as typeof document
      for (const mode of ['embed', 'integrations']) {
        const prefix = '/api/v1/' + mode + '/ai-chat/'
        for (const method of ['transcribe', 'speech']) {
          const endpoint = published.paths[prefix + method]?.post
          assert.deepEqual(
            endpoint?.security,
            mode === 'embed'
              ? [{ integrationApiKey: [], embedSession: [] }]
              : [{ integrationApiKey: [] }]
          )
          assert.include(
            JSON.stringify(endpoint?.requestBody),
            method === 'speech' ? 'messageId' : 'multipart/form-data'
          )
        }
      }
    }
    const operation = document.paths['/api/v1/embed/ai-chat/speech']?.post
    assert.isDefined(operation)
    assert.include(JSON.stringify(operation?.requestBody), 'messageId')
    assert.isDefined(operation?.responses['404'])
    assert.include(JSON.stringify(operation?.responses['200']), 'audio/mpeg')
    assert.include(JSON.stringify(operation?.responses['200']), 'binary')
    assert.isDefined(operation?.responses['429'])
    assert.isDefined(operation?.responses['502'])
    assert.isDefined(operation?.responses['503'])
  })

  test('sends escaped Azure SSML only to regional Speech endpoints', async ({ assert }) => {
    const config = {
      model: 'azure-speech',
      baseUrl: 'https://eastus.tts.speech.microsoft.com',
      voice: 'zh-CN-XiaoxiaoNeural',
      apiKey: 'synthetic-key',
    }
    const original = globalThis.fetch
    let calls = 0
    try {
      globalThis.fetch = async (url, init) => {
        calls++
        assert.equal(String(url), config.baseUrl + '/cognitiveservices/v1')
        const headers = new Headers(init?.headers)
        assert.isFalse(headers.has('Authorization'))
        assert.equal(headers.get('Ocp-Apim-Subscription-Key'), config.apiKey)
        assert.equal(headers.get('Content-Type'), 'application/ssml+xml')
        assert.include(headers.get('X-Microsoft-OutputFormat') ?? '', 'mono-mp3')
        assert.include(String(init?.body), 'xml:lang="zh-CN"')
        assert.include(
          String(init?.body),
          '<voice name="zh-CN-XiaoxiaoNeural">你好 &amp; &lt;break/&gt;</voice>'
        )
        return new Response('audio', { headers: { 'Content-Type': 'audio/mpeg' } })
      }
      await updateTtsConfiguration(config)
      const audio = await synthesizeAiChatSpeech('你好 & <break/>')
      assert.equal(audio.toString(), 'audio')
      for (const invalid of [
        { voice: 'zh-CN-X"/>' },
        { baseUrl: config.baseUrl + '.example.org' },
        { voice: '' },
      ]) {
        await updateTtsConfiguration({ ...config, ...invalid })
        await assert.rejects(() => synthesizeAiChatSpeech('hi'), /语音服务尚未配置/)
      }
      assert.equal(calls, 1)
    } finally {
      globalThis.fetch = original
    }
  })

  test('uses preset speech without credentials, bounds output and handles cancellation', async ({
    assert,
  }) => {
    await updateTtsConfiguration({
      model: 'local',
      baseUrl: 'http://localhost:8001/v1',
      voice: 'alloy',
    })
    const original = globalThis.fetch
    try {
      globalThis.fetch = async (_, init) => {
        assert.isFalse(new Headers(init?.headers).has('Authorization'))
        const payload = JSON.parse(String(init?.body))
        assert.deepEqual(payload, {
          model: 'local',
          voice: 'alloy',
          input: 'hi',
          response_format: 'mp3',
        })
        return new Response('audio', { headers: { 'Content-Type': 'audio/mpeg' } })
      }
      const result = await synthesizeAiChatSpeech('hi')
      assert.equal(result.toString(), 'audio')
      await updateTtsConfiguration({ model: 'local' })
      globalThis.fetch = async (_, init) => {
        assert.deepEqual(JSON.parse(String(init?.body)), {
          model: 'local',
          input: 'hi',
          response_format: 'mp3',
        })
        return new Response('audio', { headers: { 'Content-Type': 'audio/mpeg' } })
      }
      await synthesizeAiChatSpeech('hi')
      globalThis.fetch = async () =>
        new Response(
          new ReadableStream({
            start(controller) {
              const block = new Uint8Array(1024 * 1024)
              for (let i = 0; i < 21; i++) controller.enqueue(block)
              controller.close()
            },
          }),
          { headers: { 'Content-Type': 'audio/mpeg' } }
        )
      await assert.rejects(() => synthesizeAiChatSpeech('hi'), /too large/)
      globalThis.fetch = async (_, init) => {
        init?.signal?.throwIfAborted()
        throw new Error('not cancelled')
      }
      await assert.rejects(() => synthesizeAiChatSpeech('hi', AbortSignal.abort()), /aborted/i)
    } finally {
      globalThis.fetch = original
    }
  })

  test('keeps ASR provider errors private and supports a local endpoint', async ({
    client,
    assert,
  }) => {
    const actor = await User.create({
      fullName: 'ASR',
      email: 'asr-' + crypto.randomUUID() + '@example.com',
      password: generateInitialPassword(),
    })
    const bearer = await User.accessTokens.create(actor)
    const token = bearer.value!.release()
    await updateLlmConfiguration({
      service: 'asr',
      asrBaseUrl: 'http://localhost:8001/v1',
      asrModel: 'local',
    })
    const original = globalThis.fetch
    const send = () =>
      client
        .post('/api/v1/ai-chat/transcribe')
        .bearerToken(token)
        .file('audio', Buffer.from('RIFF0000WAVEfmt '), {
          filename: 'sample.wav',
          contentType: 'audio/wav',
        })
    try {
      globalThis.fetch = async () => new Response('private-provider-error', { status: 500 })
      const failed = await send()
      failed.assertStatus(502)
      assert.notInclude(JSON.stringify(failed.body()), 'private-provider-error')
      globalThis.fetch = async () => Response.json({ text: 'hello' })
      const ok = await send()
      ok.assertStatus(200)
      ok.assertBodyContains({ data: { text: 'hello' } })
    } finally {
      globalThis.fetch = original
    }
  })

  test('uses MinerU only for authorized PDF reads and reuses cached text in the same conversation', async ({
    assert,
  }) => {
    const user = await User.create({
      fullName: 'PDF attachment test',
      email: `ai-pdf-${crypto.randomUUID()}@example.com`,
      password: generateInitialPassword(),
    })
    const conversation = await AiChatConversation.create({ userId: user.id, title: 'PDF' })
    const pdf = Buffer.from('%PDF-1.7 test')
    const attachment = await createAiChatPdfMessage(conversation.id, 'Read this', 'test.pdf', pdf)
    const scope = { conversationId: conversation.id, userId: user.id }
    const archive = await readFile(new URL('../fixtures/mineru/pdf-result.zip', import.meta.url))
    const originalFetch = globalThis.fetch
    const requests: string[] = []
    let failFirstPoll = true
    await updateMineruToken('test-token')

    globalThis.fetch = async (url, options) => {
      const address = new URL(String(url))
      const headers = new Headers(options?.headers)
      requests.push(address.hostname)
      if (address.pathname === '/api/v4/file-urls/batch') {
        assert.equal(headers.get('Authorization'), 'Bearer test-token')
        assert.include(String(options?.body), 'attachment.pdf')
        return Response.json({
          code: 0,
          data: {
            batch_id: 'test-batch',
            file_urls: ['https://mineru.oss-cn-shanghai.aliyuncs.com/fixture'],
          },
        })
      }
      if (address.hostname === 'mineru.oss-cn-shanghai.aliyuncs.com') {
        assert.equal(options?.method, 'PUT')
        assert.isFalse(headers.has('Authorization'))
        assert.deepEqual(Buffer.from(options?.body as Uint8Array), pdf)
        return new Response(null)
      }
      if (address.pathname === '/api/v4/extract-results/batch/test-batch') {
        assert.equal(headers.get('Authorization'), 'Bearer test-token')
        if (failFirstPoll) {
          failFirstPoll = false
          return new Response(null, { status: 503 })
        }
        return Response.json({
          code: 0,
          data: {
            extract_result: [
              {
                data_id: String(attachment.id),
                state: 'done',
                full_zip_url: 'https://cdn-mineru.openxlab.org.cn/fixture.zip',
              },
            ],
          },
        })
      }
      assert.equal(address.hostname, 'cdn-mineru.openxlab.org.cn')
      assert.isFalse(headers.has('Authorization'))
      return new Response(new Uint8Array(archive))
    }

    try {
      assert.deepEqual(serializeAiChatMessage(attachment).pdf, { name: 'test.pdf' })
      assert.deepEqual(await listAiChatPdfAttachments(conversation.id, user.id), {
        items: [{ attachmentId: attachment.id, name: 'test.pdf' }],
        nextOffset: null,
      })
      await assert.rejects(() =>
        readAiChatPdf({ ...scope, conversationId: conversation.id + 1 }, attachment.id, 0)
      )
      await assert.rejects(() => readAiChatPdf({ ...scope, userId: user.id + 1 }, attachment.id, 0))
      assert.lengthOf(requests, 0)
      await assert.rejects(() => readAiChatPdf(scope, attachment.id, 0))
      assert.lengthOf(requests, 3)
      await updateMineruToken('rotated-web-token')
      const result = await readAiChatPdf(scope, attachment.id, 0)
      assert.equal(result.state, 'ready')
      if (result.state !== 'ready') throw new Error('Expected parsed PDF')
      assert.isTrue(result.markdown.startsWith('# Example PDF'))
      assert.equal(result.markdown.length, 6000)
      assert.equal(result.nextOffset, 6000)
      const batch = await db
        .from('ai_chat_pdf_attachments')
        .where('message_id', attachment.id)
        .first()
      assert.isNull(batch.batch_token)
      assert.lengthOf(requests, 5)
      const cached = await readAiChatPdf(scope, attachment.id, 6000)
      assert.equal(cached.state, 'ready')
      assert.lengthOf(requests, 5)
    } finally {
      globalThis.fetch = originalFetch
    }
  })

  test('rejects PDF uploads without explicit MinerU consent', async ({ client }) => {
    const user = await User.create({
      fullName: 'PDF consent test',
      email: `pdf-consent-${crypto.randomUUID()}@example.com`,
      password: generateInitialPassword(),
    })
    const conversation = await AiChatConversation.create({ userId: user.id, title: 'PDF' })
    const token = await User.accessTokens.create(user)
    const path = `/api/v1/ai-chat/conversations/${conversation.id}/messages`
    const response = await client
      .post(path)
      .bearerToken(token.value!.release())
      .file('pdf', Buffer.from('%PDF-1.7 test'), {
        filename: 'test.pdf',
        contentType: 'application/pdf',
      })
    response.assertStatus(422)
  })

  test('stores citations with quoted knowledge excerpts as JSON', async ({ assert }) => {
    const user = await User.create({
      fullName: 'AI Chat User',
      email: `ai-chat-${Date.now()}@example.com`,
      password: generateInitialPassword(),
    })
    const conversation = await AiChatConversation.create({
      userId: user.id,
      title: 'Knowledge question',
    })
    const citations = [
      {
        documentId: 1,
        chunkId: 2,
        title: 'README',
        excerpt: '菜单与面包屑均来自路由 `meta` 定义，包含“引用”。',
      },
    ]

    const message = await AiChatMessage.create({
      conversationId: conversation.id,
      role: 'assistant',
      content: '请参考 README。',
      citations,
    })
    const persistedMessage = await AiChatMessage.findOrFail(message.id)

    assert.deepEqual(persistedMessage.citations, citations)
  })

  test('stores sanitized runtime details for historical assistant messages', async ({ assert }) => {
    const user = await User.create({
      fullName: 'AI Runtime User',
      email: `ai-runtime-${Date.now()}@example.com`,
      password: generateInitialPassword(),
    })
    const conversation = await AiChatConversation.create({
      userId: user.id,
      title: 'Runtime details',
    })
    const runtimeDetails = [
      {
        kind: 'model_text' as const,
        callId: 'model-response-1',
        text: '正在检查工具结果。',
      },
      {
        kind: 'tool' as const,
        name: 'run_registered_query',
        state: 'done' as const,
        callId: 'call-1',
        startedAt: 1_760_000_000_000,
        displayName: 'System data query',
        durationMs: 23,
        detail: { resultCount: 1 },
      },
      {
        kind: 'phase' as const,
        name: 'model_response' as const,
        state: 'done' as const,
        callId: 'model-response-1',
        startedAt: 1_760_000_000_000,
        durationMs: 1_200,
        outcome: 'final_response' as const,
      },
      {
        kind: 'plan' as const,
        steps: [
          {
            key: 'identify_target',
            state: 'done' as const,
            startedAt: 1_760_000_000_000,
            durationMs: 800,
          },
        ],
      },
      {
        kind: 'run' as const,
        state: 'error' as const,
        durationMs: 1_500,
        usage: {
          inputTokens: 0,
          outputTokens: 0,
          modelCalls: 2,
          totalTokens: 120,
          compactionCalls: 1,
        },
      },
    ]

    const message = await AiChatMessage.create({
      conversationId: conversation.id,
      role: 'assistant',
      content: '查询完成。',
      runtimeDetails,
    })
    const persistedMessage = await AiChatMessage.findOrFail(message.id)

    assert.deepEqual(persistedMessage.runtimeDetails, runtimeDetails)
  })

  test('rejects persisted citations with the wrong JSON shape', async ({ assert }) => {
    const user = await User.create({
      fullName: 'Invalid Citation User',
      email: `invalid-citations-${Date.now()}@example.com`,
      password: generateInitialPassword(),
    })
    const conversation = await AiChatConversation.create({ userId: user.id, title: 'Invalid JSON' })
    const message = await AiChatMessage.create({
      conversationId: conversation.id,
      role: 'assistant',
      content: 'Malformed persisted data',
      citations: [],
    })
    await db
      .from('ai_chat_messages')
      .where('id', message.id)
      .update({ citations: JSON.stringify({ invalid: true }) })

    await assert.rejects(() => AiChatMessage.findOrFail(message.id), /citations/)

    await db
      .from('ai_chat_messages')
      .where('id', message.id)
      .update({ citations: JSON.stringify([]), runtime_details: JSON.stringify([null]) })

    await assert.rejects(() => AiChatMessage.findOrFail(message.id), /runtime_details/)
  })
})
