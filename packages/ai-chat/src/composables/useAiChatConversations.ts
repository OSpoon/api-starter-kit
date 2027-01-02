import { ApiError } from '@api-starter-kit/api-client/api'
import { tryOnScopeDispose } from '@vueuse/core'
import type { Ref } from 'vue'
import { toast } from 'vue-sonner'

import {
  type AiChatConfirmation,
  type AiChatConversation,
  type AiChatConversationPage,
  type AiChatConversationSummary,
  type AiChatCredentialDisclosure,
  type AiChatMessage,
  type AiChatRunMeta,
  createAiChatConversation,
  deleteAiChatConversation,
  getAiChatConversation,
  listAiChatConversations,
  updateAiChatConversationApprovalMode,
} from '../api'
import { hasAiChatConversationContent, mergeAiChatMessages } from '../conversation-state'
import type { LocalAiChatMessage } from '../types'

export type AiChatConversationState = {
  loading: Ref<boolean>
  conversation: Ref<AiChatConversation | null>
  conversations: Ref<AiChatConversationSummary[]>
  conversationPage: Ref<number>
  conversationLastPage: Ref<number>
  loadingConversations: Ref<boolean>
  loadingOlderMessages: Ref<boolean>
  streamingMessages: Ref<Array<AiChatMessage | LocalAiChatMessage>>
  streamingMessageId: Ref<string | number | null>
  abortController: Ref<AbortController | null>
  stopPromise: Ref<Promise<void> | null>
  confirmations: Ref<AiChatConfirmation[]>
  credentialDisclosure?: Ref<AiChatCredentialDisclosure | null>
  pendingConfirmation: Readonly<Ref<AiChatConfirmation | null>>
  approvalDismissed: Ref<boolean>
  runMeta: Ref<AiChatRunMeta | null>
}

