<script setup lang="ts">
import { ChevronDown, CircleCheck, Copy, ImageDown, LoaderCircle, X } from '@lucide/vue'
import { useDraggable, useIntervalFn } from '@vueuse/core'
import { toast } from 'vue-sonner'

import assistantLauncherCat from '@/assets/assistant-folded-cat.png'
import assistantLauncherCatHover from '@/assets/assistant-folded-cat-hover.png'
import AiChatAssistantHeader from '@/components/ai-chat/AiChatAssistantHeader.vue'
import AiChatComposer from '@/components/ai-chat/AiChatComposer.vue'
import AiChatConversationSidebar from '@/components/ai-chat/AiChatConversationSidebar.vue'
import AiChatMessageItem from '@/components/ai-chat/AiChatMessageItem.vue'
import AiMessageContent from '@/components/ai-chat/AiMessageContent.vue'
import { Button } from '@/components/ui/button'
import { ButtonGroup } from '@/components/ui/button-group'
import { Checkbox } from '@/components/ui/checkbox'
import {
  MessageScroller,
  MessageScrollerButton,
  MessageScrollerContent,
  MessageScrollerItem,
  MessageScrollerProvider,
  MessageScrollerViewport,
} from '@/components/ui/message-scroller'
import type {
  AiChatConfirmation,
  AiChatCredentialDisclosure,
  AiChatTimelineItem,
  AiChatUsageSummary,
} from '@/features/ai/api'
import { useAiChatMessageSelection } from '@/features/ai/composables/useAiChatMessageSelection'
import { useAiChatResize } from '@/features/ai/composables/useAiChatResize'
import { useAiChatShareImage } from '@/features/ai/composables/useAiChatShareImage'
import { getAiChatMessageImageDataUrl } from '@/features/ai/message-image'
import type { DisplayAiChatMessage } from '@/features/ai/types'
import { useAuthStore } from '@/stores/auth'

interface ChatConversation {
  id: string | number
  title: string
}

interface AiChatAssistantConversationState {
  messages: DisplayAiChatMessage[]
  conversations: ChatConversation[]
  hasMoreConversations: boolean
  loadingConversations: boolean
  hasOlderMessages: boolean
  loadingOlderMessages: boolean
  currentConversationId: string | number | null
  streamingMessageId: string | number | null
  loading: boolean
  voiceTranscribing: boolean
}

interface AiChatAssistantApprovalState {
  confirmation: AiChatConfirmation | null
  mode: 'manual' | 'session_auto'
  modeUpdating: boolean
  showModeSelector: boolean
  confirming: boolean
  cancelling: boolean
  credentialDisclosure: AiChatCredentialDisclosure | null
}

interface AiChatAssistantUsageState {
  summary: AiChatUsageSummary | null
  loading: boolean
  error: string | null
}

interface AiChatAssistantState {
  conversation: AiChatAssistantConversationState
  approval: AiChatAssistantApprovalState
  usage: AiChatAssistantUsageState
}

type AiChatShareImageMessage = DisplayAiChatMessage & { imageDataUrl?: string }

const props = withDefaults(
  defineProps<{
    modelValue?: boolean
    mode?: 'floating' | 'page'
    title?: string
    placeholder?: string
    welcomeMessage?: string
    assistantState: AiChatAssistantState
    disabled?: boolean
    showMessageActions?: boolean
    canImportEvaluation?: boolean
  }>(),
  {
    modelValue: undefined,
    mode: 'floating',
    title: undefined,
    placeholder: undefined,
    welcomeMessage: undefined,
    disabled: false,
    showMessageActions: true,
    canImportEvaluation: false,
  }
)

const emit = defineEmits<{
  'update:modelValue': [value: boolean]
  send: [message: string]
  sendAttachment: [message: string, file: File]
  voiceSend: [audio: Blob, fileName: string]
  clear: []
  selectConversation: [id: string | number]
  deleteConversation: [id: string | number]
  loadMoreConversations: []
  loadOlderMessages: []
  copyMessage: [message: DisplayAiChatMessage]
  copyMessagesAsMarkdown: [messages: DisplayAiChatMessage[]]
  importMessages: [messages: DisplayAiChatMessage[]]
  retryMessage: [message: DisplayAiChatMessage]
  stop: []
  logout: []
  approveConfirmation: []
  approvalModeChange: [mode: 'manual' | 'session_auto']
  dismissConfirmation: []
  dismissCredential: []
  copyCredential: [credential: AiChatCredentialDisclosure]
  usageOpen: []
}>()

