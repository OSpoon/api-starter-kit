import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'

import { createJiti } from 'jiti'

const root = new URL('..', import.meta.url).pathname.replace(/\/$/, '')
const approvalLocales = await Promise.all(
  ['zh-CN', 'en'].map(
    async (locale) =>
      JSON.parse(await readFile(`${root}/src/locales/${locale}.json`, 'utf8')).ai_chat.approval
  )
)
const jiti = createJiti(import.meta.url, {
  alias: {
    '@': `${root}/src`,
  },
})

const { validatePasswordChange } = await jiti.import(
  `${root}/src/features/account/change-password-form.ts`
)
const { streamAiAgentActionConfirmation, streamAiChatMessage } = await jiti.import(
  '@api-starter-kit/ai-chat/api'
)
const { applyAiChatStreamEvent } = await jiti.import(
  '@api-starter-kit/ai-chat/stream/ai_chat_stream_event_reducer'
)
const { useAiChatStream } = await jiti.import(
  '@api-starter-kit/ai-chat/composables/useAiChatStream'
)
const { computed, ref } = await jiti.import('vue')
const { formatAiChatMessagesAsMarkdown } = await jiti.import('@api-starter-kit/ai-chat/markdown')
const { hasAiChatAssistantFailure, hasAiChatConversationContent } = await jiti.import(
  '@api-starter-kit/ai-chat/conversation-state'
)
const { didReachMessageScrollerStart } = await jiti.import(
  '@api-starter-kit/ui/message-scroller/useMessageScroller'
)
const { buildListQuery } = await jiti.import(`${root}/src/lib/list-query.ts`)
const { formatBackendLogLine } = await jiti.import(`${root}/src/features/backend-logs/format.ts`)
const { buildLlmConfigurationUpdate, convertModelTokenAmount, hasUnsavedLlmConfiguration } =
  await jiti.import(`${root}/src/features/agent-config/form-state.ts`)
const { workbenchRoutes } = await jiti.import(`${root}/src/router/modules/workbench.ts`)
const { developmentWorkbenchRoutes } = await jiti.import(
  `${root}/src/router/modules/workbench-examples.ts`
)
const { findFirstAccessibleRoute } = await jiti.import(`${root}/src/router/route-access.ts`)

function createConversationConfirmationState(conversation) {
  const conversationRef = ref(conversation)
  return {
    conversation: conversationRef,
    confirmations: computed({
      get: () => conversationRef.value.confirmations ?? [],
      set: (confirmations) => {
        conversationRef.value = { ...conversationRef.value, confirmations }
      },
    }),
  }
}

test('AI chat approval menu translations are present beside approval card labels', () => {
  assert.equal(approvalLocales[0].ask_each_time, '请求批准')
  assert.equal(approvalLocales[0].session_auto, '自动批准')
  assert.equal(approvalLocales[1].ask_each_time, 'Request approval')
  assert.equal(approvalLocales[1].session_auto, 'Auto-approve')
})

test('password change validation covers required fields, mismatch, and strength', () => {
  assert.equal(
    validatePasswordChange({ currentPassword: '', newPassword: '', confirmPassword: '' }),
    'fill_all'
  )
  assert.equal(
    validatePasswordChange({
      currentPassword: 'old-password',
      newPassword: 'NewPassword1!',
      confirmPassword: 'NewPassword2!',
    }),
    'password_mismatch'
  )
  assert.equal(
    validatePasswordChange({
      currentPassword: 'old-password',
      newPassword: 'weak',
      confirmPassword: 'weak',
    }),
    'password_weak'
  )
  assert.equal(
    validatePasswordChange({
      currentPassword: 'old-password',
      newPassword: 'Velvet-Quartz-Lantern-8412!',
      confirmPassword: 'Velvet-Quartz-Lantern-8412!',
    }),
    null
  )
})

