import { mock } from 'node:test'

import {
  type AssistantMessage,
  createAssistantMessageEventStream,
  type Model,
  type ProviderStreams,
  type TranscriptContext,
} from '@earendil-works/pi-ai'
import { test } from '@japa/runner'

import {
  AiPrivacySession,
  clearAiPrivacySessions,
  createAiPrivacySession,
  releaseAiPrivacySession,
  withAiPrivacyBoundary,
} from '#ai/agent/pi/privacy_boundary'

test.group('AI privacy boundary', () => {
  test('sanitizes nested PII and credentials without changing local history', ({ assert }) => {
    const privacy = new AiPrivacySession('session-1', 'test-key')
    const original = {
      messages: [
        {
          role: 'toolResult',
          content: [{ type: 'text', text: 'Contact person@example.com' }],
          details: {
            fullName: 'Sensitive Person',
            email: 'person@example.com',
            apiToken: 'a-secret-value',
            log: 'Authorization: Bearer bearer-secret-value',
            environment: 'DB_PASS=config-pass PGPASSWORD=postgres-pass',
            'indexed person@example.com': 'email appears in an object key',
          },
        },
      ],
    }

    const request = privacy.prepareContext(original)
    const serialized = JSON.stringify(request)
    const systemPrompt = JSON.stringify(
      privacy.prepareContext({ systemPrompt: 'Follow person@example.com safely.', messages: [] })
    )

    assert.notInclude(serialized, 'Sensitive Person')
    assert.notInclude(serialized, 'person@example.com')
    assert.notInclude(serialized, 'a-secret-value')
    assert.notInclude(serialized, 'bearer-secret-value')
    assert.notInclude(serialized, 'config-pass')
    assert.notInclude(serialized, 'postgres-pass')
    assert.include(serialized, '{{PERSON_')
    assert.include(serialized, '{{EMAIL_')
    assert.include(serialized, '[REDACTED]')
    assert.equal(
      (privacy.restoreValue(request.messages[0].details) as Record<string, string>)[
        'indexed person@example.com'
      ],
      'email appears in an object key'
    )
    assert.notInclude(systemPrompt, 'person@example.com')
    assert.equal(original.messages[0].details.fullName, 'Sensitive Person')
    assert.equal(original.messages[0].details.email, 'person@example.com')
  })

  test('does not mask decimal metrics as phone numbers and tags IPv4 correctly', ({ assert }) => {
    const privacy = new AiPrivacySession('session-metrics', 'test-key')
    const prepared = JSON.stringify(
      privacy.prepareContext({
        messages: [
          {
            role: 'toolResult',
            content: [
              {
                type: 'text',
                text: JSON.stringify({
                  loadAverage: [2.345678901234568, 1.9876543210987654, 1.5],
                  host: '192.168.1.10',
                  phone: '13800138000',
                }),
              },
            ],
          },
        ],
      })
    )

    assert.include(prepared, '2.345678901234568')
    assert.include(prepared, '1.9876543210987654')
    assert.include(prepared, '{{IP_ADDRESS_')
    assert.include(prepared, '{{PHONE_')
  })

  test('restores repeated known PII, preserves env var names, ignores fake sentinels, and skips 13-digit epoch timestamps', ({
    assert,
  }) => {
    const privacy = new AiPrivacySession('session-regressions', 'test-key')
    privacy.prepareContext({ messages: [{ details: { fullName: 'Alice Example' } }] })

    // 1700000000004 is a 13-digit Unix ms timestamp that passes the Luhn check.
    const luhnTimestamp = '1700000000004'
    const prepared = JSON.stringify(
      privacy.prepareContext({
        messages: [
          {
            role: 'toolResult',
            content: [
              {
                type: 'text',
                text: `Alice Example met Alice Example at \u00000\u0000 DB_PASS=topsecret APP_WEBHOOK=https://hook.example/secret ts=${luhnTimestamp}`,
              },
            ],
            details: {
              webhookUrl: 'https://hooks.example.com/private',
              otp: '123456',
            },
          },
        ],
      })
    )

    assert.notInclude(prepared, 'Alice Example')
    assert.notInclude(prepared, 'topsecret')
    assert.notInclude(prepared, 'https://hook.example/secret')
    assert.notInclude(prepared, 'https://hooks.example.com/private')
    assert.notInclude(prepared, '123456')
    assert.include(prepared, 'DB_PASS=[REDACTED]')
    assert.include(prepared, 'APP_WEBHOOK=[REDACTED]')
    assert.include(prepared, `ts=${luhnTimestamp}`)
    assert.include(prepared, '\\u00000\\u0000')
    const placeholderMatches = prepared.match(/\{\{PERSON_[a-f0-9]{16}\}\}/g) ?? []
    assert.equal(placeholderMatches.length, 2)
    assert.equal(placeholderMatches[0], placeholderMatches[1])
  })

  test('redacts JSON-quoted credentials, Basic auth headers, and extended sensitive keys', async ({
    assert,
  }) => {
    const { redactAiAgentSensitiveText, redactAiAgentSensitiveValue } =
      await import('#ai/core/ai_agent_sensitive_data')
    const redactedText = redactAiAgentSensitiveText(
      '{"password":"secret","api_key":"k1","otp":"999999"} Authorization: Basic dXNlcjpwYXNz'
    )
    assert.notInclude(redactedText, 'secret')
    assert.notInclude(redactedText, '"k1"')
    assert.notInclude(redactedText, '999999')
    assert.notInclude(redactedText, 'dXNlcjpwYXNz')
    assert.include(redactedText, 'Basic [redacted]')
    assert.include(redactedText, '"password":"[redacted]"')
    const [jsonPart] = redactedText.split(' Authorization:')
    assert.deepEqual(JSON.parse(jsonPart), {
      password: '[redacted]',
      api_key: '[redacted]',
      otp: '[redacted]',
    })

    const redactedAuthJson = redactAiAgentSensitiveText('{"authorization": "Bearer abc"}')
    assert.deepEqual(JSON.parse(redactedAuthJson), { authorization: '[redacted]' })

    for (const prose of [
      'Basic usage and basic auth',
      'basic setup',
      'bearer token',
      'Bearer token is required',
      'rootPath: /tmp botProfile: default webhookType: slack errorRecovery: retry functionSignature: fn(a)',
    ]) {
      assert.equal(redactAiAgentSensitiveText(prose), prose, `expected prose unchanged: ${prose}`)
    }

    const privacy = new AiPrivacySession('session-json-and-prose', 'test-key')
    const preparedProse = privacy.prepareContext({
      messages: [
        {
          role: 'user',
          content: 'Basic usage and basic auth, basic setup, bearer token',
        },
        {
          role: 'toolResult',
          content: [{ type: 'text', text: '{"authorization": "Bearer abc"}' }],
          details: {
            rootPath: '/srv/app',
            snapshotPath: '/srv/snap',
            dotProduct: 0.9,
            notProvided: true,
            botProfile: 'default',
            botProvider: 'wecom',
            botPermissions: ['read'],
            webhookType: 'slack',
            webhookEnabled: true,
            errorRecovery: 'retry',
            functionSignature: 'fn(a, b)',
            cookieConsent: true,
            otpCode: '111222',
            totpSecret: 'totp-sec',
            recoveryCodes: ['rc-1'],
            webhookSecret: 'wh-sec',
            webhook_token: 'wh-tok',
            webhook_signature: 'wh-sig',
            sessionId: 'sid-1',
            set_cookie: 'a=1',
            cookie_header: 'b=2',
            session_cookie: 'c=3',
            'x-signature': 'xsig',
            hmac_signature: 'hsig',
            private_key: 'pk-1',
          },
        },
      ],
    })
    assert.equal(
      preparedProse.messages[0].content,
      'Basic usage and basic auth, basic setup, bearer token'
    )
    const authText = (preparedProse.messages[1].content as Array<{ text: string }>)[0].text
    assert.deepEqual(JSON.parse(authText), { authorization: '[REDACTED]' })
    const preparedDetails = preparedProse.messages[1].details as Record<string, unknown>
    for (const safeKey of [
      'rootPath',
      'snapshotPath',
      'dotProduct',
      'notProvided',
      'botProfile',
      'botProvider',
      'botPermissions',
      'webhookType',
      'webhookEnabled',
      'errorRecovery',
      'functionSignature',
      'cookieConsent',
    ]) {
      assert.notEqual(
        preparedDetails[safeKey],
        '[REDACTED]',
        `expected metadata key ${safeKey} to be preserved`
      )
    }
    for (const secretKey of [
      'otpCode',
      'totpSecret',
      'recoveryCodes',
      'webhookSecret',
      'webhook_token',
      'webhook_signature',
      'sessionId',
      'set_cookie',
      'cookie_header',
      'session_cookie',
      'x-signature',
      'hmac_signature',
      'private_key',
    ]) {
      assert.equal(
        preparedDetails[secretKey],
        '[REDACTED]',
        `expected secret key ${secretKey} to be redacted`
      )
    }

    const redactedValue = redactAiAgentSensitiveValue({
      passwd: 'p',
      privateKey: 'pk',
      cookie: 'c',
      recoveryCode: 'rc',
      recoveryCodes: ['rc1', 'rc2'],
      otp: '123',
      otpCode: '456',
      totp: '789',
      totpSecret: 'ts',
      signature: 'sig',
      'x-signature': 'xsig',
      hmac_signature: 'hsig',
      webhook_signature: 'wsig',
      webhookSecret: 'ws',
      webhook_token: 'wt',
      sessionId: 'sid',
      webhook: 'https://hook.example',
      rootPath: '/tmp',
      snapshotPath: '/snap',
      dotProduct: 1.5,
      notProvided: false,
      botProfile: 'assistant',
      botProvider: 'feishu',
      botPermissions: ['chat'],
      webhookType: 'custom',
      webhookEnabled: true,
      errorRecovery: 'backoff',
      functionSignature: 'run()',
      cookieConsent: true,
      safe: 'ok',
    }) as Record<string, unknown>
    for (const key of [
      'passwd',
      'privateKey',
      'cookie',
      'recoveryCode',
      'recoveryCodes',
      'otp',
      'otpCode',
      'totp',
      'totpSecret',
      'signature',
      'x-signature',
      'hmac_signature',
      'webhook_signature',
      'webhookSecret',
      'webhook_token',
      'sessionId',
      'webhook',
    ]) {
      assert.equal(redactedValue[key], '[redacted]', `expected ${key} to be redacted`)
    }
    for (const key of [
      'rootPath',
      'snapshotPath',
      'dotProduct',
      'notProvided',
      'botProfile',
      'botProvider',
      'botPermissions',
      'webhookType',
      'webhookEnabled',
      'errorRecovery',
      'functionSignature',
      'cookieConsent',
      'safe',
    ]) {
      assert.notEqual(redactedValue[key], '[redacted]', `expected ${key} NOT to be redacted`)
    }
    assert.equal(redactedValue.safe, 'ok')
  })

  test('exempts token-usage fields while redacting secret keys, headers, cookies, and quoted Bearer tokens', async ({
    assert,
  }) => {
    const { isSensitiveAiAgentKey, redactAiAgentSensitiveText } =
      await import('#ai/core/ai_agent_sensitive_data')

    for (const usageKey of [
      'maxTokens',
      'totalTokens',
      'promptTokens',
      'completionTokens',
      'tokenCount',
      'tokenLimit',
      'tokenBudget',
      'outputTokens',
      'inputTokens',
      'cachedTokens',
    ]) {
      assert.isFalse(isSensitiveAiAgentKey(usageKey), `expected ${usageKey} NOT to be sensitive`)
    }

    for (const secretKey of [
      'accessToken',
      'refreshToken',
      'authToken',
      'apiToken',
      'sessionToken',
      'csrfToken',
      'token',
      'resetToken',
      'bearerToken',
      'webhookToken',
      'passphrase',
      'authHeader',
      'auth_header',
      'dbPass',
      'db_pass',
      'smtpPass',
    ]) {
      assert.isTrue(isSensitiveAiAgentKey(secretKey), `expected ${secretKey} to be sensitive`)
    }

    for (const benignKey of ['bypass', 'compass', 'passed']) {
      assert.isFalse(isSensitiveAiAgentKey(benignKey), `expected ${benignKey} NOT to be sensitive`)
    }

    const headerLog = [
      'x-api-key: ak-123',
      'X-API-KEY: ak-456',
      'x-auth-token: at-123',
      'x-access-token: ac-123',
      'x-secret-key: sk-123',
      'x-hub-signature-256: sha256=deadbeef',
      'db_pass=supersecret',
      'password_hash=$2b$10$abcdef',
      'Authorization: Bearer "abc123"',
      'Cookie: sid=sess1; theme=dark; csrf=tok9',
      'Set-Cookie: sid=sess2; Path=/; HttpOnly',
      'bypass=true compass=north passed=true',
    ].join('\n')
    const redacted = redactAiAgentSensitiveText(headerLog)
    for (const secret of [
      'ak-123',
      'ak-456',
      'at-123',
      'ac-123',
      'sk-123',
      'deadbeef',
      'supersecret',
      '$2b$10$abcdef',
      'abc123',
      'sess1',
      'theme=dark',
      'tok9',
      'sess2',
    ]) {
      assert.notInclude(redacted, secret, `expected ${secret} to be redacted in:\n${redacted}`)
    }
    assert.include(redacted, 'Set-Cookie: [redacted]; Path=/; HttpOnly')
    assert.include(redacted, 'Cookie: [redacted]\nSet-Cookie:')
    assert.include(redacted, 'bypass=true compass=north passed=true')
  })

  test('uses session-scoped stable placeholders and restores only known PII', ({ assert }) => {
    const first = new AiPrivacySession('session-1', 'test-key')
    const sameScope = new AiPrivacySession('session-1', 'test-key')
    const otherScope = new AiPrivacySession('session-2', 'test-key')
    const input = { messages: [{ role: 'user', content: [{ email: 'person@example.com' }] }] }
    const firstPlaceholder = JSON.stringify(first.prepareContext(input)).match(
      /\{\{EMAIL_[^}]+/
    )?.[0]
    const samePlaceholder = JSON.stringify(sameScope.prepareContext(input)).match(
      /\{\{EMAIL_[^}]+/
    )?.[0]
    const otherPlaceholder = JSON.stringify(otherScope.prepareContext(input)).match(
      /\{\{EMAIL_[^}]+/
    )?.[0]

    assert.isDefined(firstPlaceholder)
    assert.equal(firstPlaceholder, samePlaceholder)
    assert.notEqual(firstPlaceholder, otherPlaceholder)
    assert.equal(first.restoreText(`${firstPlaceholder}}}`), 'person@example.com')
    assert.equal(first.restoreText('{{EMAIL_0000000000000000}}'), '{{EMAIL_0000000000000000}}')
    assert.equal(first.restoreText('[REDACTED]'), '[REDACTED]')

    const history = new AiPrivacySession('session-1', 'test-key')
    history.prepareContext({ messages: [{ details: { fullName: 'Sensitive Person' } }] })
    const laterRequest = JSON.stringify(
      history.prepareContext({ messages: [{ content: 'Sensitive Person is an administrator.' }] })
    )
    assert.notInclude(laterRequest, 'Sensitive Person')
    assert.include(laterRequest, '{{PERSON_')
  })

  test('keeps mappings in process memory across runs for the same conversation', ({ assert }) => {
    const scope = `privacy-cache-test-${Date.now()}`
    const first = createAiPrivacySession(scope)
    const prepared = first.prepareContext({ messages: [{ email: 'person@example.com' }] })
    const placeholder = JSON.stringify(prepared).match(/\{\{EMAIL_[a-f0-9]{16}\}\}/)?.[0]
    assert.isDefined(placeholder)
    if (!placeholder) return

    const nextRun = createAiPrivacySession(scope)
    assert.equal(nextRun.restoreText(placeholder), 'person@example.com')
    releaseAiPrivacySession(scope)
    assert.notStrictEqual(createAiPrivacySession(scope), first)
    releaseAiPrivacySession(scope)
  })

  test('direct AiPrivacySession instances do not evict cached conversation sessions', ({
    assert,
  }) => {
    clearAiPrivacySessions()
    try {
      const oldest = createAiPrivacySession('cached-0')
      for (let index = 1; index < 256; index++) createAiPrivacySession(`cached-${index}`)
      for (let index = 0; index < 300; index++) {
        new AiPrivacySession(`one-off-${index}`, 'test-key').prepareContext({
          messages: [{ email: `one-off-${index}@example.com` }],
        })
      }
      assert.strictEqual(createAiPrivacySession('cached-0'), oldest)
    } finally {
      clearAiPrivacySessions()
    }
  })

  test('evicts least-recently-used mappings without failing or leaking raw values', ({
    assert,
  }) => {
    const privacy = new AiPrivacySession('bounded', 'test-key')
    const first = privacy.prepareContext({ messages: [{ email: 'first@example.com' }] })
      .messages[0]!.email
    const second = privacy.prepareContext({ messages: [{ email: 'second@example.com' }] })
      .messages[0]!.email
    for (let index = 0; index < 4_095; index++) {
      if (index === 2_000) {
        // Touch first so it stays warm while second becomes the oldest entry.
        privacy.prepareContext({ messages: [{ email: 'first@example.com' }] })
      }
      privacy.prepareContext({ messages: [{ email: `person-${index}@example.com` }] })
    }
    // Session continues without throwing, keeps warm mappings, and drops the LRU entry.
    assert.equal(privacy.restoreText(first), 'first@example.com')
    assert.equal(privacy.restoreText(second), second)
    // Structured-only PERSON entries survive eviction by regex-reidentifiable EMAIL floods.
    const priority = new AiPrivacySession('priority', 'test-key')
    const person = priority.prepareContext({ messages: [{ fullName: 'Alice Example' }] })
      .messages[0]!.fullName
    for (let index = 0; index < 4_200; index++) {
      priority.prepareContext({ messages: [{ email: `flood-${index}@example.com` }] })
    }
    assert.equal(priority.restoreText(person), 'Alice Example')
    // Oversized single values remain masked deterministically without throwing.
    const oversized = new AiPrivacySession('oversized', 'test-key')
    const oversizedValue = 'x'.repeat(256 * 1024)
    const masked = oversized.prepareContext({ messages: [{ fullName: oversizedValue }] })
      .messages[0]!.fullName
    assert.match(masked, /^\{\{PERSON_[a-f0-9]{16}\}\}$/)
    assert.notInclude(masked, oversizedValue)
  })

  test('expires idle mappings with a timer and refreshes active cache entries', ({ assert }) => {
    clearAiPrivacySessions()
    mock.timers.enable({ apis: ['Date', 'setTimeout'] })
    try {
      const first = createAiPrivacySession('expiring')
      mock.timers.tick(23 * 60 * 60 * 1000)
      assert.strictEqual(createAiPrivacySession('expiring'), first)
      mock.timers.tick(23 * 60 * 60 * 1000)
      assert.strictEqual(createAiPrivacySession('expiring'), first)
      mock.timers.tick(25 * 60 * 60 * 1000)
      assert.notStrictEqual(createAiPrivacySession('expiring'), first)
    } finally {
      clearAiPrivacySessions()
      mock.timers.reset()
    }
  })

  test('sanitizes provider input and restores streamed text and tool arguments', async ({
    assert,
  }) => {
    const privacy = new AiPrivacySession('session-1', 'test-key')
    const source = createAssistantMessageEventStream()
    let sentContext: unknown
    const streams = {
      streamSimple(_model: Model<'openai-completions'>, context: TranscriptContext) {
        sentContext = context
        return source
      },
    } as unknown as ProviderStreams
    const model = {
      api: 'openai-completions',
      provider: 'test-provider',
      id: 'test-model',
    } as Model<'openai-completions'>
    const context = {
      messages: [{ role: 'user', content: 'Contact person@example.com' }],
    }
    const wrapped = withAiPrivacyBoundary(streams, privacy).streamSimple(
      model,
      context as never,
      {} as never
    )
    const sent = JSON.stringify(sentContext)
    const placeholder = sent.match(/\{\{EMAIL_[a-f0-9]{16}\}\}/)?.[0]
    assert.isDefined(placeholder)
    if (!placeholder) return

    const partialText = `Email ${placeholder}`
    const callArguments = { email: placeholder }
    const assistantMessage = {
      role: 'assistant',
      content: [
        { type: 'text', text: partialText },
        { type: 'toolCall', id: 'call-1', name: 'lookup', arguments: callArguments },
      ],
      api: 'openai-completions',
      provider: 'test-provider',
      model: 'test-model',
      usage: {
        input: 0,
        output: 0,
        cacheRead: 0,
        cacheWrite: 0,
        totalTokens: 0,
        cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 },
      },
      stopReason: 'stop',
      timestamp: Date.now(),
    } as AssistantMessage
    const [head, tail] = [
      partialText.slice(0, partialText.indexOf('{{')),
      partialText.slice(partialText.indexOf('{{')),
    ]

    source.push({
      type: 'text_delta',
      contentIndex: 0,
      delta: head,
      partial: { ...assistantMessage, content: [{ type: 'text', text: head }] },
    } as never)
    source.push({
      type: 'text_delta',
      contentIndex: 0,
      delta: tail,
      partial: assistantMessage,
    } as never)
    source.push({
      type: 'text_end',
      contentIndex: 0,
      content: partialText,
      partial: assistantMessage,
    } as never)
    source.push({
      type: 'toolcall_end',
      contentIndex: 1,
      toolCall: { id: 'call-1', name: 'lookup', arguments: callArguments },
      partial: assistantMessage,
    } as never)
    source.push({ type: 'done', message: assistantMessage } as never)
    source.end()

    const events = []
    for await (const event of wrapped) events.push(event)

    assert.notInclude(sent, 'person@example.com')
    assert.include(sent, placeholder)
    assert.equal(
      events
        .filter((event) => event.type === 'text_delta')
        .map((event) => (event.type === 'text_delta' ? event.delta : ''))
        .join(''),
      'Email person@example.com'
    )
    const done = events.find((event) => event.type === 'done')
    assert.isDefined(done)
    if (done?.type !== 'done') return
    assert.equal((done.message.content[0] as { text: string }).text, 'Email person@example.com')
    assert.deepEqual((done.message.content[1] as { arguments: unknown }).arguments, {
      email: 'person@example.com',
    })
  })
})
