import { useRoute } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { computed, onScopeDispose, onMounted, ref, watch } from 'vue'
import { hasRuntimeEmbedAuth } from '@api-starter-kit/api-client/api'
import { useAuthStore } from '@api-starter-kit/api-client/stores/auth'
import { useSettingsStore } from '@api-starter-kit/api-client/stores/settings'
import { toast } from 'vue-sonner'

import type { AiChatConfirmation, AiChatCredentialDisclosure, AiChatRunMeta } from '../api'
import {
  type AiChatConversation,
  type AiChatConversationSummary,
  type AiChatMessage,
  type AiChatUsageSummary,
  getAiChatConversation,
  getAiChatUsage,
  stopAiChatConversation,
  transcribeAiChatAudio,
} from '../api'
import { useAiChatConversations } from './useAiChatConversations'
import { useAiChatStream } from './useAiChatStream'
import { mergeAiChatMessages } from '../conversation-state'
import {
  formatAiChatMessagesAsMarkdown,
  resolveAiChatImageMarkdown,
  stripAiChatActionMarkers,
} from '../markdown'
import { getAiChatMessageImageDataUrl } from '../message-image'
import type { DisplayAiChatMessage, LocalAiChatMessage } from '../types'
import { useCopyText } from '@api-starter-kit/ui/lib/clipboard'