const { t, te } = useI18n()
const messages = computed(() => props.assistantState.conversation.messages)
const conversations = computed(() => props.assistantState.conversation.conversations)
const hasMoreConversations = computed(() => props.assistantState.conversation.hasMoreConversations)
const loadingConversations = computed(() => props.assistantState.conversation.loadingConversations)
const hasOlderMessages = computed(() => props.assistantState.conversation.hasOlderMessages)
const loadingOlderMessages = computed(() => props.assistantState.conversation.loadingOlderMessages)
const currentConversationId = computed(
  () => props.assistantState.conversation.currentConversationId
)
const streamingMessageId = computed(() => props.assistantState.conversation.streamingMessageId)
const loading = computed(() => props.assistantState.conversation.loading)
const voiceTranscribing = computed(() => props.assistantState.conversation.voiceTranscribing)
const approval = computed(() => props.assistantState.approval.confirmation)
const approvalMode = computed(() => props.assistantState.approval.mode)
const approvalModeUpdating = computed(() => props.assistantState.approval.modeUpdating)
const showApprovalModeSelector = computed(() => props.assistantState.approval.showModeSelector)
const approvalLoading = computed(() => props.assistantState.approval.confirming)
const approvalCancelling = computed(() => props.assistantState.approval.cancelling)
const credentialDisclosure = computed(() => props.assistantState.approval.credentialDisclosure)
const usage = computed(() => props.assistantState.usage.summary)
const usageLoading = computed(() => props.assistantState.usage.loading)
const usageError = computed(() => props.assistantState.usage.error)

const internalOpen = ref(false)
const composerResetKey = ref(0)
const shareImageRef = ref<HTMLElement | null>(null)
const assistantRootRef = ref<HTMLElement | null>(null)
const assistantLauncherRef = ref<HTMLElement | null>(null)
const shareImageMessages = ref<AiChatShareImageMessage[]>([])
const auth = useAuthStore()
const { isGenerating: isGeneratingImage, generate: generateShareImage } = useAiChatShareImage()
const currentTime = ref(Date.now())
const runClock = useIntervalFn(
  () => {
    currentTime.value = Date.now()
  },
  1000,
  { immediate: false }
)
watch(
  () => loading.value,
  (loading) => (loading ? runClock.resume() : runClock.pause()),
  { immediate: true }
)
onBeforeUnmount(() => runClock.pause())

function loadOlderMessagesAtStart() {
  if (hasOlderMessages.value && !loadingOlderMessages.value) emit('loadOlderMessages')
}

const isControlled = computed(() => props.modelValue !== undefined)
const isOpen = computed({
  get: () => (isControlled.value ? Boolean(props.modelValue) : internalOpen.value),
  set: (value) => {
    if (!isControlled.value) {
      internalOpen.value = value
    }
    emit('update:modelValue', value)
  },
})

const welcomeMessage = computed(() => props.welcomeMessage || t('ai_chat.welcome'))
const displayMessages = computed(() => {
  if (messages.value) {
    return messages.value.length > 0
      ? messages.value
      : [{ id: 'welcome', role: 'assistant' as const, content: welcomeMessage.value }]
  }

  return []
})

const assistantTitle = computed(() => props.title || t('ai_chat.title'))
const isStandalone = computed(() => props.mode === 'page')
let assistantLauncherPointerStart: { x: number; y: number } | undefined
let assistantLauncherWasDragged = false