test('formats structured backend logs for terminal display and keeps raw lines as fallback', () => {
  const parsed = formatBackendLogLine(
    JSON.stringify({
      time: 1_700_000_000_123,
      level: 30,
      msg: 'HTTP request completed',
      requestId: 'req-1',
      request_id: 'req-1',
      status: 200,
    })
  )

  assert.equal(parsed.structured, true)
  assert.equal(parsed.level, 'info')
  assert.equal(parsed.message, 'HTTP request completed')
  assert.deepEqual(parsed.fields, [
    { key: 'requestId', value: '"req-1"' },
    { key: 'status', value: '200' },
  ])
  assert.equal(formatBackendLogLine('plain text').message, 'plain text')
})

test('AI stream rejects when the connection closes without a terminal event', async () => {
  const originalFetch = globalThis.fetch
  globalThis.fetch = async () =>
    new Response('event: delta\ndata: {"content":"partial"}\n\n', { status: 200 })

  try {
    await assert.rejects(
      streamAiChatMessage(null, 1, 'Hello', () => undefined),
      /terminal event/
    )
  } finally {
    globalThis.fetch = originalFetch
  }
})

test('AI stream sends a PDF and explicit MinerU consent as multipart', async () => {
  const originalFetch = globalThis.fetch
  const pdf = new File(['%PDF-1.7 example'], 'rates.pdf', { type: 'application/pdf' })
  globalThis.fetch = async (_url, options) => {
    assert.ok(options.body instanceof FormData)
    assert.equal(options.body.get('pdf').name, 'rates.pdf')
    assert.equal(options.body.get('pdfMineruConsent'), 'true')
    assert.equal(options.body.get('content'), 'Summarize the attachment')
    assert.equal(options.body.has('image'), false)
    return new Response(
      'event: done\ndata: {"conversation":{"id":1},"message":{"id":2},"confirmations":[]}\n\n'
    )
  }
  try {
    await streamAiChatMessage(null, 1, 'Summarize the attachment', () => {}, { pdf })
    assert.equal(hasAiChatConversationContent([{ content: '', pdf: { name: pdf.name } }]), true)
  } finally {
    globalThis.fetch = originalFetch
  }
})

test('AI stream accepts a terminal done event', async () => {
  const originalFetch = globalThis.fetch
  globalThis.fetch = async () =>
    new Response(
      'event: done\ndata: {"conversation":{"id":1},"message":{"id":2},"confirmations":[]}\n\n',
      { status: 200 }
    )
  const events = []

  try {
    await streamAiChatMessage(null, 1, 'Hello', (event) => events.push(event))
    assert.equal(events[0].type, 'done')
  } finally {
    globalThis.fetch = originalFetch
  }
})

test('AI timeline keeps the final model phase for replies without tool calls', () => {
  const message = { content: '', timeline: [] }
  const state = { runMeta: ref(null) }
  const send = (event) =>
    applyAiChatStreamEvent(
      event,
      message,
      state,
      () => {},
      () => {}
    )
  const phase = {
    type: 'agent_phase',
    name: 'model_response',
    callId: 'final-model-response',
    startedAt: 100,
  }
  send({ ...phase, state: 'running' })
  send({ ...phase, state: 'done', outcome: 'final_response', durationMs: 250 })
  send({ type: 'run', agentRunId: 'run-1', durationMs: 300, usage: { modelCalls: 1 } })

  assert.deepEqual(
    message.timeline.map(({ kind, durationMs }) => ({ kind, durationMs })),
    [
      { kind: 'phase', durationMs: 250 },
      { kind: 'run', durationMs: 300 },
    ]
  )
  assert.equal(message.timeline[0].outcome, 'final_response')
})

