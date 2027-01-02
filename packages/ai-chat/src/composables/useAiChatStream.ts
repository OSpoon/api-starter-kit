import { canAutoApprove } from '@api-starter-kit/ai-chat-contract/approval'
import { type ComputedRef, onScopeDispose } from 'vue'
import { toast } from 'vue-sonner'

import {
  type AiChatConfirmation,
  type AiChatConversation,
  type AiChatMessage,
  type AiChatPageContext,
  type AiChatPendingConfirmation,
  type AiChatQueueMode,
  type AiChatStreamEvent,
  AiChatStreamIncompleteError,
  getAiChatConversation,
  queueAiChatMessage,
  streamAiAgentActionCancellation,
  streamAiAgentActionConfirmation,
  streamAiChatMessage,
} from '../api'
import { mergeAiChatMessages } from '../conversation-state'
import { applyAiChatStreamEvent } from '../stream/ai_chat_stream_event_reducer'
import type { LocalAiChatMessage } from '../types'
import type { AiChatConversationState } from './useAiChatConversations'

function createStreamingAssistantMessage(): LocalAiChatMessage {
  return {
    id: `streaming-assistant-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    role: 'assistant',
    content: '',
    status: 'pending',
    timeline: [],
  }
}

export function useAiChatStream(
  token: () => string | null,
  translate: (key: string) => string,
  pageContext: ComputedRef<AiChatPageContext>,
  state: AiChatConversationState,
  ensureConversation: () => Promise<AiChatConversation>,
  refreshConversations: () => Promise<void>,
  presentLatestConfirmation: (confirmations: AiChatConfirmation[]) => void
) {
  let disposed = false
  onScopeDispose(() => {
    disposed = true
    state.abortController.value?.abort()
    state.abortController.value = null
    state.streamingMessages.value = []
    state.streamingMessageId.value = null
    state.loading.value = false
  })
  const userTimeZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone

  function mergeCompletedAssistantMessage(
    message: AiChatMessage,
    summary?: Partial<AiChatConversation>
  ) {
    const conversation = state.conversation.value
    if (!conversation || conversation.id !== message.conversationId) return
    state.conversation.value = {
      ...conversation,
      ...summary,
      messages: mergeAiChatMessages(conversation.messages, [message]),
    }
  }

  function throwStreamError(
    event: AiChatStreamEvent,
    assistantMessage: LocalAiChatMessage,
    updateAssistantMessage: () => void,
    onPersistedMessage?: (message: AiChatMessage) => void,
    isStopped?: () => boolean
  ) {
    if (event.type !== 'error') return
    if (isStopped ? isStopped() : Boolean(state.stopPromise.value)) {
      assistantMessage.content = assistantMessage.content.trim()
        ? assistantMessage.content
        : translate('ai_chat.stopped_message')
      assistantMessage.status = 'interrupted'
      updateAssistantMessage()
      throw new DOMException('AI request was stopped', 'AbortError')
    }
    const errorMessage =
      typeof event.message === 'string' && event.message.trim()
        ? event.message.trim()
        : 'AI request failed'
    if (event.assistantMessage && onPersistedMessage) {
      onPersistedMessage(event.assistantMessage)
    } else {
      const nextContent = event.assistantMessage?.content
      assistantMessage.content = nextContent
        ? nextContent
        : assistantMessage.content.trim()
          ? `${assistantMessage.content}\n\n${errorMessage}`
          : errorMessage
      assistantMessage.status = 'error'
      updateAssistantMessage()
    }
    throw new Error(errorMessage)
  }

  function finishStreamRun(abortController: AbortController, continueAutoApproval: boolean) {
    if (disposed) return
    if (state.abortController.value === abortController) {
      state.abortController.value = null
      state.streamingMessageId.value = null
      state.loading.value = Boolean(state.stopPromise.value)
    }
    if (continueAutoApproval && !abortController.signal.aborted && !state.stopPromise.value)
      autoApprovePendingIfGranted()
  }

  function syncMessageConfirmations(
    conversationId: number,
    messageId: number,
    confirmations: Array<AiChatPendingConfirmation | AiChatConfirmation>,
    resolvedConfirmationId?: number
  ) {
    if (state.conversation.value?.id !== conversationId) return
    const unrelated = state.confirmations.value.filter(
      (confirmation) => confirmation.messageId !== messageId
    )
    const forMessage = confirmations.map((confirmation) =>
      'messageId' in confirmation ? confirmation : { ...confirmation, messageId }
    )
    state.confirmations.value = [
      ...new Map(
        [...unrelated, ...forMessage]
          .filter((confirmation) => confirmation.id !== resolvedConfirmationId)
          .map((confirmation) => [confirmation.id, confirmation])
      ).values(),
    ].sort((left, right) => left.id - right.id)
    presentLatestConfirmation(state.confirmations.value)
  }

  function autoApprovePendingIfGranted() {
    if (disposed || state.stopPromise.value) return
    const conversation = state.conversation.value
    const sorted = [...state.confirmations.value].sort((left, right) => left.id - right.id)
    const confirmation = sorted[0]
    if (
      conversation?.approvalMode === 'session_auto' &&
      conversation.sessionAutoApprovalGranted &&
      confirmation &&
      canAutoApprove(confirmation)
    ) {
      void resolveConfirmationAction(conversation.id, confirmation.id, 'confirm', true)
    }
  }

  async function send(
    message: string,
    mode: AiChatQueueMode = 'steer',
    regenerateAssistantMessageId?: number,
    file?: File
  ) {
    try {
      while (state.stopPromise.value) await state.stopPromise.value
    } catch {
      return
    }
    if (disposed) return

    if (state.loading.value && !regenerateAssistantMessageId) {
      // Distinguish active streaming (has abortController) from conversation switching/deleting.
      if (!state.abortController.value || !state.conversation.value) {
        return
      }
      if (file) {
        toast.error(
          translate(
            file.type === 'application/pdf'
              ? 'ai_chat.pdf.queue_unavailable'
              : 'ai_chat.image.queue_unavailable'
          )
        )
        return
      }
      const targetConversationId = state.conversation.value.id
      try {
        const queued = await queueAiChatMessage(token(), targetConversationId, message, mode)
        if (
          disposed ||
          !state.abortController.value ||
          !state.loading.value ||
          state.conversation.value?.id !== targetConversationId
        ) {
          return
        }
        state.streamingMessages.value = [...state.streamingMessages.value, { ...queued.message }]
      } catch (error) {
        if (disposed) return
        toast.error(error instanceof Error ? error.message : translate('common.error'))
      }
      return
    }

    state.abortController.value?.abort()
    const abortController = new AbortController()
    state.abortController.value = abortController
    state.loading.value = true
    state.runMeta.value = null
    const currentMessages = state.conversation.value?.messages ?? []
    if (regenerateAssistantMessageId && state.conversation.value) {
      state.conversation.value = {
        ...state.conversation.value,
        messages: currentMessages.filter((item) => item.id !== regenerateAssistantMessageId),
      }
    }
    const pdf = file?.type === 'application/pdf' ? file : undefined
    const image = pdf ? undefined : file
    const userMessage = regenerateAssistantMessageId
      ? null
      : {
          id: `local-user-${Date.now()}`,
          role: 'user' as const,
          content: message,
          ...(pdf ? { pdf: { name: pdf.name } } : {}),
          ...(image ? { image: { mimeType: image.type }, localImageFile: image } : {}),
        }
    let assistantMessage: LocalAiChatMessage = createStreamingAssistantMessage()
    state.streamingMessageId.value = assistantMessage.id
    state.streamingMessages.value = regenerateAssistantMessageId
      ? [
          ...currentMessages.filter((item) => item.id !== regenerateAssistantMessageId),
          assistantMessage,
        ]
      : [...currentMessages, userMessage!, assistantMessage]
    let canContinueSessionAutoApproval = false
    let streamedConfirmation: AiChatPendingConfirmation | null = null
    let streamedUserMessageId: number | undefined
    let activeConversationId: number | undefined = state.conversation.value?.id

    const isStopped = () =>
      Boolean(state.stopPromise.value) &&
      abortController.signal.aborted &&
      activeConversationId !== undefined &&
      state.conversation.value?.id === activeConversationId

    const updateAssistantMessage = () => {
      state.streamingMessages.value = state.streamingMessages.value.map((item) =>
        item.id === assistantMessage.id ? { ...assistantMessage } : item
      )
    }

    try {
      const conversation = await ensureConversation()
      activeConversationId = conversation.id
      if (disposed || abortController.signal.aborted) return
      await streamAiChatMessage(
        token(),
        conversation.id,
        message,
        (event) => {
          if (disposed || abortController.signal.aborted) return
          if (event.type === 'user') {
            streamedUserMessageId = event.message.id
            state.conversations.value = [
              event.conversation,
              ...state.conversations.value.filter((item) => item.id !== event.conversation.id),
            ]
            if (state.conversation.value?.id === event.conversation.id) {
              state.conversation.value = {
                ...state.conversation.value,
                messages: mergeAiChatMessages(state.conversation.value.messages, [event.message]),
              }
            }
            state.streamingMessages.value = state.streamingMessages.value.map((item) =>
              userMessage && item.id === userMessage.id ? event.message : item
            )
          }

          if (event.type === 'assistant_segment_start') {
            const hasVisibleSegment =
              Boolean(assistantMessage.content.trim()) ||
              Boolean(assistantMessage.timeline?.length) ||
              Boolean(assistantMessage.citations?.length)
            if (hasVisibleSegment) {
              assistantMessage.status = 'done'
              updateAssistantMessage()
            } else {
              state.streamingMessages.value = state.streamingMessages.value.filter(
                (item) => item.id !== assistantMessage.id
              )
            }
            assistantMessage = createStreamingAssistantMessage()
            state.streamingMessageId.value = assistantMessage.id
            state.streamingMessages.value = [...state.streamingMessages.value, assistantMessage]
          }

          if (
            applyAiChatStreamEvent(
              event,
              assistantMessage,
              state,
              updateAssistantMessage,
              (confirmation) => {
                streamedConfirmation = confirmation
              }
            )
          )
            return

          if (event.type === 'done') {
            mergeCompletedAssistantMessage(event.message, event.conversation)
            syncMessageConfirmations(
              event.message.conversationId,
              event.message.id,
              event.confirmations.length
                ? event.confirmations
                : streamedConfirmation
                  ? [streamedConfirmation]
                  : []
            )
            state.streamingMessageId.value = null
            state.streamingMessages.value = []
          }

          if (event.type === 'error') {
            const streamedMessageId = assistantMessage.id
            throwStreamError(
              event,
              assistantMessage,
              updateAssistantMessage,
              (message) => {
                const streamedTimeline = assistantMessage.timeline
                assistantMessage = {
                  ...message,
                  id: message.id,
                  status: 'error',
                  timeline: streamedTimeline,
                }
                state.streamingMessages.value = state.streamingMessages.value.map((item) =>
                  item.id === streamedMessageId ? assistantMessage : item
                )
                mergeCompletedAssistantMessage(message)
              },
              isStopped
            )
          }
        },
        {
          signal: abortController.signal,
          context: pageContext.value,
          timeZone: userTimeZone(),
          regenerateAssistantMessageId,
          image,
          pdf,
        }
      )
      if (disposed || abortController.signal.aborted) return
      let targetConversationId: number | undefined
      try {
        targetConversationId = conversation.id
        const persistedConversation = await getAiChatConversation(token(), conversation.id)
        if (disposed || abortController.signal.aborted) return
        const previousConversation = state.conversation.value
        if (previousConversation && previousConversation.id !== conversation.id) return
        const previousMatches = previousConversation?.id === conversation.id
        state.conversation.value = {
          ...persistedConversation,
          messages: mergeAiChatMessages(
            previousMatches ? previousConversation.messages : [],
            persistedConversation.messages
          ),
          messagesMeta: persistedConversation.messagesMeta
            ? {
                ...persistedConversation.messagesMeta,
                currentPage: Math.max(
                  previousMatches ? (previousConversation.messagesMeta?.currentPage ?? 1) : 1,
                  persistedConversation.messagesMeta.currentPage
                ),
              }
            : previousMatches
              ? previousConversation.messagesMeta
              : undefined,
        }
        presentLatestConfirmation(state.confirmations.value)
      } catch {
        // The done event already contains the completed message and its pending confirmations.
      }
      if (
        targetConversationId !== undefined &&
        state.conversation.value?.id === targetConversationId
      ) {
        canContinueSessionAutoApproval = true
      }
      await refreshConversations().catch(() => undefined)
    } catch (error) {
      if (disposed) return
      if (isStopped()) {
        assistantMessage.content = assistantMessage.content.trim()
          ? assistantMessage.content
          : translate('ai_chat.stopped_message')
        assistantMessage.status = 'interrupted'
        updateAssistantMessage()
      } else if (error instanceof DOMException && error.name === 'AbortError') {
        assistantMessage.status = assistantMessage.content.trim() ? 'interrupted' : 'done'
        updateAssistantMessage()
      } else {
        if (error instanceof AiChatStreamIncompleteError && state.conversation.value) {
          const incompleteConversationId = state.conversation.value.id
          try {
            const persistedConversation = await getAiChatConversation(
              token(),
              incompleteConversationId
            )
            if (disposed || abortController.signal.aborted) return
            const previousConversation = state.conversation.value
            if (previousConversation?.id === incompleteConversationId) {
              const currentUserMessageIndex = streamedUserMessageId
                ? persistedConversation.messages.findIndex(
                    (candidate) => candidate.id === streamedUserMessageId
                  )
                : -1
              const persistedAssistantMessage =
                currentUserMessageIndex >= 0
                  ? persistedConversation.messages[currentUserMessageIndex + 1]
                  : undefined
              if (
                persistedAssistantMessage?.role === 'assistant' &&
                persistedAssistantMessage.content.trim()
              ) {
                state.conversation.value = {
                  ...persistedConversation,
                  messages: mergeAiChatMessages(
                    previousConversation.messages,
                    persistedConversation.messages
                  ),
                  messagesMeta: persistedConversation.messagesMeta
                    ? {
                        ...persistedConversation.messagesMeta,
                        currentPage: Math.max(
                          previousConversation.messagesMeta?.currentPage ?? 1,
                          persistedConversation.messagesMeta.currentPage
                        ),
                      }
                    : previousConversation.messagesMeta,
                }
                state.streamingMessageId.value = null
                state.streamingMessages.value = []
                await refreshConversations().catch(() => undefined)
                return
              }
            }
          } catch {
            // Fall through and keep partial streamed output visible in error state.
          }
        }
        assistantMessage.status = 'error'
        updateAssistantMessage()
        toast.error(
          error instanceof AiChatStreamIncompleteError
            ? translate('ai_chat.stream_incomplete')
            : error instanceof Error
              ? error.message
              : translate('common.error')
        )
      }
    } finally {
      finishStreamRun(abortController, canContinueSessionAutoApproval)
    }
  }

  async function resolveConfirmationAction(
    conversationId: number,
    confirmationId: number,
    action: 'confirm' | 'cancel',
    autoApprove = false
  ) {
    try {
      while (state.stopPromise.value) await state.stopPromise.value
    } catch {
      return false
    }
    if (disposed) return false

    const conversation = state.conversation.value
    if (!conversation || conversation.id !== conversationId || state.loading.value) return false
    const confirmation = state.confirmations.value.find((item) => item.id === confirmationId)
    if (!confirmation) return false
    if (autoApprove && state.pendingConfirmation.value?.id === confirmationId) {
      state.approvalDismissed.value = true
    }
    state.abortController.value?.abort()
    const abortController = new AbortController()
    state.abortController.value = abortController
    state.loading.value = true
    state.runMeta.value = null
    const existingMessage = conversation.messages.find((item) => item.id === confirmation.messageId)
    let assistantMessage: LocalAiChatMessage = {
      ...(existingMessage ?? {
        id: confirmation.messageId,
        conversationId,
        role: 'assistant' as const,
        content: '',
        citations: [],
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      }),
      status: 'streaming',
    }
    state.streamingMessageId.value = assistantMessage.id
    state.streamingMessages.value = existingMessage
      ? conversation.messages.map((item) =>
          item.id === assistantMessage.id ? assistantMessage : item
        )
      : [...conversation.messages, assistantMessage]
    let canContinueSessionAutoApproval = false
    let completed = false
    const isStopped = () =>
      Boolean(state.stopPromise.value) &&
      abortController.signal.aborted &&
      state.conversation.value?.id === conversationId
    const updateAssistantMessage = () => {
      state.streamingMessages.value = state.streamingMessages.value.map((item) =>
        item.id === assistantMessage.id ? { ...assistantMessage } : item
      )
    }
    let streamedConfirmation: AiChatPendingConfirmation | null = null

    try {
      const onEvent = (event: AiChatStreamEvent) => {
        if (disposed || abortController.signal.aborted) return
        if (event.type === 'assistant_segment_start') {
          const hasQueuedUserMessage = state.streamingMessages.value.some(
            (item) =>
              item.role === 'user' &&
              !conversation.messages.some((message) => String(message.id) === String(item.id))
          )
          if (hasQueuedUserMessage) {
            assistantMessage.status = 'done'
            updateAssistantMessage()
            assistantMessage = createStreamingAssistantMessage()
            state.streamingMessageId.value = assistantMessage.id
            state.streamingMessages.value = [...state.streamingMessages.value, assistantMessage]
          }
        }

        if (
          applyAiChatStreamEvent(
            event,
            assistantMessage,
            state,
            updateAssistantMessage,
            (confirmation) => {
              streamedConfirmation = confirmation
            }
          )
        )
          return

        if (event.type === 'done') {
          completed = true
          assistantMessage = {
            ...event.message,
            id: event.message.id,
            status: 'done',
          }
          updateAssistantMessage()
          mergeCompletedAssistantMessage(event.message, event.conversation)
          syncMessageConfirmations(
            event.message.conversationId,
            event.message.id,
            event.confirmations.length
              ? event.confirmations
              : streamedConfirmation
                ? [streamedConfirmation]
                : [],
            confirmationId
          )
        }

        if (event.type === 'error') {
          throwStreamError(event, assistantMessage, updateAssistantMessage, undefined, isStopped)
        }
      }
      if (action === 'confirm') {
        await streamAiAgentActionConfirmation(
          token(),
          conversationId,
          confirmationId,
          onEvent,
          abortController.signal,
          userTimeZone(),
          autoApprove
        )
      } else {
        await streamAiAgentActionCancellation(
          token(),
          conversationId,
          confirmationId,
          onEvent,
          abortController.signal,
          userTimeZone()
        )
      }

      if (disposed || abortController.signal.aborted) return false
      try {
        const persistedConversation = await getAiChatConversation(token(), conversationId)
        if (disposed || abortController.signal.aborted) return false
        const previousConversation = state.conversation.value
        if (previousConversation && previousConversation.id !== conversationId) return false
        state.conversation.value = {
          ...persistedConversation,
          messages: mergeAiChatMessages(
            previousConversation?.id === conversationId
              ? previousConversation.messages
              : conversation.messages,
            persistedConversation.messages
          ),
        }
        presentLatestConfirmation(state.confirmations.value)
      } catch {
        // Keep the completed message and confirmation state from the done event.
      }
      state.streamingMessages.value = []
      canContinueSessionAutoApproval = action === 'confirm'
      await refreshConversations().catch(() => undefined)
      return true
    } catch (error) {
      if (disposed) return false
      if (completed) {
        state.streamingMessages.value = []
        return true
      }
      if (action === 'cancel') {
        state.streamingMessages.value = []
        if (!isStopped() && !(error instanceof DOMException && error.name === 'AbortError')) {
          toast.error(error instanceof Error ? error.message : translate('common.error'))
        }
        return false
      }
      if (isStopped()) {
        assistantMessage.content = assistantMessage.content.trim()
          ? assistantMessage.content
          : translate('ai_chat.stopped_message')
        assistantMessage.status = 'interrupted'
        updateAssistantMessage()
        return false
      }
      if (autoApprove) {
        try {
          const persistedConversation = await getAiChatConversation(token(), conversationId)
          if (disposed || abortController.signal.aborted) return false
          const currentConversation = state.conversation.value
          if (currentConversation?.id === conversationId) {
            state.conversation.value = {
              ...persistedConversation,
              messages: mergeAiChatMessages(
                currentConversation.messages,
                persistedConversation.messages
              ),
            }
            state.streamingMessages.value = []
            presentLatestConfirmation(state.confirmations.value)
            if (!state.confirmations.value.some((item) => item.id === confirmationId)) {
              canContinueSessionAutoApproval = true
              await refreshConversations()
              return true
            }
          }
        } catch {
          // Keep the existing approval state if the reconciliation request fails.
        }
        presentLatestConfirmation(state.confirmations.value)
      }
      if (error instanceof DOMException && error.name === 'AbortError') {
        assistantMessage.status = assistantMessage.content.trim() ? 'interrupted' : 'done'
        updateAssistantMessage()
      } else {
        const errorMessage = error instanceof Error ? error.message : translate('common.error')
        assistantMessage.content = assistantMessage.content.trim()
          ? `${assistantMessage.content}\n\n${errorMessage}`
          : errorMessage
        assistantMessage.status = 'error'
        updateAssistantMessage()
        toast.error(errorMessage)
      }
      return false
    } finally {
      finishStreamRun(abortController, canContinueSessionAutoApproval)
    }
  }

  async function confirmAction(conversationId: number, confirmationId: number) {
    return resolveConfirmationAction(conversationId, confirmationId, 'confirm')
  }

  async function cancelAction(conversationId: number, confirmationId: number) {
    return resolveConfirmationAction(conversationId, confirmationId, 'cancel')
  }

  return { send, confirmAction, cancelAction }
}