export function useAiChat() {
  const route = useRoute()
  const { t } = useI18n()
  const auth = useAuthStore()
  const { copy: copyText } = useCopyText()
  const settingsStore = useSettingsStore()

  const aiLoading = ref(false)
  const aiConversation = ref<AiChatConversation | null>(null)
  const aiConversations = ref<AiChatConversationSummary[]>([])
  const aiConversationsPage = ref(1)
  const aiConversationsLastPage = ref(1)
  const aiConversationsLoading = ref(false)
  const aiOlderMessagesLoading = ref(false)
  const aiStreamingMessages = ref<Array<AiChatMessage | LocalAiChatMessage>>([])
  const aiStreamingMessageId = ref<string | number | null>(null)
  const aiAbortController = ref<AbortController | null>(null)
  const aiStopPromise = ref<Promise<void> | null>(null)
  const aiConfirmations = computed({
    get: () => aiConversation.value?.confirmations ?? [],
    set: (confirmations: AiChatConfirmation[]) => {
      if (aiConversation.value) {
        aiConversation.value = { ...aiConversation.value, confirmations }
      }
    },
  })
  const aiConfirming = ref(false)
  const aiCancelling = ref(false)
  const aiApprovalDismissed = ref(false)
  const pendingAiConfirmation = computed(() => {
    if (aiApprovalDismissed.value) return null
    return [...aiConfirmations.value].sort((left, right) => left.id - right.id).at(-1) ?? null
  })
  const aiApprovalModeUpdating = ref(false)
  const aiCredentialDisclosure = ref<AiChatCredentialDisclosure | null>(null)
  const aiRunMeta = ref<AiChatRunMeta | null>(null)
  const aiVoiceTranscribing = ref(false)
  const aiUsage = ref<AiChatUsageSummary | null>(null)
  const aiUsageLoading = ref(false)
  const aiUsageError = ref<string | null>(null)

  async function refreshAiUsage() {
    if (!auth.token && !hasRuntimeEmbedAuth()) {
      aiUsage.value = null
      return
    }

    aiUsageLoading.value = true
    aiUsageError.value = null
    try {
      aiUsage.value = await getAiChatUsage(auth.token)
    } catch (error) {
      aiUsageError.value = error instanceof Error ? error.message : t('common.error')
    } finally {
      aiUsageLoading.value = false
    }
  }

  const conversationManager = useAiChatConversations(
    () => auth.token,
    (key) => t(key),
    {
      loading: aiLoading,
      conversation: aiConversation,
      conversations: aiConversations,
      conversationPage: aiConversationsPage,
      conversationLastPage: aiConversationsLastPage,
      loadingConversations: aiConversationsLoading,
      loadingOlderMessages: aiOlderMessagesLoading,
      streamingMessages: aiStreamingMessages,
      streamingMessageId: aiStreamingMessageId,
      abortController: aiAbortController,
      stopPromise: aiStopPromise,
      confirmations: aiConfirmations,
      pendingConfirmation: pendingAiConfirmation,
      approvalDismissed: aiApprovalDismissed,
      runMeta: aiRunMeta,
    },
    presentLatestAiConfirmation
  )

  const displayedAiChatMessages = computed<DisplayAiChatMessage[]>(() => {
    const messages = aiStreamingMessages.value.length
      ? aiStreamingMessages.value
      : (aiConversation.value?.messages ?? [])
    return messages
  })
  const hasMoreAiConversations = computed(
    () => aiConversationsPage.value < aiConversationsLastPage.value
  )
  const hasOlderAiMessages = computed(() => {
    const meta = aiConversation.value?.messagesMeta
    return Boolean(meta && meta.currentPage < meta.lastPage)
  })

  const aiPageContext = computed(() => {
    const lastMatched = [...route.matched].reverse().find((matched) => matched.meta.title)
    const title = lastMatched ? t(lastMatched.meta.title as string) : settingsStore.platformName

    return {
      route: route.path,
      title,
    }
  })

  function getDisplayedAiMessages() {
    return aiStreamingMessages.value.length
      ? aiStreamingMessages.value
      : (aiConversation.value?.messages ?? [])
  }

  async function handleAiStop() {
    const streamingMessageId = aiStreamingMessageId.value
    const activeAssistantMessageId = [...aiStreamingMessages.value]
      .reverse()
      .find((item) => item.role === 'assistant')?.id
    const abortController = aiAbortController.value
    const conversationId = aiConversation.value?.id
    if (aiStopPromise.value || !conversationId) return
    aiLoading.value = true
    const previousMessages = aiStreamingMessages.value
    aiStreamingMessages.value = aiStreamingMessages.value.map((item) =>
      item.role === 'assistant' &&
      (item.id === streamingMessageId || item.id === activeAssistantMessageId)
        ? {
            ...item,
            content: item.content.trim() ? item.content : t('ai_chat.stopped_message'),
            status: 'interrupted' as const,
          }
        : item
    )
    const optimisticMessages = aiStreamingMessages.value
    const stopPromise = (async () => {
      let stopError: unknown = null
      try {
        await stopAiChatConversation(auth.token, conversationId)
      } catch (error: unknown) {
        stopError = error
      }
      if (aiConversation.value?.id !== conversationId) return
      try {
        const stoppedConversation = await getAiChatConversation(auth.token, conversationId)
        const previousConversation = aiConversation.value
        if (previousConversation?.id !== conversationId) return
        aiConversation.value = {
          ...stoppedConversation,
          messages: mergeAiChatMessages(
            previousConversation.messages,
            stoppedConversation.messages
          ),
          messagesMeta: stoppedConversation.messagesMeta
            ? {
                ...stoppedConversation.messagesMeta,
                currentPage: Math.max(
                  previousConversation.messagesMeta?.currentPage ?? 1,
                  stoppedConversation.messagesMeta.currentPage
                ),
              }
            : previousConversation.messagesMeta,
        }
        aiStreamingMessages.value = []
        presentLatestAiConfirmation()
        void conversationManager.refresh().catch(() => undefined)
      } catch (reconcileError: unknown) {
        if (stopError) {
          if (
            aiConversation.value?.id === conversationId &&
            aiStreamingMessages.value === optimisticMessages
          ) {
            aiStreamingMessages.value = previousMessages.map((item) =>
              item.role === 'assistant' &&
              (item.id === streamingMessageId || item.id === activeAssistantMessageId)
                ? { ...item, status: 'error' as const }
                : item
            )
          }
          toast.error(stopError instanceof Error ? stopError.message : t('common.error'))
          return
        }
        toast.error(reconcileError instanceof Error ? reconcileError.message : t('common.error'))
      }
    })().finally(() => {
      if (aiStopPromise.value !== stopPromise) return
      aiStopPromise.value = null
      if (!aiAbortController.value) aiLoading.value = false
      if (aiStreamingMessageId.value === streamingMessageId) {
        aiStreamingMessageId.value = null
      }
    })
    aiStopPromise.value = stopPromise
    abortController?.abort()
  }

  async function handleAiCopyMessage(message: DisplayAiChatMessage) {
    try {
      const cleaned = stripAiChatActionMarkers(message.content)
      const image = cleaned.includes('attachment:image')
        ? await getAiChatMessageImageDataUrl(message, auth.token)
        : undefined
      await copyText(await resolveAiChatImageMarkdown(cleaned, image))
      toast.success(t('ai_chat.copy_success'))
    } catch {
      toast.error(t('ai_chat.copy_failed'))
    }
  }

  async function handleAiCopyMessagesAsMarkdown(messages: DisplayAiChatMessage[]) {
    if (messages.length === 0) {
      return
    }

    try {
      const imageResults = await Promise.allSettled(
        messages.map((message) => getAiChatMessageImageDataUrl(message, auth.token))
      )
      const markdownMessages = await Promise.all(
        messages.map(async (message, index) => {
          const imageResult = imageResults[index]
          const imageDataUrl = imageResult?.status === 'fulfilled' ? imageResult.value : undefined
          const imageMarkdown = imageDataUrl
            ? `![${t('ai_chat.image.preview')}](${imageDataUrl})`
            : ''
          const cleaned = stripAiChatActionMarkers(message.content)
          return {
            role: message.role,
            content: [
              await resolveAiChatImageMarkdown(cleaned, imageDataUrl),
              ...(message.role === 'user' ? [imageMarkdown] : []),
            ]
              .filter(Boolean)
              .join('\n\n'),
          }
        })
      )
      await copyText(
        formatAiChatMessagesAsMarkdown(markdownMessages, {
          conversation: t('ai_chat.shared_conversation'),
          user: t('ai_chat.user'),
          assistant: t('ai_chat.assistant'),
        })
      )
      toast.success(t('ai_chat.share_success'))
    } catch {
      toast.error(t('ai_chat.copy_failed'))
    }
  }

  async function handleAiCopyCredential(credential: AiChatCredentialDisclosure) {
    try {
      await copyText(credential.value)
      toast.success(t('ai_chat.credential.copy_success'))
    } catch {
      toast.error(t('ai_chat.credential.copy_failed'))
    }
  }

  function presentLatestAiConfirmation() {
    aiApprovalDismissed.value = false
  }

  async function handleAiApprovalModeChange(mode: AiChatConversationSummary['approvalMode']) {
    if (
      aiConversation.value?.approvalMode === mode ||
      (!aiConversation.value && mode === 'manual')
    ) {
      return
    }
    aiApprovalModeUpdating.value = true
    try {
      await conversationManager.updateApprovalMode(mode)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t('common.error'))
    } finally {
      aiApprovalModeUpdating.value = false
    }
  }

  async function refreshAiConfirmationState(conversationId: number) {
    try {
      const refreshed = await getAiChatConversation(auth.token, conversationId)
      const current = aiConversation.value
      if (!current || current.id !== conversationId) return

      aiConversation.value = {
        ...current,
        messages: mergeAiChatMessages(current.messages, refreshed.messages),
        confirmations: refreshed.confirmations ?? [],
      }
      presentLatestAiConfirmation()
    } catch {
      // Keep the current card available when the refresh itself fails.
    }
  }

  async function dismissAiConfirmation() {
    const confirmation = pendingAiConfirmation.value
    const conversation = aiConversation.value
    if (!confirmation || !conversation || aiCancelling.value) return

    aiCancelling.value = true
    aiApprovalDismissed.value = true

    try {
      const succeeded = await streamAiCancellation(conversation.id, confirmation.id)
      if (aiConversation.value?.id !== conversation.id) return
      if (succeeded) {
        aiApprovalDismissed.value = false
      } else {
        aiApprovalDismissed.value = false
        await refreshAiConfirmationState(conversation.id)
      }
    } catch (error) {
      if (aiConversation.value?.id === conversation.id) {
        aiApprovalDismissed.value = false
        await refreshAiConfirmationState(conversation.id)
      }
      toast.error(error instanceof Error ? error.message : t('common.error'))
    } finally {
      aiCancelling.value = false
    }
  }

  async function handleAiRetryMessage(message: DisplayAiChatMessage) {
    const messages = getDisplayedAiMessages()
    const messageIndex = messages.findIndex((item) => item.id === message.id)
    const previousUserMessage = messages
      .slice(0, messageIndex >= 0 ? messageIndex : messages.length)
      .reverse()
      .find((item) => item.role === 'user')

    if (!previousUserMessage) {
      return
    }

    const assistantMessageId = Number(message.id)
    await handleAiSend(
      previousUserMessage.content,
      'steer',
      Number.isSafeInteger(assistantMessageId) && assistantMessageId > 0
        ? assistantMessageId
        : undefined
    )
  }

  let transcription: AbortController | undefined
  function cancelTranscription() {
    transcription?.abort()
    transcription = undefined
    aiVoiceTranscribing.value = false
  }
  onScopeDispose(cancelTranscription)
  watch(() => aiConversation.value?.id, cancelTranscription)
  async function handleAiVoiceSend(audio: Blob, fileName: string) {
    cancelTranscription()
    const controller = new AbortController()
    transcription = controller
    aiVoiceTranscribing.value = true
    try {
      const text = await transcribeAiChatAudio(auth.token, audio, fileName, controller.signal)
      if (controller.signal.aborted) return
      transcription = undefined
      // Return to the normal composer as soon as ASR finishes. The LLM stream
      // has its own loading state and must not keep the transcription UI open.
      aiVoiceTranscribing.value = false
      await handleAiSend(text)
    } catch (error) {
      if (controller.signal.aborted) return
      transcription = undefined
      toast.error(error instanceof Error ? error.message : t('ai_chat.voice.transcribe_failed'))
      aiVoiceTranscribing.value = false
    }
  }

  function handleAiSendAttachment(message: string, file: File) {
    return handleAiSend(message, 'steer', undefined, file)
  }

  const {
    send: handleAiSend,
    confirmAction: streamAiConfirmation,
    cancelAction: streamAiCancellation,
  } = useAiChatStream(
    () => auth.token,
    (key) => t(key),
    aiPageContext,
    {
      loading: aiLoading,
      conversation: aiConversation,
      conversations: aiConversations,
      conversationPage: aiConversationsPage,
      conversationLastPage: aiConversationsLastPage,
      loadingConversations: aiConversationsLoading,
      loadingOlderMessages: aiOlderMessagesLoading,
      streamingMessages: aiStreamingMessages,
      streamingMessageId: aiStreamingMessageId,
      abortController: aiAbortController,
      stopPromise: aiStopPromise,
      confirmations: aiConfirmations,
      pendingConfirmation: pendingAiConfirmation,
      approvalDismissed: aiApprovalDismissed,
      runMeta: aiRunMeta,
      credentialDisclosure: aiCredentialDisclosure,
    },
    conversationManager.ensure,
    conversationManager.refresh,
    presentLatestAiConfirmation
  )

  async function confirmAiConfirmation() {
    const confirmation = pendingAiConfirmation.value
    const conversation = aiConversation.value
    if (!confirmation || !conversation || aiConfirming.value || aiCancelling.value) return

    aiApprovalDismissed.value = true
    aiConfirming.value = true
    try {
      const succeeded = await streamAiConfirmation(conversation.id, confirmation.id)
      if (!succeeded && aiConversation.value?.id === conversation.id) {
        aiApprovalDismissed.value = false
        await refreshAiConfirmationState(conversation.id)
      }
    } catch (error) {
      if (aiConversation.value?.id === conversation.id) {
        aiApprovalDismissed.value = false
        await refreshAiConfirmationState(conversation.id)
      }
      toast.error(error instanceof Error ? error.message : t('common.error'))
    } finally {
      aiConfirming.value = false
    }
  }

  onMounted(() => {
    void conversationManager.refresh().catch(() => undefined)
    void refreshAiUsage()
  })

  watch(
    () => aiRunMeta.value?.agentRunId,
    (agentRunId, previousAgentRunId) => {
      if (agentRunId && agentRunId !== previousAgentRunId) {
        void refreshAiUsage()
      }
    }
  )

  return {
    aiLoading,
    aiConversation,
    aiConversations,
    aiConversationsLoading,
    hasMoreAiConversations,
    aiStreamingMessages,
    aiStreamingMessageId,
    pendingAiConfirmation,
    aiConfirmations,
    aiConfirming,
    aiCancelling,
    aiApprovalDismissed,
    aiApprovalMode: computed(() => aiConversation.value?.approvalMode ?? 'manual'),
    aiApprovalModeUpdating,
    aiCredentialDisclosure,
    aiRunMeta,
    aiUsage,
    aiUsageLoading,
    aiUsageError,
    aiVoiceTranscribing,
    displayedAiChatMessages,
    hasOlderAiMessages,
    aiOlderMessagesLoading,
    aiPageContext,
    refreshAiConversations: conversationManager.refresh,
    loadMoreAiConversations: conversationManager.loadMoreConversations,
    loadOlderAiMessages: conversationManager.loadOlderMessages,
    refreshAiUsage,
    ensureAiConversation: conversationManager.ensure,
    handleAiNewChat: conversationManager.createNew,
    handleAiSelectConversation: conversationManager.select,
    handleAiDeleteConversation: conversationManager.remove,
    handleAiStop,
    handleAiCopyMessage,
    handleAiCopyMessagesAsMarkdown,
    handleAiCopyCredential,
    presentLatestAiConfirmation,
    dismissAiConfirmation,
    confirmAiConfirmation,
    handleAiApprovalModeChange,
    handleAiRetryMessage,
    handleAiSend,
    handleAiSendAttachment,
    handleAiVoiceSend,
    cancelTranscription,
  }
}