test('AI stream delivers model and safe built-in tool details', async () => {
  const originalFetch = globalThis.fetch
  globalThis.fetch = async () =>
    new Response(
      'event: agent_phase\ndata: {"name":"model_response","state":"running","callId":"model-response-1","startedAt":1050}\n\n' +
        'event: agent_phase\ndata: {"name":"model_response","state":"done","callId":"model-response-1","startedAt":1050,"durationMs":8400}\n\n' +
        'event: agent_status\ndata: {"name":"run_registered_query","state":"running","callId":"tool-call-1","startedAt":1100,"detail":{"parameterSummary":[{"name":"templateCode","type":"string"}]}}\n\n' +
        'event: agent_status\ndata: {"name":"run_registered_query","state":"done","callId":"tool-call-1","detail":{"resultCount":1}}\n\n' +
        'event: done\ndata: {"conversation":{"id":1},"message":{"id":2},"confirmations":[]}\n\n',
      { status: 200 }
    )
  const events = []

  try {
    await streamAiChatMessage(null, 1, 'Find a user', (event) => events.push(event))
    assert.deepEqual(
      events.map(({ type }) => type),
      ['agent_phase', 'agent_phase', 'agent_status', 'agent_status', 'done']
    )
    assert.equal(events[1].durationMs, 8400)
    assert.deepEqual(events[2].detail.parameterSummary, [{ name: 'templateCode', type: 'string' }])
    assert.equal(events[3].detail.resultCount, 1)
  } finally {
    globalThis.fetch = originalFetch
  }
})

test('AI stream reducer shares tool details and final text across send and confirmation streams', () => {
  const assistantMessage = { id: 'stream-1', role: 'assistant', content: '', timeline: [] }
  const state = { runMeta: ref(null), credentialDisclosure: ref(null) }
  const confirmations = []
  let updates = 0
  const updateAssistantMessage = () => updates++
  const onConfirmation = (confirmation) => confirmations.push(confirmation)

  for (const event of [
    { type: 'agent_status', name: 'tool', state: 'running', callId: 'tool-1' },
    { type: 'agent_status', name: 'tool', state: 'done', callId: 'tool-1' },
    {
      type: 'agent_model_text',
      callId: 'model-1',
      text: 'Calling tool',
      streaming: false,
      append: false,
    },
    { type: 'agent_model_text', callId: 'model-1', text: '…', streaming: false, append: true },
    { type: 'delta', content: 'Final answer' },
    { type: 'agent_confirmation', id: 7, action: 'test' },
  ]) {
    assert.equal(
      applyAiChatStreamEvent(
        event,
        assistantMessage,
        state,
        updateAssistantMessage,
        onConfirmation
      ),
      true
    )
  }

  assert.equal(assistantMessage.content, 'Final answer')
  assert.equal(assistantMessage.timeline.filter((item) => item.kind === 'tool').length, 1)
  assert.equal(
    assistantMessage.timeline.find((item) => item.kind === 'model_text').text,
    'Calling tool…'
  )
  assert.equal(assistantMessage.timeline.find((item) => item.kind === 'tool').state, 'done')
  assert.deepEqual(confirmations, [{ type: 'agent_confirmation', id: 7, action: 'test' }])
  assert.equal(updates, 5)
})

test('confirmation stream delivers status and assistant text before completion', async () => {
  const originalFetch = globalThis.fetch
  globalThis.fetch = async (_url, options) => {
    assert.equal(options.method, 'POST')
    assert.equal(new Headers(options.headers).get('Accept'), 'text/event-stream')
    return new Response(
      'event: agent_status\ndata: {"name":"confirmation_execution","state":"running","callId":"tool-call-2"}\n\n' +
        'event: agent_status\ndata: {"name":"confirmation_execution","state":"done","callId":"tool-call-2","detail":{"toolName":"run_registered_query"}}\n\n' +
        'event: delta\ndata: {"content":"操作完成"}\n\n' +
        'event: done\ndata: {"conversation":{"id":1},"message":{"id":2},"confirmations":[]}\n\n',
      { status: 200 }
    )
  }
  const events = []

  try {
    await streamAiAgentActionConfirmation(null, 1, 2, (event) => events.push(event))
    assert.deepEqual(
      events.map(({ type }) => type),
      ['agent_status', 'agent_status', 'delta', 'done']
    )
    assert.equal(events[0].callId, 'tool-call-2')
    assert.equal(events[1].callId, events[0].callId)
    assert.equal(events[1].detail.toolName, 'run_registered_query')
    assert.equal(events[2].content, '操作完成')
  } finally {
    globalThis.fetch = originalFetch
  }
})