const { style: assistantLauncherDragStyle } = useDraggable(assistantLauncherRef, {
  initialValue: {
    x: Math.max(0, window.innerWidth - 80),
    y: Math.max(0, window.innerHeight - 80),
  },
  containerElement: assistantRootRef,
  restrictInView: true,
  onStart: (_, event) => {
    assistantLauncherPointerStart = { x: event.clientX, y: event.clientY }
    assistantLauncherWasDragged = false
  },
  onMove: (_, event) => {
    if (
      assistantLauncherPointerStart &&
      Math.hypot(
        event.clientX - assistantLauncherPointerStart.x,
        event.clientY - assistantLauncherPointerStart.y
      ) > 3
    ) {
      assistantLauncherWasDragged = true
    }
  },
  onEnd: () => {
    assistantLauncherPointerStart = undefined
  },
})

const { chatHeight, chatWidth, startResize } = useAiChatResize()

const panelStyle = computed(() =>
  isStandalone.value
    ? undefined
    : { height: `${chatHeight.value}px`, width: `${chatWidth.value}px` }
)

const {
  isSelecting: isSelectingMessages,
  selectedKeys: selectedMessageKeys,
  selectableCount: selectableMessageCount,
  selectedMessages,
  getMessageKey,
  start: startMessageSelection,
  cancel: cancelMessageSelection,
  select: selectMessage,
  toggleAll: toggleAllMessages,
  prune: pruneSelectedMessages,
} = useAiChatMessageSelection(displayMessages)

const canImportSelectedMessages = computed(() => {
  const messages = selectedMessages.value
  return (
    props.canImportEvaluation &&
    !loading.value &&
    messages.length >= 2 &&
    messages.length <= 100 &&
    messages.every(
      (message, index) =>
        message.content.trim() &&
        Number.isSafeInteger(Number(message.id)) &&
        Number(message.id) > 0 &&
        message.role === (index % 2 === 0 ? 'user' : 'assistant')
    ) &&
    messages[0]?.role === 'user' &&
    messages.at(-1)?.role === 'assistant'
  )
})

function getConfirmation(timeline?: AiChatTimelineItem[]) {
  return [...(timeline ?? [])].reverse().find((item) => item.kind === 'confirmation')
}

function getConversationBoundaryLabel(message: DisplayAiChatMessage) {
  const confirmation = getConfirmation(message.timeline)
  if (!confirmation || confirmation.kind !== 'confirmation') return ''
  const actionKey = `ai_chat.actions.${confirmation.action}`
  return t('ai_chat.confirmation_separator', {
    action: te(actionKey) ? t(actionKey) : t('ai_chat.actions.generic'),
    status: t(`ai_chat.confirmation_status.${confirmation.status}`),
  })
}

function copySelectedMessagesAsMarkdown() {
  emit('copyMessagesAsMarkdown', selectedMessages.value)
  cancelMessageSelection()
}

function importSelectedMessages() {
  if (!canImportSelectedMessages.value) return
  emit('importMessages', selectedMessages.value)
  cancelMessageSelection()
}

async function generateSelectedMessagesImage() {
  if (selectedMessages.value.length === 0 || isGeneratingImage.value) return

  try {
    shareImageMessages.value = await Promise.all(
      selectedMessages.value.map(async (message) => ({
        ...message,
        imageDataUrl: await getAiChatMessageImageDataUrl(message, auth.token),
      }))
    )
    if (await generateShareImage(() => shareImageRef.value)) cancelMessageSelection()
  } catch {
    toast.error(t('ai_chat.share_image_failed'))
  } finally {
    shareImageMessages.value = []
  }
}

function openAssistant() {
  isOpen.value = true
}

function openAssistantFromLauncher(event: MouseEvent) {
  if (assistantLauncherWasDragged) {
    assistantLauncherWasDragged = false
    event.preventDefault()
    return
  }

  openAssistant()
}

function closeAssistant() {
  isOpen.value = false
}

function clearChat() {
  composerResetKey.value += 1
  emit('clear')
}

function selectConversation(id: string | number) {
  emit('selectConversation', id)
}

watch(
  () => displayMessages.value,
  () => {
    pruneSelectedMessages()
  },
  { deep: true }
)
</script>

