import { afterEach, describe, expect, it, vi } from 'vitest'
import { computed, effectScope, ref } from 'vue'

import type { AiChatConfirmation, AiChatConversation } from '@api-starter-kit/ai-chat/api'
import { AiChatStreamIncompleteError } from '@api-starter-kit/ai-chat/api'
import * as api from '@api-starter-kit/ai-chat/api'
import type { AiChatConversationState } from '@api-starter-kit/ai-chat/composables/useAiChatConversations'
import { useAiChatConversations } from '@api-starter-kit/ai-chat/composables/useAiChatConversations'
import { useAiChatStream } from '@api-starter-kit/ai-chat/composables/useAiChatStream'

vi.mock('@api-starter-kit/ai-chat/api', async (importOriginal) => ({
  ...(await importOriginal<typeof api>()),
  streamAiChatMessage: vi.fn(),
  streamAiAgentActionConfirmation: vi.fn(),
  getAiChatConversation: vi.fn(),
  createAiChatConversation: vi.fn(),
  queueAiChatMessage: vi.fn(),
}))

const conversation: AiChatConversation = {
  id: 1,
  title: 'Test',
  approvalMode: 'session_auto',
  sessionAutoApprovalGranted: true,
  createdAt: null,
  updatedAt: null,
  messages: [],
}
const confirmation: AiChatConfirmation = {
  id: 1,
  messageId: 2,
  action: 'run_workflow',
  impact: 'standard',
  targetType: 'workflow',
  targetId: '1',
  targetSummary: {},
  changeSummary: [],
  expiresAt: null,
  presentation: {
    title: 'Test',
    summary: '',
    targetLabel: null,
    changes: [],
    impactLabel: '',
    approveLabel: '',
    cancelLabel: '',
  },
}

function setup(ensure = vi.fn(async () => conversation)) {
  const state: AiChatConversationState = {
    loading: ref(false),
    conversation: ref({ ...conversation }),
    conversations: ref([]),
    conversationPage: ref(1),
    conversationLastPage: ref(1),
    loadingConversations: ref(false),
    loadingOlderMessages: ref(false),
    streamingMessages: ref([]),
    streamingMessageId: ref(null),
    abortController: ref(null),
    stopPromise: ref(null),
    confirmations: ref([confirmation]),
    pendingConfirmation: ref(confirmation),
    approvalDismissed: ref(false),
    runMeta: ref(null),
  }
  const scope = effectScope()
  const refresh = vi.fn(async () => {})
  const stream = scope.run(() =>
    useAiChatStream(
      () => 'test-token',
      (key) => key,
      computed(() => ({ route: '/', title: 'Test' })),
      state,
      ensure,
      refresh,
      vi.fn()
    )
  )!
  return { scope, state, stream, refresh }
}

afterEach(() => vi.resetAllMocks())