export function useAiChatConversations(
  token: Ref<string | null> | (() => string | null),
  translate: (key: string) => string,
  state: AiChatConversationState,
  presentLatestConfirmation: (confirmations: AiChatConfirmation[]) => void
) {
  const getToken = () => (typeof token === 'function' ? token() : token.value)
  let creatingConversation = false
  let selectionVersion = 0
  let selectController: AbortController | null = null

  tryOnScopeDispose(() => {
    selectionVersion += 1
    selectController?.abort()
    selectController = null
  })

  function applyConversationPage(result: AiChatConversationPage, append: boolean) {
    state.conversations.value = append
      ? [
          ...state.conversations.value,
          ...result.items.filter(
            (item) => !state.conversations.value.some((existing) => existing.id === item.id)
          ),
        ]
      : result.items
    state.conversationPage.value = result.meta.currentPage
    state.conversationLastPage.value = result.meta.lastPage
  }

  async function refresh() {
    state.loadingConversations.value = true
    try {
      applyConversationPage(await listAiChatConversations(getToken()), false)
    } finally {
      state.loadingConversations.value = false
    }
  }

  async function loadMoreConversations() {
    if (
      state.loadingConversations.value ||
      state.conversationPage.value >= state.conversationLastPage.value
    ) {
      return
    }
    state.loadingConversations.value = true
    try {
      const result = await listAiChatConversations(getToken(), state.conversationPage.value + 1)
      applyConversationPage(result, true)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : translate('common.error'))
    } finally {
      state.loadingConversations.value = false
    }
  }

  async function loadOlderMessages() {
    const conversation = state.conversation.value
    const meta = conversation?.messagesMeta
    if (
      !conversation ||
      !meta ||
      state.loadingOlderMessages.value ||
      meta.currentPage >= meta.lastPage
    )
      return

    state.loadingOlderMessages.value = true
    try {
      const result = await getAiChatConversation(getToken(), conversation.id, meta.currentPage + 1)
      const current = state.conversation.value
      if (!current || current.id !== conversation.id) return
      state.conversation.value = {
        ...current,
        messages: mergeAiChatMessages(result.messages, current.messages),
        messagesMeta: result.messagesMeta,
        confirmations: result.confirmations ?? current.confirmations,
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : translate('common.error'))
    } finally {
      state.loadingOlderMessages.value = false
    }
  }

  async function ensure() {
    if (state.conversation.value) return state.conversation.value

    const version = selectionVersion
    const conversation = await createAiChatConversation(getToken())
    if (selectionVersion === version && !state.conversation.value) {
      state.conversation.value = conversation
    }
    await refresh().catch(() => undefined)
    return conversation
  }

  function resetCurrentConversation() {
    state.abortController.value?.abort()
    state.abortController.value = null
    state.streamingMessages.value = []
    state.streamingMessageId.value = null
    state.confirmations.value = []
    state.approvalDismissed.value = false
    state.runMeta.value = null
    state.loading.value = Boolean(state.stopPromise.value)
  }

  async function createNew() {
    if (creatingConversation) return
    creatingConversation = true
    const version = ++selectionVersion
    selectController?.abort()
    selectController = null
    state.loading.value = true
    try {
      const shouldReuseEmptyConversation =
        state.conversation.value &&
        !hasAiChatConversationContent(state.conversation.value.messages) &&
        !hasAiChatConversationContent(state.streamingMessages.value)

      resetCurrentConversation()
      if (shouldReuseEmptyConversation) return

      state.loading.value = true
      const created = await createAiChatConversation(getToken())
      if (selectionVersion !== version) return
      state.conversation.value = created
      await refresh().catch(() => undefined)
    } catch (error) {
      if (selectionVersion !== version) return
      toast.error(
        error instanceof ApiError && error.status === 429
          ? translate('ai_chat.rate_limited')
          : error instanceof Error
            ? error.message
            : translate('common.error')
      )
    } finally {
      creatingConversation = false
      if (
        selectionVersion === version &&
        !state.abortController.value &&
        !state.stopPromise.value
      ) {
        state.loading.value = false
      }
    }
  }

  async function select(id: string | number) {
    const version = ++selectionVersion
    selectController?.abort()
    const controller = new AbortController()
    selectController = controller
    state.loading.value = true
    try {
      const nextConversation = await getAiChatConversation(
        getToken(),
        Number(id),
        1,
        controller.signal
      )
      if (controller.signal.aborted || selectionVersion !== version) return
      resetCurrentConversation()
      state.conversation.value = nextConversation
      presentLatestConfirmation(state.confirmations.value)
    } catch (error) {
      if (
        controller.signal.aborted ||
        selectionVersion !== version ||
        (error instanceof DOMException && error.name === 'AbortError')
      ) {
        return
      }
      toast.error(error instanceof Error ? error.message : translate('common.error'))
    } finally {
      if (selectController === controller) {
        selectController = null
        if (!state.abortController.value && !state.stopPromise.value) {
          state.loading.value = false
        }
      }
    }
  }

  async function updateApprovalMode(approvalMode: AiChatConversationSummary['approvalMode']) {
    const conversation = await ensure()
    const updated = await updateAiChatConversationApprovalMode(
      getToken(),
      conversation.id,
      approvalMode
    )
    if (state.conversation.value?.id === conversation.id) {
      state.conversation.value = { ...state.conversation.value, ...updated }
    }
    state.conversations.value = state.conversations.value.map((item) =>
      item.id === conversation.id ? { ...item, ...updated } : item
    )
  }

  async function remove(id: string | number) {
    const targetId = Number(id)
    state.loading.value = true
    try {
      await deleteAiChatConversation(getToken(), targetId)
      if (state.conversation.value?.id === targetId) {
        selectionVersion += 1
        selectController?.abort()
        selectController = null
        resetCurrentConversation()
        state.conversation.value = null
      }
      await refresh()
      toast.success(translate('common.success'))
    } catch (error) {
      toast.error(error instanceof Error ? error.message : translate('common.error'))
    } finally {
      if (!selectController && !state.abortController.value && !state.stopPromise.value) {
        state.loading.value = false
      }
    }
  }

  return {
    refresh,
    loadMoreConversations,
    loadOlderMessages,
    ensure,
    createNew,
    select,
    remove,
    updateApprovalMode,
  }
}
