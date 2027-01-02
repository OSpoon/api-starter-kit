import { test } from '@japa/runner'

import { createAiPrivacySession } from '#ai/agent/pi/privacy_boundary'
import { createPiModels } from '#ai/agent/pi/provider'

test.group('Pi OpenAI provider', () => {
  for (const [contextWindow, maxTokens] of [
    [128000, 16],
    [4096, 128],
    [4096, 1],
  ] as const) {
    test(`sends a ${maxTokens} token limit through OpenAI Chat Completions with a ${contextWindow} token window`, async ({
      assert,
    }) => {
      const providerId = 'test-openai'
      const modelId = 'test-model'
      let requestUrl = ''
      let requestBody: Record<string, unknown> = {}
      let authorization = ''
      const models = await createPiModels(
        {
          providerId,
          api: 'openai-completions',
          modelId,
          baseUrl: 'https://llm.example/v1',
          contextWindow,
          maxTokens: 1024,
          reasoning: false,
          reasoningLevel: 'off',
          cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
        },
        createAiPrivacySession(`provider-test:${crypto.randomUUID()}`)
      )
      const model = models.getModel(providerId, modelId)
      assert.isDefined(model)

      const response = await models.completeSimple(
        model!,
        { messages: [{ role: 'user', content: 'Reply with OK.', timestamp: Date.now() }] },
        {
          maxTokens,
          fetch: async (input, init) => {
            requestUrl = String(input)
            requestBody = JSON.parse(String(init?.body)) as Record<string, unknown>
            authorization = new Headers(init?.headers).get('authorization') ?? ''
            return new Response(
              'data: {"choices":[{"delta":{"content":"OK"},"finish_reason":null}]}\n\n' +
                'data: {"choices":[{"delta":{},"finish_reason":"stop"}]}\n\n' +
                'data: [DONE]\n\n',
              { status: 200, headers: { 'content-type': 'text/event-stream' } }
            )
          },
        }
      )

      assert.equal(requestUrl, 'https://llm.example/v1/chat/completions')
      assert.equal(requestBody.model, modelId)
      assert.equal(requestBody.max_tokens ?? requestBody.max_completion_tokens, maxTokens)
      assert.equal(authorization, 'Bearer no-key')
      assert.equal(response.stopReason, 'stop')
      assert.equal(response.content.find((part) => part.type === 'text')?.text, 'OK')
    })
  }

  test('estimates small-window headroom in tokens rather than UTF-8 bytes for CJK prompts', async ({
    assert,
  }) => {
    const providerId = 'test-openai'
    const modelId = 'test-model'
    let requestBody: Record<string, unknown> = {}
    const models = await createPiModels(
      {
        providerId,
        api: 'openai-completions',
        modelId,
        baseUrl: 'https://llm.example/v1',
        contextWindow: 4096,
        maxTokens: 1024,
        reasoning: false,
        reasoningLevel: 'off',
        cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
      },
      createAiPrivacySession(`provider-cjk-test:${crypto.randomUUID()}`)
    )
    const model = models.getModel(providerId, modelId)
    assert.isDefined(model)

    const cjkPrompt = '中文测试内容'.repeat(250) // ~4500 UTF-8 bytes, well under 4096 tokens
    await models.completeSimple(
      model!,
      { messages: [{ role: 'user', content: cjkPrompt, timestamp: Date.now() }] },
      {
        maxTokens: 256,
        fetch: async (_input, init) => {
          requestBody = JSON.parse(String(init?.body)) as Record<string, unknown>
          return new Response(
            'data: {"choices":[{"delta":{"content":"OK"},"finish_reason":null}]}\n\n' +
              'data: {"choices":[{"delta":{},"finish_reason":"stop"}]}\n\n' +
              'data: [DONE]\n\n',
            { status: 200, headers: { 'content-type': 'text/event-stream' } }
          )
        },
      }
    )

    assert.equal(requestBody.max_tokens ?? requestBody.max_completion_tokens, 256)
  })

  test('accounts for systemPrompt tokens when recalculating collapsed small-window limits', async ({
    assert,
  }) => {
    const providerId = 'test-openai'
    const modelId = 'test-model'
    let requestBody: Record<string, unknown> = {}
    const models = await createPiModels(
      {
        providerId,
        api: 'openai-completions',
        modelId,
        baseUrl: 'https://llm.example/v1',
        contextWindow: 4096,
        maxTokens: 1024,
        reasoning: false,
        reasoningLevel: 'off',
        cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
      },
      createAiPrivacySession(`provider-sysprompt-test:${crypto.randomUUID()}`)
    )
    const model = models.getModel(providerId, modelId)
    assert.isDefined(model)

    const longSystemPrompt = 's'.repeat(12_000) // ~3000 tokens
    await models.completeSimple(
      model!,
      {
        systemPrompt: longSystemPrompt,
        messages: [{ role: 'user', content: 'hi', timestamp: Date.now() }],
      },
      {
        maxTokens: 1024,
        fetch: async (_input, init) => {
          requestBody = JSON.parse(String(init?.body)) as Record<string, unknown>
          return new Response(
            'data: {"choices":[{"delta":{"content":"OK"},"finish_reason":null}]}\n\n' +
              'data: {"choices":[{"delta":{},"finish_reason":"stop"}]}\n\n' +
              'data: [DONE]\n\n',
            { status: 200, headers: { 'content-type': 'text/event-stream' } }
          )
        },
      }
    )

    const sentMaxTokens = Number(requestBody.max_tokens ?? requestBody.max_completion_tokens)
    assert.isAbove(sentMaxTokens, 1)
    assert.isAtMost(sentMaxTokens, 840)
  })
})
