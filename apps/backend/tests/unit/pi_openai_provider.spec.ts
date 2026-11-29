import { test } from '@japa/runner'

import { createAiPrivacySession } from '#ai/agent/pi/privacy_boundary'
import { createPiModels } from '#ai/agent/pi/provider'

test.group('Pi OpenAI provider', () => {
  test('sends the configured model through OpenAI Chat Completions', async ({ assert }) => {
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
        contextWindow: 128_000,
        maxTokens: 16_000,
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
        maxTokens: 16,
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
    assert.equal(authorization, 'Bearer no-key')
    assert.equal(response.stopReason, 'stop')
    assert.equal(response.content.find((part) => part.type === 'text')?.text, 'OK')
  })
})