test('session approval automatically confirms the next pending operation', async () => {
  const originalFetch = globalThis.fetch
  const now = '2026-10-26T00:00:00.000Z'
  const presentation = {
    title: 'Approve system query',
    summary: 'Read system data',
    targetLabel: 'system data',
    changes: [],
    impactLabel: 'Read only',
    approveLabel: 'Approve',
    cancelLabel: 'Cancel',
  }
  const previousConfirmation = {
    id: 1,
    messageId: 20,
    action: 'call_builtin_tool',
    status: 'confirmed',
    impact: 'standard',
    targetType: 'builtin_tool',
    targetId: 'run_registered_query',
    targetSummary: { toolName: 'run_registered_query' },
    changeSummary: [],
    expiresAt: null,
    presentation,
  }
  const nextConfirmation = {
    id: 2,
    messageId: 20,
    action: 'call_builtin_tool',
    status: 'pending',
    impact: 'standard',
    targetType: 'builtin_tool',
    targetId: 'run_registered_query',
    targetSummary: { toolName: 'run_registered_query' },
    changeSummary: [],
    expiresAt: '2026-10-26T00:10:00.000Z',
    presentation,
  }
  const assistantMessage = {
    id: 20,
    conversationId: 1,
    role: 'assistant',
    content: '我来查询系统数据。',
    citations: [],
    createdAt: now,
    updatedAt: now,
    timeline: [],
  }
  const conversation = {
    id: 1,
    title: '系统查询',
    approvalMode: 'session_auto',
    sessionAutoApprovalGranted: true,
    createdAt: now,
    updatedAt: now,
    messages: [assistantMessage],
    confirmations: [previousConfirmation],
  }
  const conversationState = createConversationConfirmationState(conversation)
  const approvalDismissed = ref(false)
  const state = {
    loading: ref(false),
    conversation: conversationState.conversation,
    conversations: ref([]),
    conversationPage: ref(1),
    conversationLastPage: ref(1),
    loadingConversations: ref(false),
    loadingOlderMessages: ref(false),
    streamingMessages: ref([]),
    streamingMessageId: ref(null),
    abortController: ref(null),
    stopPromise: ref(null),
    confirmations: conversationState.confirmations,
    pendingConfirmation: computed(() =>
      approvalDismissed.value
        ? null
        : ([...conversationState.confirmations.value]
            .sort((left, right) => left.id - right.id)
            .at(-1) ?? null)
    ),
    approvalDismissed,
    runMeta: ref(null),
  }
  const presented = []
  const visibleMessageIdsAtApproval = []
  const confirmationBodies = []
  let confirmationRequests = 0
  let conversationReads = 0
  let refreshes = 0
  let resolveAutomaticApproval
  const automaticApprovalFinished = new Promise((resolve) => {
    resolveAutomaticApproval = resolve
  })

  globalThis.fetch = async (url, options) => {
    if (String(url).includes('/confirm/stream')) {
      confirmationRequests += 1
      confirmationBodies.push(JSON.parse(options.body))
      const confirmations = confirmationRequests === 1 ? [nextConfirmation] : []
      return new Response(
        'event: assistant_segment_start\ndata: {}\n\n' +
          (confirmations.length
            ? `event: agent_confirmation\ndata: ${JSON.stringify({ ...nextConfirmation, messageId: undefined })}\n\n`
            : '') +
          'event: delta\ndata: {"content":"操作完成。"}\n\n' +
          `event: done\ndata: ${JSON.stringify({
            conversation: { id: 1, title: '日志查询', createdAt: now, updatedAt: now },
            message: assistantMessage,
            confirmations,
          })}\n\n`,
        { status: 200 }
      )
    }

    conversationReads += 1
    return Response.json({
      data: {
        ...conversation,
        confirmations: conversationReads === 1 ? [nextConfirmation] : [],
      },
    })
  }

  try {
    const chat = useAiChatStream(
      () => null,
      (key) => key,
      ref({ route: '/', title: 'AI Assistant' }),
      state,
      async () => conversation,
      async () => {
        refreshes += 1
        if (refreshes === 2) resolveAutomaticApproval()
      },
      (confirmations) => {
        const latestConfirmation = confirmations.at(-1) ?? null
        presented.push(latestConfirmation)
        approvalDismissed.value = false
        visibleMessageIdsAtApproval.push(state.streamingMessages.value.map((item) => item.id))
      }
    )

    assert.equal(await chat.confirmAction(1, 1), true)
    await automaticApprovalFinished
    assert.equal(confirmationRequests, 2)
    assert.equal(confirmationBodies[1].autoApprove, true)
    assert.deepEqual(visibleMessageIdsAtApproval[0], [20])
    assert.equal(presented[0].id, 2)
    assert.equal(presented[0].messageId, 20)
    assert.equal(state.pendingConfirmation.value, null)
  } finally {
    globalThis.fetch = originalFetch
  }
})

