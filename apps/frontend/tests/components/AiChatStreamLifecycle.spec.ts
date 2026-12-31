import { afterEach, describe, expect, it, vi } from 'vitest'
import { computed, effectScope, ref } from 'vue'

import type { AiChatConfirmation, AiChatConversation } from '@api-starter-kit/ai-chat/api'
import * as api from '@api-starter-kit/ai-chat/api'
import type { AiChatConversationState } from '@api-starter-kit/ai-chat/composables/useAiChatConversations'
import { useAiChatStream } from '@api-starter-kit/ai-chat/composables/useAiChatStream'

vi.mock('@api-starter-kit/ai-chat/api', async (importOriginal) => ({
  ...(await importOriginal<typeof api>()),
  streamAiChatMessage: vi.fn(),
  streamAiAgentActionConfirmation: vi.fn(),
  getAiChatConversation: vi.fn(),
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
})
