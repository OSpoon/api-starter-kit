import type { ComputedRef } from 'vue'
import { toast } from 'vue-sonner'

import {
  type AiChatConfirmation,
  type AiChatConversation,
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
  const userTimeZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone

  function autoApprovePendingIfGranted() {
    if (state.stopPromise.value) return
    const conversation = state.conversation.value
    const confirmation = state.confirmations.value.at(-1)
    if (
      conversation?.approvalMode === 'session_auto' &&
      conversation.sessionAutoApprovalGranted &&
      confirmation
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

    if (state.loading.value && state.conversation.value && !regenerateAssistantMessageId) {
      if (file) {
        toast.error(translate('ai_chat.pdf.queue_unavailable'))
        return
      }
      try {
        const queued = await queueAiChatMessage(token(), state.conversation.value.id, message, mode)
        state.streamingMessages.value = [
          ...state.streamingMessages.value,
          { id: String(queued.message.id), role: 'user', content: queued.message.content },
        ]
      } catch (error) {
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
    const newlyCreatedConfirmationIds = new Set<number>()
    let completedAssistantMessageId: number | null = null
    let streamedConfirmation: AiChatPendingConfirmation | null = null
    let streamedUserMessageId: number | undefined

    const updateAssistantMessage = () => {
      state.streamingMessages.value = state.streamingMessages.value.map((item) =>
        item.id === assistantMessage.id ? { ...assistantMessage } : item
      )
    }

    try {
      const conversation = await ensureConversation()
      await streamAiChatMessage(
        token(),
        conversation.id,
        message,
        (event) => {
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
            if (assistantMessage.content.trim()) {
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
            completedAssistantMessageId = event.message.id
            event.confirmations.forEach((confirmation) =>
              newlyCreatedConfirmationIds.add(confirmation.id)
            )
            state.conversation.value = {
              ...(state.conversation.value ?? {}),
              ...event.conversation,
              messages: state.conversation.value?.messages ?? [],
              messagesMeta: state.conversation.value?.messagesMeta,
              confirmations: [...state.confirmations.value, ...event.confirmations],
            }
            state.confirmations.value = state.conversation.value.confirmations ?? []
            state.streamingMessageId.value = null
            state.streamingMessages.value = []
            const confirmation = event.confirmations.at(-1) ?? streamedConfirmation
            if (confirmation) {
              const attachedConfirmation =
                'messageId' in confirmation && typeof confirmation.messageId === 'number'
                  ? (confirmation as AiChatConfirmation)
                  : { ...confirmation, messageId: event.message.id }
              presentLatestConfirmation([attachedConfirmation])
            }
          }

          if (event.type === 'error') {
            if (state.stopPromise.value) {
              assistantMessage.content = assistantMessage.content.trim()
                ? assistantMessage.content
                : translate('ai_chat.stopped_message')
              assistantMessage.status = 'interrupted'
              updateAssistantMessage()
              throw new DOMException('AI request was stopped', 'AbortError')
            }
            const streamedMessageId = assistantMessage.id
            if (event.assistantMessage) {
              const streamedMessage = assistantMessage
              assistantMessage = {
                ...event.assistantMessage,
                id: String(event.assistantMessage.id),
                status: 'error',
                activity: streamedMessage.activity,
                plan: streamedMessage.plan,
                timeline: streamedMessage.timeline,
              }
              state.streamingMessages.value = state.streamingMessages.value.map((item) =>
                item.id === streamedMessageId ? assistantMessage : item
              )
              if (state.conversation.value?.id === event.assistantMessage.conversationId) {
                state.conversation.value = {
                  ...state.conversation.value,
                  messages: mergeAiChatMessages(state.conversation.value.messages, [
                    event.assistantMessage,
                  ]),
                }
              }
            } else {
              assistantMessage.content = event.message
              assistantMessage.citations = []
              assistantMessage.status = 'error'
              updateAssistantMessage()
            }
            throw new Error(event.message)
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
      const persistedConversation = await getAiChatConversation(token(), conversation.id)
      const previousConversation = state.conversation.value
      state.conversation.value = {
        ...persistedConversation,
        messages: mergeAiChatMessages(
          previousConversation?.messages ?? [],
          persistedConversation.messages
        ),
        messagesMeta: persistedConversation.messagesMeta
          ? {
              ...persistedConversation.messagesMeta,
              currentPage: Math.max(
                previousConversation?.messagesMeta?.currentPage ?? 1,
                persistedConversation.messagesMeta.currentPage
              ),
            }
          : previousConversation?.messagesMeta,
      }
      state.confirmations.value = persistedConversation.confirmations ?? []
      const latestCreatedConfirmation = state.confirmations.value
        .filter(
          (confirmation) =>
            newlyCreatedConfirmationIds.has(confirmation.id) ||
            confirmation.messageId === completedAssistantMessageId
        )
        .at(-1)
      if (latestCreatedConfirmation) presentLatestConfirmation([latestCreatedConfirmation])
      canContinueSessionAutoApproval = true
      await refreshConversations()
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') {
        assistantMessage.status = assistantMessage.content.trim() ? 'interrupted' : 'done'
        updateAssistantMessage()
      } else if (state.stopPromise.value) {
        assistantMessage.content = assistantMessage.content.trim()
          ? assistantMessage.content
          : translate('ai_chat.stopped_message')
        assistantMessage.status = 'interrupted'
        updateAssistantMessage()
      } else {
        if (error instanceof AiChatStreamIncompleteError && state.conversation.value) {
          try {
            const persistedConversation = await getAiChatConversation(
              token(),
              state.conversation.value.id
            )
            const previousConversation = state.conversation.value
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
              state.confirmations.value = persistedConversation.confirmations ?? []
              state.streamingMessageId.value = null
              state.streamingMessages.value = []
              await refreshConversations()
              return
            }
          } catch {
            // Fall through to the rendered-content fallback below.
          }
        }
        if (error instanceof AiChatStreamIncompleteError && assistantMessage.content.trim()) {
          assistantMessage.status = 'done'
          state.streamingMessageId.value = null
          updateAssistantMessage()
          return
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
      if (state.abortController.value === abortController) {
        state.abortController.value = null
        state.streamingMessageId.value = null
        state.loading.value = Boolean(state.stopPromise.value)
      }
      if (canContinueSessionAutoApproval && !state.stopPromise.value) {
        autoApprovePendingIfGranted()
      }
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

    const conversation = state.conversation.value
    if (!conversation || conversation.id !== conversationId || state.loading.value) return false
    const confirmation = state.confirmations.value.find((item) => item.id === confirmationId)
    if (!confirmation) return false
    if (autoApprove && state.pendingConfirmation.value?.id === confirmationId) {
      state.pendingConfirmation.value = null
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
    const updateAssistantMessage = () => {
      state.streamingMessages.value = state.streamingMessages.value.map((item) =>
        item.id === assistantMessage.id ? { ...assistantMessage } : item
      )
    }
    let streamedConfirmation: AiChatPendingConfirmation | null = null

    try {
      const onEvent = (event: AiChatStreamEvent) => {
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
          assistantMessage = {
            ...event.message,
            id: event.message.id,
            status: 'done',
          }
          updateAssistantMessage()
          state.conversation.value = {
            ...(state.conversation.value ?? conversation),
            ...event.conversation,
            messages: state.conversation.value?.messages ?? conversation.messages,
            confirmations:
              action === 'cancel'
                ? event.confirmations
                : [...state.confirmations.value, ...event.confirmations],
          }
          state.confirmations.value = state.conversation.value.confirmations ?? []
          const latestConfirmation = event.confirmations.at(-1) ?? streamedConfirmation
          if (latestConfirmation) {
            const attachedConfirmation =
              'messageId' in latestConfirmation && typeof latestConfirmation.messageId === 'number'
                ? (latestConfirmation as AiChatConfirmation)
                : { ...latestConfirmation, messageId: event.message.id }
            presentLatestConfirmation([attachedConfirmation])
          }
        }

        if (event.type === 'error') {
          if (state.stopPromise.value) {
            assistantMessage.content = assistantMessage.content.trim()
              ? assistantMessage.content
              : translate('ai_chat.stopped_message')
            assistantMessage.status = 'interrupted'
            updateAssistantMessage()
            throw new DOMException('AI request was stopped', 'AbortError')
          }
          assistantMessage.content = event.assistantMessage?.content ?? event.message
          assistantMessage.status = 'error'
          updateAssistantMessage()
          throw new Error(event.message)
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

      const persistedConversation = await getAiChatConversation(token(), conversationId)
      const previousConversation = state.conversation.value
      state.conversation.value = {
        ...persistedConversation,
        messages: mergeAiChatMessages(
          previousConversation?.messages ?? conversation.messages,
          persistedConversation.messages
        ),
      }
      state.streamingMessages.value = []
      state.confirmations.value = persistedConversation.confirmations ?? []
      presentLatestConfirmation(state.confirmations.value)
      canContinueSessionAutoApproval = action === 'confirm'
      await refreshConversations()
      return true
    } catch (error) {
      if (action === 'cancel') {
        state.streamingMessages.value = []
        if (
          !state.stopPromise.value &&
          !(error instanceof DOMException && error.name === 'AbortError')
        ) {
          toast.error(error instanceof Error ? error.message : translate('common.error'))
        }
        return false
      }
      if (state.stopPromise.value) {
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
          const currentConversation = state.conversation.value
          if (currentConversation?.id === conversationId) {
            state.conversation.value = {
              ...persistedConversation,
              messages: mergeAiChatMessages(
                currentConversation.messages,
                persistedConversation.messages
              ),
            }
            state.confirmations.value = persistedConversation.confirmations ?? []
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
        assistantMessage.status = assistantMessage.content ? 'interrupted' : 'done'
        updateAssistantMessage()
      } else {
        assistantMessage.content =
          error instanceof Error ? error.message : translate('common.error')
        assistantMessage.status = 'error'
        updateAssistantMessage()
        toast.error(assistantMessage.content)
      }
      return false
    } finally {
      if (state.abortController.value === abortController) {
        state.abortController.value = null
        state.streamingMessageId.value = null
        state.loading.value = Boolean(state.stopPromise.value)
      }
      if (canContinueSessionAutoApproval && !state.stopPromise.value) {
        autoApprovePendingIfGranted()
      }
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
