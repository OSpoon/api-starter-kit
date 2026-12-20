<script setup lang="ts">
import AiChatAssistant from '@api-starter-kit/ai-chat/components/AiChatAssistant.vue'
import { useAiChat } from '@api-starter-kit/ai-chat/composables/useAiChat'
import { usePermission } from '@api-starter-kit/api-client/permission'
import { SidebarInset, SidebarProvider } from '@api-starter-kit/ui/sidebar'

import AppSidebar from '@/components/AppSidebar.vue'
import SiteHeader from '@/components/SiteHeader.vue'
import { importAiEvaluationMessages } from '@/features/ai-evaluations/api'

const route = useRoute()
const { t } = useI18n()
const { can } = usePermission()

const {
  aiConversations,
  aiConversationsLoading,
  hasMoreAiConversations,
  aiConversation,
  aiStreamingMessageId,
  aiLoading,
  aiUsage,
  aiUsageError,
  aiUsageLoading,
  aiCredentialDisclosure,
  aiApprovalDismissed,
  aiApprovalMode,
  aiApprovalModeUpdating,
  aiVoiceTranscribing,
  pendingAiConfirmation,
  aiConfirming,
  aiCancelling,
  displayedAiChatMessages,
  hasOlderAiMessages,
  aiOlderMessagesLoading,
  handleAiNewChat,
  handleAiCopyMessage,
  handleAiCopyMessagesAsMarkdown,
  handleAiImportMessages,
  handleAiDeleteConversation,
  handleAiRetryMessage,
  confirmAiConfirmation,
  handleAiApprovalModeChange,
  dismissAiConfirmation,
  handleAiCopyCredential,
  handleAiSend,
  handleAiSendAttachment,
  handleAiVoiceSend,
  handleAiSelectConversation,
  handleAiStop,
  loadMoreAiConversations,
  loadOlderAiMessages,
  refreshAiUsage,
} = useAiChat({ importEvaluationMessages: importAiEvaluationMessages })

const assistantState = computed(() => ({
  conversation: {
    messages: displayedAiChatMessages.value,
    conversations: aiConversations.value,
    hasMoreConversations: hasMoreAiConversations.value,
    loadingConversations: aiConversationsLoading.value,
    hasOlderMessages: hasOlderAiMessages.value,
    loadingOlderMessages: aiOlderMessagesLoading.value,
    currentConversationId: aiConversation.value?.id ?? null,
    streamingMessageId: aiStreamingMessageId.value,
    loading: aiLoading.value,
    voiceTranscribing: aiVoiceTranscribing.value,
  },
  approval: {
    confirmation: aiApprovalDismissed.value ? null : pendingAiConfirmation.value,
    mode: aiApprovalMode.value,
    modeUpdating: aiApprovalModeUpdating.value,
    showModeSelector: true,
    confirming: aiConfirming.value,
    cancelling: aiCancelling.value,
    credentialDisclosure: aiCredentialDisclosure.value,
  },
  usage: {
    summary: aiUsage.value,
    loading: aiUsageLoading.value,
    error: aiUsageError.value,
  },
}))

const breadcrumbs = computed(() => {
  type Crumb = { label: string; to?: string }

  return route.matched
    .filter((matched) => matched.meta.title)
    .map((matched, index, matchedRoutes) => ({
      label: t(matched.meta.title as string),
      to: index < matchedRoutes.length - 1 ? matched.path : undefined,
    })) satisfies Crumb[]
})
</script>

<template>
  <SidebarProvider class="h-svh overflow-hidden">
    <AppSidebar />
    <SidebarInset class="flex min-h-0 flex-col overflow-hidden">
      <SiteHeader :breadcrumbs="breadcrumbs" />
      <div class="flex min-h-0 flex-1 flex-col bg-muted/5 font-sans">
        <div class="min-h-0 flex-1 overflow-auto">
          <RouterView />
        </div>
        <footer class="shrink-0 py-2 text-center text-sm text-muted-foreground">
          {{ t('footer.copyright') }}
        </footer>
      </div>
      <AiChatAssistant
        :assistant-state="assistantState"
        :can-import-evaluation="can('ai-evaluations:manage')"
        @clear="handleAiNewChat"
        @copy-message="handleAiCopyMessage"
        @copy-messages-as-markdown="handleAiCopyMessagesAsMarkdown"
        @import-messages="handleAiImportMessages"
        @delete-conversation="handleAiDeleteConversation"
        @load-more-conversations="loadMoreAiConversations"
        @load-older-messages="loadOlderAiMessages"
        @retry-message="handleAiRetryMessage"
        @approve-confirmation="confirmAiConfirmation"
        @approval-mode-change="handleAiApprovalModeChange"
        @dismiss-confirmation="dismissAiConfirmation"
        @dismiss-credential="aiCredentialDisclosure = null"
        @copy-credential="handleAiCopyCredential"
        @send="handleAiSend"
        @send-attachment="handleAiSendAttachment"
        @voice-send="handleAiVoiceSend"
        @select-conversation="handleAiSelectConversation"
        @stop="handleAiStop"
        @usage-open="refreshAiUsage"
      />
    </SidebarInset>
  </SidebarProvider>
</template>