test('session approval refreshes state when another request already processed it', async () => {
  const originalFetch = globalThis.fetch
  const now = '2026-10-26T00:00:00.000Z'
  const presentation = {
    title: 'Approve system query',
    summary: 'Read system data',
    targetLabel: 'system data',
    changes: [],
    impactLabel: 'Read only',
    approveLabel: 'Approve',
    cancelLabel: 'Cancel',
  }
  const firstConfirmation = {
    id: 1,
    messageId: 20,
    action: 'call_builtin_tool',
    status: 'pending',
    impact: 'standard',
    targetType: 'builtin_tool',
    targetId: 'run_registered_query',
    targetSummary: { toolName: 'run_registered_query' },
    changeSummary: [],
    expiresAt: '2026-10-26T00:10:00.000Z',
    presentation,
  }
  const secondConfirmation = { ...firstConfirmation, id: 2 }
  const assistantMessage = {
    id: 20,
    conversationId: 1,
    role: 'assistant',
    content: '查询完成。',
    citations: [],
    createdAt: now,
    updatedAt: now,
    timeline: [],
  }
  const conversation = {
    id: 1,
    title: '系统查询',
    approvalMode: 'session_auto',
    sessionAutoApprovalGranted: true,
    createdAt: now,
    updatedAt: now,
    messages: [assistantMessage],
    confirmations: [firstConfirmation],
  }
  const conversationState = createConversationConfirmationState(conversation)
  const approvalDismissed = ref(false)
  const state = {
    loading: ref(false),
    conversation: conversationState.conversation,
    conversations: ref([]),
    conversationPage: ref(1),
    conversationLastPage: ref(1),
    loadingConversations: ref(false),
    loadingOlderMessages: ref(false),
    streamingMessages: ref([]),
    streamingMessageId: ref(null),
    abortController: ref(null),
    stopPromise: ref(null),
    confirmations: conversationState.confirmations,
    pendingConfirmation: computed(() =>
      approvalDismissed.value
        ? null
        : ([...conversationState.confirmations.value]
            .sort((left, right) => left.id - right.id)
            .at(-1) ?? null)
    ),
    approvalDismissed,
    runMeta: ref(null),
  }
  let confirmationRequests = 0
  let conversationReads = 0
  let startAutomaticApproval
  let failAutomaticApproval
  let finishRecovery
  const automaticApprovalStarted = new Promise((resolve) => {
    startAutomaticApproval = resolve
  })
  const automaticApprovalResponse = new Promise((resolve) => {
    failAutomaticApproval = resolve
  })
  const recoveryFinished = new Promise((resolve) => {
    finishRecovery = resolve
  })

  globalThis.fetch = async (url) => {
    if (String(url).includes('/confirm/stream')) {
      confirmationRequests += 1
      if (confirmationRequests === 2) {
        startAutomaticApproval()
        return automaticApprovalResponse
      }
      return new Response(
        'event: assistant_segment_start\ndata: {}\n\n' +
          `event: done\ndata: ${JSON.stringify({
            conversation: { id: 1, title: '系统查询', createdAt: now, updatedAt: now },
            message: assistantMessage,
            confirmations: [secondConfirmation],
          })}\n\n`,
        { status: 200 }
      )
    }

    conversationReads += 1
    const confirmations = conversationReads === 1 ? [secondConfirmation] : []
    if (conversationReads === 2) finishRecovery()
    return Response.json({ data: { ...conversation, confirmations } })
  }

  try {
    const chat = useAiChatStream(
      () => null,
      (key) => key,
      ref({ route: '/', title: 'AI Assistant' }),
      state,
      async () => conversation,
      async () => undefined,
      (_confirmations) => {
        approvalDismissed.value = false
      }
    )

    assert.equal(await chat.confirmAction(1, firstConfirmation.id), true)
    await automaticApprovalStarted
    assert.equal(state.pendingConfirmation.value, null)
    failAutomaticApproval(
      new Response('event: error\ndata: {"message":"确认请求已处理"}\n\n', { status: 200 })
    )
    await recoveryFinished
    await new Promise((resolve) => setTimeout(resolve, 0))
    assert.equal(confirmationRequests, 2)
    assert.equal(state.confirmations.value.length, 0)
    assert.equal(state.pendingConfirmation.value, null)
    assert.equal(state.streamingMessages.value.length, 0)
  } finally {
    failAutomaticApproval?.(new Response('', { status: 200 }))
    globalThis.fetch = originalFetch
  }
})