<template>
  <div
    ref="assistantRootRef"
    :class="
      isStandalone
        ? 'assistant-chat-root flex size-full flex-col'
        : 'assistant-chat-root pointer-events-none fixed inset-0 z-50'
    "
  >
    <div
      v-if="isOpen"
      :class="[
        'flex flex-col overflow-hidden border bg-card text-card-foreground',
        isStandalone
          ? 'relative size-full max-w-none rounded-none border-0 shadow-none'
          : 'pointer-events-auto absolute right-4 bottom-4 max-w-[calc(100vw-32px)] animate-in rounded-lg shadow-lg slide-in-from-bottom-5 fade-in',
      ]"
      :style="panelStyle"
    >
      <div
        v-if="!isStandalone"
        class="group absolute top-0 left-0 z-60 hidden size-4 cursor-nwse-resize items-center justify-center sm:flex"
        role="separator"
        :aria-label="t('ai_chat.resize_both')"
        @mousedown.prevent="startResize($event)"
      >
        <div
          class="size-2 rounded-br-sm border-r border-b border-border transition-colors group-hover:border-muted-foreground/50"
        />
      </div>

      <AiChatAssistantHeader
        :assistant-title="assistantTitle"
        :owner-name="auth.user?.fullName?.trim() ?? ''"
        :owner-initials="auth.user?.initials ?? ''"
        :is-standalone="isStandalone"
        :is-selecting-messages="isSelectingMessages"
        :selectable-message-count="selectableMessageCount"
        :loading="loading"
        :conversations="conversations"
        :current-conversation-id="currentConversationId"
        :has-more-conversations="hasMoreConversations"
        :loading-conversations="loadingConversations"
        :usage="usage"
        :usage-loading="usageLoading"
        :usage-error="usageError"
        @select-messages="startMessageSelection"
        @clear="clearChat"
        @select-conversation="selectConversation"
        @delete-conversation="emit('deleteConversation', $event)"
        @load-more-conversations="emit('loadMoreConversations')"
        @close="closeAssistant"
        @logout="emit('logout')"
        @usage-open="emit('usageOpen')"
      />

      <div class="flex min-h-0 flex-1">
        <AiChatConversationSidebar
          v-if="isStandalone"
          :conversations="conversations"
          :current-conversation-id="currentConversationId"
          :has-more-conversations="hasMoreConversations"
          :loading-conversations="loadingConversations"
          @clear="clearChat"
          @select-conversation="selectConversation"
          @delete-conversation="emit('deleteConversation', $event)"
          @load-more-conversations="emit('loadMoreConversations')"
        >
          <template #sidebarFooter>
            <slot name="sidebarFooter" />
          </template>
        </AiChatConversationSidebar>

        <div class="flex min-h-0 min-w-0 flex-1 flex-col">
          <div
            v-if="isSelectingMessages"
            class="flex items-center gap-2 border-b bg-muted/30 px-4 py-2"
          >
            <Checkbox
              :disabled="isGeneratingImage"
              :model-value="
                selectedMessages.length === selectableMessageCount && selectableMessageCount > 0
              "
              :aria-label="t('ai_chat.select_all_messages')"
              @update:model-value="toggleAllMessages($event === true)"
            />
            <span class="min-w-0 flex-1 text-xs text-muted-foreground">
              {{ t('ai_chat.selected_messages', { count: selectedMessages.length }) }}
            </span>
            <Button
              type="button"
              variant="outline"
              size="icon-sm"
              :disabled="isGeneratingImage"
              :title="t('common.cancel')"
              :aria-label="t('common.cancel')"
              @click="cancelMessageSelection"
            >
              <X class="size-4" aria-hidden="true" />
            </Button>
            <ButtonGroup>
              <Button
                type="button"
                variant="outline"
                size="icon-sm"
                :disabled="selectedMessages.length === 0 || isGeneratingImage"
                :title="t('ai_chat.copy_as_markdown')"
                :aria-label="t('ai_chat.copy_as_markdown')"
                @click="copySelectedMessagesAsMarkdown"
              >
                <Copy class="size-4" aria-hidden="true" />
              </Button>
              <Button
                type="button"
                variant="outline"
                size="icon-sm"
                :disabled="selectedMessages.length === 0 || isGeneratingImage"
                :title="
                  isGeneratingImage ? t('ai_chat.generating_image') : t('ai_chat.generate_image')
                "
                :aria-label="
                  isGeneratingImage ? t('ai_chat.generating_image') : t('ai_chat.generate_image')
                "
                @click="generateSelectedMessagesImage"
              >
                <LoaderCircle
                  v-if="isGeneratingImage"
                  class="size-4 animate-spin"
                  aria-hidden="true"
                />
                <ImageDown v-else class="size-4" aria-hidden="true" />
              </Button>
              <Button
                v-if="canImportEvaluation"
                type="button"
                variant="outline"
                size="icon-sm"
                :disabled="!canImportSelectedMessages || isGeneratingImage"
                :title="t('ai_chat.add_to_evaluations')"
                :aria-label="t('ai_chat.add_to_evaluations')"
                @click="importSelectedMessages"
              >
                <CircleCheck class="size-4" aria-hidden="true" />
              </Button>
            </ButtonGroup>
          </div>

          <div class="relative min-h-0 flex-1 p-4">
            <MessageScrollerProvider
              auto-scroll
              default-scroll-position="end"
              :scroll-edge-threshold="24"
            >
              <MessageScroller>
                <MessageScrollerViewport @reach-start="loadOlderMessagesAtStart">
                  <MessageScrollerContent
                    :class="isSelectingMessages ? 'gap-y-6 px-3' : 'gap-y-3 px-3'"
                  >
                    <div
                      v-if="loadingOlderMessages"
                      class="flex items-center justify-center gap-2 py-3 text-xs text-muted-foreground"
                      role="status"
                      aria-live="polite"
                    >
                      <LoaderCircle class="size-3.5 animate-spin" aria-hidden="true" />
                      {{ t('ai_chat.loading_older_messages') }}
                    </div>
                    <template
                      v-for="(message, index) in displayMessages"
                      :key="message.id ?? index"
                    >
                      <MessageScrollerItem
                        :message-id="String(message.id ?? index)"
                        :scroll-anchor="message.role === 'user'"
                        class="space-y-3"
                      >
                        <AiChatMessageItem
                          :message="message"
                          :all-messages="displayMessages"
                          :streaming-message-id="streamingMessageId"
                          :current-time="
                            message.status === 'pending' || message.status === 'streaming'
                              ? currentTime
                              : undefined
                          "
                          :loading="loading"
                          :show-message-actions="showMessageActions && !isSelectingMessages"
                          :selectable="isSelectingMessages && !isGeneratingImage"
                          :selected="selectedMessageKeys.has(getMessageKey(message, index))"
                          @copy="emit('copyMessage', $event)"
                          @retry="emit('retryMessage', $event)"
                          @select="
                            (selectedMessage, selected) =>
                              selectMessage(selectedMessage, index, selected)
                          "
                        />
                        <div
                          v-if="getConversationBoundaryLabel(message)"
                          class="my-4 flex w-full items-center gap-3 px-2 text-xs text-muted-foreground"
                          role="status"
                        >
                          <div class="h-px flex-1 bg-border/70" />
                          <CircleCheck
                            class="size-3.5 shrink-0 text-emerald-600"
                            aria-hidden="true"
                          />
                          <span class="shrink-0">{{ getConversationBoundaryLabel(message) }}</span>
                          <div class="h-px flex-1 bg-border/70" />
                        </div>
                      </MessageScrollerItem>
                    </template>
                  </MessageScrollerContent>
                </MessageScrollerViewport>
                <MessageScrollerButton>
                  <ChevronDown class="size-3.5" />
                  <span class="sr-only">{{ t('ai_chat.scroll_to_latest') }}</span>
                </MessageScrollerButton>
              </MessageScroller>
            </MessageScrollerProvider>
          </div>

          <AiChatComposer
            :standalone="isStandalone"
            :disabled="disabled"
            :loading="loading"
            :voice-transcribing="voiceTranscribing"
            :open="isOpen"
            :current-conversation-id="currentConversationId"
            :reset-key="composerResetKey"
            :placeholder="placeholder"
            :show-welcome-suggestions="displayMessages.every((message) => message.id === 'welcome')"
            :approval="approval"
            :approval-mode="approvalMode"
            :approval-mode-updating="approvalModeUpdating"
            :show-approval-mode-selector="showApprovalModeSelector"
            :approval-loading="approvalLoading"
            :approval-cancelling="approvalCancelling"
            :credential-disclosure="credentialDisclosure"
            @send="emit('send', $event)"
            @send-attachment="(message, file) => emit('sendAttachment', message, file)"
            @voice-send="(audio, fileName) => emit('voiceSend', audio, fileName)"
            @stop="emit('stop')"
            @approval-mode-change="emit('approvalModeChange', $event)"
            @approve-confirmation="emit('approveConfirmation')"
            @dismiss-confirmation="emit('dismissConfirmation')"
            @copy-credential="emit('copyCredential', $event)"
            @dismiss-credential="emit('dismissCredential')"
          />
        </div>
      </div>
    </div>

    <div
      v-else
      ref="assistantLauncherRef"
      class="group pointer-events-auto absolute z-50 touch-none select-none"
      :style="assistantLauncherDragStyle"
    >
      <Button
        variant="ghost"
        :title="assistantTitle"
        :aria-label="assistantTitle"
        @click="openAssistantFromLauncher"
        class="assistant-launcher-button relative z-10 size-16 cursor-grab rounded-xl bg-transparent p-0 text-foreground shadow-none hover:bg-transparent active:cursor-grabbing"
      >
        <span
          class="assistant-launcher-cat relative block size-full"
          :class="{ 'animate-pulse': loading }"
          aria-hidden="true"
        >
          <img
            :src="assistantLauncherCat"
            alt=""
            draggable="false"
            class="size-full object-contain"
          />
          <img
            :src="assistantLauncherCatHover"
            alt=""
            draggable="false"
            class="assistant-launcher-cat-hover pointer-events-none absolute inset-0 size-full object-contain"
          />
        </span>
        <div
          v-if="loading"
          class="absolute -top-0.5 -right-0.5 flex size-4 items-center justify-center rounded-full border-2 border-background bg-primary shadow-sm"
        >
          <div class="size-1 rounded-full bg-primary-foreground" />
        </div>
      </Button>
    </div>

    <div
      v-if="shareImageMessages.length"
      ref="shareImageRef"
      class="ai-chat-share-image-poster pointer-events-none fixed top-0 left-0 z-[-1] w-[720px] bg-white px-10 py-9 text-slate-900 opacity-0"
      aria-hidden="true"
    >
      <header class="mb-7 border-b border-slate-200 pb-5">
        <h1 class="text-xl font-semibold">{{ t('ai_chat.shared_conversation') }}</h1>
        <p class="mt-1 text-sm text-slate-500">
          {{ t('ai_chat.selected_messages', { count: shareImageMessages.length }) }}
        </p>
      </header>
      <div class="space-y-5">
        <article
          v-for="(message, index) in shareImageMessages"
          :key="message.id ?? index"
          class="flex flex-col gap-1.5"
          :class="message.role === 'user' ? 'items-end' : 'items-start'"
        >
          <span class="text-xs font-medium text-slate-500">
            {{ message.role === 'user' ? t('ai_chat.user') : t('ai_chat.assistant') }}
          </span>
          <div
            class="max-w-full rounded-xl px-4 py-3 text-sm leading-6"
            :class="
              message.role === 'user'
                ? 'bg-slate-900 text-white'
                : 'border border-slate-200 bg-slate-50 text-slate-900'
            "
          >
            <img
              v-if="message.imageDataUrl"
              :src="message.imageDataUrl"
              :alt="t('ai_chat.image.preview')"
              class="mb-3 max-h-[480px] max-w-full rounded-lg object-contain"
            />
            <AiMessageContent
              v-if="message.role === 'assistant' && message.content.trim()"
              :content="message.content"
            />
            <p v-else-if="message.content.trim()" class="break-words whitespace-pre-wrap">
              {{ message.content }}
            </p>
          </div>
        </article>
      </div>
    </div>
  </div>
</template>