describe('AI chat stream lifecycle', () => {
  it('aborts an active stream and ignores events delivered after scope disposal', async () => {
    const started = Promise.withResolvers<void>()
    const finished = Promise.withResolvers<void>()
    let signal: AbortSignal | undefined
    vi.mocked(api.streamAiChatMessage).mockImplementation(
      async (_token, _id, _message, onEvent, options) => {
        signal = options.signal
        started.resolve()
        await finished.promise
        onEvent({ type: 'delta', content: 'late text' })
      }
    )
    const { scope, state, stream, refresh } = setup()
    const pending = stream.send('hello')
    await started.promise
    scope.stop()
    expect(signal?.aborted).toBe(true)
    finished.resolve()
    await pending
    expect(state.abortController.value).toBeNull()
    expect(state.streamingMessages.value).toEqual([])
    expect(api.getAiChatConversation).not.toHaveBeenCalled()
    expect(api.streamAiAgentActionConfirmation).not.toHaveBeenCalled()
    expect(refresh).not.toHaveBeenCalled()
  })

  it('does not start a request when conversation creation finishes after disposal', async () => {
    const created = Promise.withResolvers<AiChatConversation>()
    const { scope, stream } = setup(vi.fn(() => created.promise))
    const pending = stream.send('hello')
    scope.stop()
    created.resolve(conversation)
    await pending
    expect(api.streamAiChatMessage).not.toHaveBeenCalled()
  })

  it('aborts confirmation and prevents reconciliation or automatic continuation after disposal', async () => {
    const started = Promise.withResolvers<void>()
    const finished = Promise.withResolvers<void>()
    let signal: AbortSignal | undefined
    vi.mocked(api.streamAiAgentActionConfirmation).mockImplementation(
      async (_token, _id, _confirmation, _onEvent, requestSignal) => {
        signal = requestSignal
        started.resolve()
        await finished.promise
      }
    )
    const { scope, state, stream, refresh } = setup()
    const pending = stream.confirmAction(1, 1)
    await started.promise
    scope.stop()
    expect(signal?.aborted).toBe(true)
    finished.resolve()
    expect(await pending).toBe(false)
    expect(state.loading.value).toBe(false)
    expect(api.getAiChatConversation).not.toHaveBeenCalled()
    expect(api.streamAiAgentActionConfirmation).toHaveBeenCalledTimes(1)
    expect(refresh).not.toHaveBeenCalled()
  })

  it('does not auto-approve when disposal occurs while reconciling a completed stream', async () => {
    const reconciling = Promise.withResolvers<void>()
    const fetched = Promise.withResolvers<AiChatConversation>()
    vi.mocked(api.streamAiChatMessage).mockResolvedValue(undefined)
    vi.mocked(api.getAiChatConversation).mockImplementation(() => {
      reconciling.resolve()
      return fetched.promise
    })
    const { scope, stream, refresh } = setup()
    const pending = stream.send('hello')
    await reconciling.promise
    scope.stop()
    fetched.resolve(conversation)
    await pending
    expect(api.streamAiAgentActionConfirmation).not.toHaveBeenCalled()
    expect(refresh).not.toHaveBeenCalled()
  })

  it('marks incomplete SSE stream as error and preserves partial content when reload fails', async () => {
    vi.mocked(api.streamAiChatMessage).mockImplementation(
      async (_token, _id, _message, onEvent) => {
        onEvent({ type: 'delta', content: 'partial answer' })
        throw new AiChatStreamIncompleteError()
      }
    )
    vi.mocked(api.getAiChatConversation).mockRejectedValue(new Error('network down'))

    const { scope, state, stream } = setup()
    await stream.send('hello')

    const assistantMessage = state.streamingMessages.value.find((item) => item.role === 'assistant')
    expect(assistantMessage).toBeDefined()
    expect(assistantMessage?.content).toBe('partial answer')
    expect(assistantMessage?.status).toBe('error')
    scope.stop()
  })

  it('preserves existing assistant content when confirmation action fails', async () => {
    const existingMessage = {
      id: 2,
      conversationId: 1,
      role: 'assistant' as const,
      content: 'Existing analysis text',
      citations: [],
      createdAt: null,
      updatedAt: null,
    }
    vi.mocked(api.streamAiAgentActionConfirmation).mockRejectedValue(new Error('Action failed'))

    const { scope, state, stream } = setup()
    state.conversation.value = { ...conversation, messages: [existingMessage] }

    const ok = await stream.confirmAction(1, 1)
    expect(ok).toBe(false)
    const assistantMessage = state.streamingMessages.value.find((item) => item.id === 2)
    expect(assistantMessage?.status).toBe('error')
    expect(assistantMessage?.content).toContain('Existing analysis text')
    expect(assistantMessage?.content).toContain('Action failed')
    scope.stop()
  })

  it('does not append queued message if conversation switched while queuing', async () => {
    const queuedDeferred = Promise.withResolvers<{
      queued: boolean
      mode: string
      agentRunId: string
      message: api.AiChatMessage
    }>()
    vi.mocked(api.queueAiChatMessage).mockImplementation(() => queuedDeferred.promise)

    const { scope, state, stream } = setup()
    state.loading.value = true
    state.abortController.value = new AbortController()
    state.streamingMessages.value = [
      { id: 'local-1', role: 'assistant', content: 'streaming', status: 'streaming' },
    ]

    const pending = stream.send('follow-up')
    state.conversation.value = { ...conversation, id: 2 }
    queuedDeferred.resolve({
      queued: true,
      mode: 'steer',
      agentRunId: 'run-1',
      message: {
        id: 99,
        conversationId: 1,
        role: 'user',
        content: 'follow-up',
        citations: [],
        createdAt: null,
        updatedAt: null,
      },
    })
    await pending

    expect(state.streamingMessages.value.some((item) => item.id === 99)).toBe(false)
    scope.stop()
  })

  it('does not enter queue branch when loading is from conversation switch without active stream', async () => {
    const { scope, state, stream } = setup()
    state.loading.value = true
    state.abortController.value = null

    await stream.send('hello')

    expect(api.queueAiChatMessage).not.toHaveBeenCalled()
    expect(api.streamAiChatMessage).not.toHaveBeenCalled()
    scope.stop()
  })

  it('keeps prior assistant segment when it has timeline entries even if content is empty', async () => {
    vi.mocked(api.streamAiChatMessage).mockImplementation(
      async (_token, _id, _message, onEvent) => {
        onEvent({
          type: 'agent_status',
          name: 'search_knowledge',
          state: 'done',
          callId: 'call-1',
        })
        onEvent({ type: 'assistant_segment_start' })
        onEvent({ type: 'delta', content: 'next segment' })
        throw new AiChatStreamIncompleteError()
      }
    )
    vi.mocked(api.getAiChatConversation).mockRejectedValue(new Error('skip'))

    const { scope, state, stream } = setup()
    await stream.send('hello')

    const assistantMessages = state.streamingMessages.value.filter(
      (item) => item.role === 'assistant'
    )
    expect(assistantMessages).toHaveLength(2)
    expect(assistantMessages[0]?.timeline).toHaveLength(1)
    expect(assistantMessages[1]?.content).toBe('next segment')
    scope.stop()
  })

  it('does not auto-approve a later standard confirmation when an earlier one is destructive', async () => {
    const destructive: AiChatConfirmation = { ...confirmation, id: 1, impact: 'destructive' }
    const standard: AiChatConfirmation = { ...confirmation, id: 2, impact: 'standard' }
    vi.mocked(api.streamAiChatMessage).mockResolvedValue(undefined)
    vi.mocked(api.getAiChatConversation).mockResolvedValue({
      ...conversation,
      confirmations: [destructive, standard],
    })

    const { scope, state, stream } = setup()
    state.confirmations.value = [destructive, standard]
    await stream.send('hello')

    expect(api.streamAiAgentActionConfirmation).not.toHaveBeenCalled()
    scope.stop()
  })

  it('clears loading when createNew interrupts an in-flight select', async () => {
    const selectedDeferred = Promise.withResolvers<AiChatConversation>()
    vi.mocked(api.getAiChatConversation).mockImplementation(() => selectedDeferred.promise)
    vi.mocked(api.createAiChatConversation).mockResolvedValue({ ...conversation, id: 2 })

    const { scope, state } = setup()
    const conversations = scope.run(() =>
      useAiChatConversations(
        () => 'test-token',
        (key) => key,
        state,
        vi.fn()
      )
    )!

    const selectPending = conversations.select(99)
    expect(state.loading.value).toBe(true)

    await conversations.createNew()
    expect(state.loading.value).toBe(false)

    selectedDeferred.resolve({ ...conversation, id: 99 })
    await selectPending
    expect(state.loading.value).toBe(false)
    scope.stop()
  })

  it('keeps loading true while createNew is creating a conversation', async () => {
    const createDeferred = Promise.withResolvers<AiChatConversation>()
    vi.mocked(api.createAiChatConversation).mockImplementation(() => createDeferred.promise)

    const { scope, state } = setup()
    state.conversation.value = {
      ...conversation,
      messages: [
        {
          id: 1,
          conversationId: 1,
          role: 'user',
          content: 'existing message',
          citations: [],
          createdAt: null,
          updatedAt: null,
        },
      ],
    }
    const conversations = scope.run(() =>
      useAiChatConversations(
        () => 'test-token',
        (key) => key,
        state,
        vi.fn()
      )
    )!

    const pending = conversations.createNew()
    expect(state.loading.value).toBe(true)

    createDeferred.resolve({ ...conversation, id: 2 })
    await pending
    expect(state.loading.value).toBe(false)
    scope.stop()
  })

  it('does not clear loading in select finally while a stop is in progress', async () => {
    const selectDeferred = Promise.withResolvers<AiChatConversation>()
    vi.mocked(api.getAiChatConversation).mockImplementation(() => selectDeferred.promise)

    const { scope, state } = setup()
    const conversations = scope.run(() =>
      useAiChatConversations(
        () => 'test-token',
        (key) => key,
        state,
        vi.fn()
      )
    )!

    state.stopPromise.value = Promise.withResolvers<void>().promise
    const pending = conversations.select(2)
    selectDeferred.reject(new DOMException('Network error', 'Error'))
    await pending

    expect(state.loading.value).toBe(true)
    scope.stop()
  })

  it('does not treat a non-aborted stream error as stopped when stopPromise belongs to another run', async () => {
    const started = Promise.withResolvers<void>()
    const triggerError = Promise.withResolvers<void>()
    vi.mocked(api.streamAiChatMessage).mockImplementation(
      async (_token, _id, _message, onEvent) => {
        started.resolve()
        await triggerError.promise
        onEvent({ type: 'error', message: undefined as unknown as string })
      }
    )
    const stopDeferred = Promise.withResolvers<void>()
    const { scope, state, stream } = setup()
    const pending = stream.send('hello')
    await started.promise

    state.stopPromise.value = stopDeferred.promise
    // Note: abortController was NOT aborted, and conversation switched away.
    state.conversation.value = { ...conversation, id: 2 }
    triggerError.resolve()
    await pending

    const assistantMessage = state.streamingMessages.value.find((item) => item.role === 'assistant')
    expect(assistantMessage?.status).toBe('error')
    expect(assistantMessage?.content).toBe('AI request failed')
    expect(assistantMessage?.content).not.toContain('undefined')

    stopDeferred.resolve()
    scope.stop()
  })

  it('keeps stopped_message and interrupted status when send aborts during handleAiStop', async () => {
    const started = Promise.withResolvers<void>()
    const stopDeferred = Promise.withResolvers<void>()
    vi.mocked(api.streamAiChatMessage).mockImplementation(
      async (_token, _id, _message, _onEvent, options) => {
        started.resolve()
        await new Promise((_resolve, reject) => {
          options.signal?.addEventListener('abort', () => {
            reject(new DOMException('Aborted', 'AbortError'))
          })
        })
      }
    )

    const { scope, state, stream } = setup()
    const pending = stream.send('hello')
    await started.promise

    state.stopPromise.value = stopDeferred.promise
    state.abortController.value?.abort()
    await pending

    const assistantMessage = state.streamingMessages.value.find((item) => item.role === 'assistant')
    expect(assistantMessage?.status).toBe('interrupted')
    expect(assistantMessage?.content).toBe('ai_chat.stopped_message')

    stopDeferred.resolve()
    scope.stop()
  })
})