test('AI chat Markdown export preserves selected messages in conversation order', () => {
  assert.equal(
    formatAiChatMessagesAsMarkdown(
      [
        { role: 'user', content: 'Can you check this?' },
        { role: 'assistant', content: '## Findings\n\nEverything is working.' },
      ],
      { conversation: 'AI Assistant Conversation', user: 'User', assistant: 'AI Assistant' }
    ),
    '# AI Assistant Conversation\n\n## User\n\nCan you check this?\n\n## AI Assistant\n\n## Findings\n\nEverything is working.'
  )
})

test('empty AI conversations are reused when starting a new chat', () => {
  assert.equal(hasAiChatConversationContent([]), false)
  assert.equal(hasAiChatConversationContent([{ content: '  ' }]), false)
  assert.equal(hasAiChatConversationContent([{ content: 'Hello' }]), true)
})

test('failed assistant tool turns remain retryable when the reply is empty', () => {
  assert.equal(
    hasAiChatAssistantFailure({
      role: 'assistant',
      status: 'done',
      timeline: [{ kind: 'tool', name: 'mcp_search', state: 'error' }],
    }),
    true
  )
  assert.equal(hasAiChatAssistantFailure({ role: 'user', status: 'error' }), false)
})

test('message scroller detects reaching the top edge once per crossing', () => {
  assert.equal(didReachMessageScrollerStart(true, false), false)
  assert.equal(didReachMessageScrollerStart(false, true), true)
  assert.equal(didReachMessageScrollerStart(false, false), false)
  assert.equal(didReachMessageScrollerStart(true, true), false)
})

test('remote list query serializes explicit filters without aggregate search', () => {
  assert.deepEqual(
    Object.fromEntries(
      new URLSearchParams(buildListQuery(2, { fullName: 'gateway', status: 'active' }))
    ),
    { page: '2', limit: '20', fullName: 'gateway', status: 'active' }
  )
  assert.deepEqual(Object.fromEntries(new URLSearchParams(buildListQuery(1))), {
    page: '1',
    limit: '20',
  })
})

test('LLM connection test draft comparison detects unsaved fields and secrets', () => {
  const saved = {
    chat: {
      baseUrl: 'https://chat.example',
      model: 'chat-model',
      contextWindow: 128000,
      maxTokens: 16384,
      reasoningLevel: 'medium',
      apiKeyConfigured: true,
    },
    asr: { baseUrl: null, model: 'asr-model', apiKeyConfigured: false },
    tts: {
      baseUrl: 'https://tts.example',
      model: 'tts-model',
      referenceAudioConfigured: true,
      referenceTextConfigured: true,
      referenceText: 'saved transcript',
      apiKeyConfigured: true,
    },
    embedding: {
      baseUrl: 'https://embed.example',
      model: 'embedding-model',
      dimensions: 1024,
      apiKeyConfigured: true,
    },
    updatedAt: '2026-09-20T00:00:00.000Z',
  }
  const unchanged = {
    chatApiKey: '',
    chatBaseUrl: 'https://chat.example',
    chatModel: 'chat-model',
    chatContextWindow: 128000,
    chatMaxTokens: 16384,
    chatReasoningLevel: 'medium',
    asrApiKey: '',
    asrBaseUrl: '',
    asrModel: 'asr-model',
    ttsApiKey: '',
    ttsBaseUrl: 'https://tts.example',
    ttsModel: 'tts-model',
    ttsReferenceText: '',
    embeddingApiKey: '',
    embeddingBaseUrl: 'https://embed.example',
    embeddingModel: 'embedding-model',
    embeddingDimensions: 1024,
  }

  assert.equal(hasUnsavedLlmConfiguration(unchanged, saved), false)
  assert.equal(
    hasUnsavedLlmConfiguration({ ...unchanged, embeddingDimensions: 1536 }, saved, 'embedding'),
    true
  )
  assert.equal(hasUnsavedLlmConfiguration({ ...unchanged, chatModel: 'draft-model' }, saved), true)
  assert.equal(hasUnsavedLlmConfiguration({ ...unchanged, chatApiKey: 'new-secret' }, saved), true)
  assert.equal(
    hasUnsavedLlmConfiguration({ ...unchanged, chatModel: 'draft-model' }, saved, 'asr'),
    false
  )
  assert.equal(
    hasUnsavedLlmConfiguration({ ...unchanged, chatModel: 'draft-model' }, saved, 'chat'),
    true
  )
  assert.equal(hasUnsavedLlmConfiguration(unchanged, null), true)
  assert.equal(
    hasUnsavedLlmConfiguration({ ...unchanged, ttsReferenceText: 'new transcript' }, saved, 'tts'),
    true
  )
  assert.equal(
    hasUnsavedLlmConfiguration(
      { ...unchanged, ttsReferenceText: 'saved transcript' },
      saved,
      'tts',
      'saved transcript'
    ),
    false
  )
})

test('saving one LLM model submits only that service', () => {
  const saved = {
    chat: {
      baseUrl: 'https://chat.example',
      model: 'chat-model',
      contextWindow: 128000,
      maxTokens: 16384,
      reasoningLevel: 'medium',
      apiKeyConfigured: true,
    },
    asr: { baseUrl: null, model: 'asr-model', apiKeyConfigured: false },
    embedding: {
      baseUrl: 'https://embed.example',
      model: 'embedding-model',
      dimensions: 1024,
      apiKeyConfigured: true,
    },
    updatedAt: '2026-09-20T00:00:00.000Z',
  }
  const draft = {
    chatApiKey: '',
    chatBaseUrl: 'https://chat.example',
    chatModel: 'chat-model',
    chatContextWindow: 128000,
    chatMaxTokens: 16384,
    chatReasoningLevel: 'medium',
    asrApiKey: 'new-asr-key',
    asrBaseUrl: 'https://asr.example',
    asrModel: 'new-asr-model',
    embeddingApiKey: '',
    embeddingBaseUrl: 'https://embed.example',
    embeddingModel: 'embedding-model',
  }

  assert.deepEqual(buildLlmConfigurationUpdate(draft, saved, 'chat'), {
    service: 'chat',
    chatApiKey: undefined,
    chatBaseUrl: 'https://chat.example',
    chatModel: 'chat-model',
    chatContextWindow: 128000,
    chatMaxTokens: 16384,
    chatReasoningLevel: 'medium',
  })
  assert.deepEqual(buildLlmConfigurationUpdate(draft, saved, 'asr'), {
    service: 'asr',
    asrApiKey: 'new-asr-key',
    asrBaseUrl: 'https://asr.example',
    asrModel: 'new-asr-model',
  })
  assert.deepEqual(
    buildLlmConfigurationUpdate(
      { ...draft, embeddingBaseUrl: '', embeddingModel: 'new-embedding-model' },
      saved,
      'embedding'
    ),
    {
      service: 'embedding',
      embeddingApiKey: undefined,
      embeddingBaseUrl: null,
      embeddingModel: 'new-embedding-model',
      embeddingDimensions: 1024,
    }
  )
  assert.deepEqual(buildLlmConfigurationUpdate({ ...draft, asrBaseUrl: '' }, saved, 'asr'), {
    service: 'asr',
    asrApiKey: 'new-asr-key',
    asrBaseUrl: null,
    asrModel: 'new-asr-model',
  })
})

test('model token unit conversion covers K/M/B/T and rejects unsafe results', () => {
  assert.equal(convertModelTokenAmount(991, 'k'), 991000)
  assert.equal(convertModelTokenAmount(1, 'm'), 1_000_000)
  assert.equal(convertModelTokenAmount(1, 'b'), 1_000_000_000)
  assert.equal(convertModelTokenAmount(1, 't'), 1_000_000_000_000)
  assert.equal(convertModelTokenAmount(10_000_000, 't'), null)
})

test('workbench template pages are removed while SQL tools stay development-only', () => {
  const productionNames = workbenchRoutes[0].children.map((route) => route.name)
  const developmentNames = developmentWorkbenchRoutes.map((route) => route.name)

  for (const name of [
    'workflow-template',
    'analytics-template',
    'wizard-template',
    'operations-template',
  ]) {
    assert.equal(productionNames.includes(name), false, `${name} should not ship as a route`)
    assert.equal(developmentNames.includes(name), false, `${name} should be removed`)
  }

  for (const name of ['schema-builder', 'sql-editor', 'sql-workspace']) {
    assert.equal(productionNames.includes(name), false, `${name} should not ship as a route`)
    assert.equal(developmentNames.includes(name), true, `${name} should remain available in dev`)
  }
})

test('IM bot configuration has its own Bot channels menu entry', () => {
  const routes = workbenchRoutes[0].children
  const imConfig = routes.find((route) => route.name === 'im-config')

  assert.ok(imConfig)
  assert.equal(imConfig.path, 'system/im-config')
  assert.equal(imConfig.meta?.pageKind, 'list')
  assert.equal(imConfig.meta?.permission, 'im-config:read')
  assert.equal(imConfig.meta?.title, 'sidebar.im_config')
  assert.equal(imConfig.meta?.nav?.group, 'sidebar.agent_management')
})

test('permission-aware landing picks the first accessible module', () => {
  const routes = [
    { name: 'dashboard', meta: { permission: 'dashboard:view' } },
    { name: 'api-keys', meta: { permission: 'api-keys:read' } },
  ]

  assert.equal(findFirstAccessibleRoute(routes, ['api-keys:read'])?.name, 'api-keys')
  assert.equal(findFirstAccessibleRoute(routes, ['profile:read']), undefined)
})

test('Todo board help example does not require an RBAC permission', () => {
  const routes = workbenchRoutes[0].children
  const board = routes.find((route) => route.name === 'todo-board')
  assert.equal(board.meta?.permission, undefined)
  assert.equal(routes.filter((route) => route.meta?.permission).includes(board), false)
  assert.equal(
    findFirstAccessibleRoute(
      routes.filter((route) => route.meta?.permission),
      ['dashboard:view']
    )?.name,
    'dashboard'
  )
})
