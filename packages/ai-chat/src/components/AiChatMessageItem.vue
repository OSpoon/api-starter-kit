<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { useAuthStore } from '@api-starter-kit/api-client/stores/auth'
import { Bubble, BubbleContent } from '@api-starter-kit/ui/bubble'
import { Button } from '@api-starter-kit/ui/button'
import { Checkbox } from '@api-starter-kit/ui/checkbox'
import { CollapsibleTrigger } from '@api-starter-kit/ui/collapsible'
import { Dialog, DialogClose, DialogContent, DialogTitle } from '@api-starter-kit/ui/dialog'
import { Message, MessageContent } from '@api-starter-kit/ui/message'
import {
  Trace,
  TraceCollapsible,
  TraceCollapsibleContent,
  TraceDescription,
  TraceIcon,
  TraceLine,
  TraceTitle,
} from '@api-starter-kit/ui/trace'
import { BookOpen, Copy, FileText, LoaderCircle, RotateCcw, Volume2, X } from '@lucide/vue'
import { computed, onBeforeUnmount, ref, watch } from 'vue'

import { generateAiChatSpeech, getAiChatMessageImage } from '../api'
import { hasAiChatAssistantFailure, hasAiChatMessageContent } from '../conversation-state'
import { stripAiChatActionMarkers } from '../markdown'
import { getAiChatSpeechText } from '../speech-text'
import type { DisplayAiChatMessage } from '../types'

import AiChatAssistantAvatar from './AiChatAssistantAvatar.vue'
import AiChatMessageTimeline from './AiChatMessageTimeline.vue'
import AiMessageContent from './AiMessageContent.vue'

export type AiChatMessageItemData = DisplayAiChatMessage

const props = withDefaults(
  defineProps<{
    message: AiChatMessageItemData
    allMessages?: AiChatMessageItemData[]
    streamingMessageId?: string | number | null
    currentTime?: number
    loading?: boolean
    showMessageActions?: boolean
    selectable?: boolean
    selected?: boolean
  }>(),
  {
    allMessages: undefined,
    streamingMessageId: null,
    currentTime: undefined,
    loading: false,
    showMessageActions: true,
    selectable: false,
    selected: false,
  }
)

defineEmits<{
  copy: [message: AiChatMessageItemData]
  retry: [message: AiChatMessageItemData]
  select: [message: AiChatMessageItemData, selected: boolean]
}>()

const { t } = useI18n()
const auth = useAuthStore()
const imageSource = ref<string | null>(null)
const imageLoadFailed = ref(false)
const imagePreviewOpen = ref(false)
const speechAudioUrl = ref<string | null>(null)
const speechLoading = ref(false)
const speechFailed = ref(false)
let speechRequestController: AbortController | null = null

watch(
  () =>
    [
      props.message.conversationId,
      props.message.id,
      props.message.image?.mimeType,
      props.message.localImageFile,
      auth.token,
    ] as const,
  async ([conversationId, messageId], _previous, onCleanup) => {
    imageSource.value = null
    imageLoadFailed.value = false
    if (props.message.localImageFile) {
      const objectUrl = URL.createObjectURL(props.message.localImageFile)
      imageSource.value = objectUrl
      onCleanup(() => URL.revokeObjectURL(objectUrl))
      return
    }
    const numericMessageId = Number(messageId)
    if (
      !props.message.image ||
      !conversationId ||
      !Number.isSafeInteger(numericMessageId) ||
      numericMessageId <= 0
    ) {
      return
    }

    const controller = new AbortController()
    let objectUrl: string | undefined
    onCleanup(() => {
      controller.abort()
      if (objectUrl) URL.revokeObjectURL(objectUrl)
    })

    try {
      const image = await getAiChatMessageImage(
        auth.token,
        conversationId,
        numericMessageId,
        controller.signal
      )
      if (controller.signal.aborted) return
      objectUrl = URL.createObjectURL(image)
      imageSource.value = objectUrl
    } catch {
      if (!controller.signal.aborted) imageLoadFailed.value = true
    }
  },
  { immediate: true }
)

const isWelcomeMessage = computed(() => props.message.id === 'welcome')

function isAwaitingConfirmation(message: AiChatMessageItemData) {
  return message.timeline?.some(
    (item) => item.kind === 'tool' && item.phase === 'awaiting_confirmation'
  )
}

function isMessageInProgress(message: AiChatMessageItemData) {
  if (message.status === 'pending' || message.status === 'streaming') return true
  if (!props.loading || message.role !== 'assistant' || message.id == null) return false
  const latestAssistantMessage = [...(props.allMessages ?? [message])]
    .reverse()
    .find((item) => item.role === 'assistant')
  return message.id === latestAssistantMessage?.id
}

function getMessageContent(message: AiChatMessageItemData) {
  const content = stripAiChatActionMarkers(message.content)
  if (content || !hasAiChatAssistantFailure(message)) return content
  if (isMessageInProgress(message)) return ''
  return t('ai_chat.message_content_fallback')
}

function getSpeechMarkdown(message: AiChatMessageItemData) {
  if (
    message.role !== 'assistant' ||
    !Number.isSafeInteger(Number(message.id)) ||
    Number(message.id) <= 0 ||
    isMessageInProgress(message) ||
    hasAiChatAssistantFailure(message)
  ) {
    return ''
  }

  return getMessageContent(message)
}

const speechContent = ref('')
const speechTooLong = computed(() => speechContent.value.length > 4096)

watch(
  () => getSpeechMarkdown(props.message),
  (content, _previous, onCleanup) => {
    speechContent.value = ''
    if (!content) return

    let current = true
    onCleanup(() => {
      current = false
    })

    void getAiChatSpeechText(content).then(
      (text) => {
        if (current) speechContent.value = text
      },
      () => {
        if (current) speechContent.value = ''
      }
    )
  },
  { immediate: true }
)

function clearSpeech() {
  speechRequestController?.abort()
  speechRequestController = null
  speechLoading.value = false
  speechFailed.value = false
  if (speechAudioUrl.value) URL.revokeObjectURL(speechAudioUrl.value)
  speechAudioUrl.value = null
}

watch(speechContent, clearSpeech)

async function requestSpeech() {
  if (!speechContent.value || speechTooLong.value || speechLoading.value || speechAudioUrl.value)
    return

  const controller = new AbortController()
  speechRequestController = controller
  speechLoading.value = true
  speechFailed.value = false
  try {
    const audio = await generateAiChatSpeech(
      auth.token,
      Number(props.message.id),
      controller.signal
    )
    if (!controller.signal.aborted) speechAudioUrl.value = URL.createObjectURL(audio)
  } catch {
    if (!controller.signal.aborted) speechFailed.value = true
  } finally {
    if (speechRequestController === controller) {
      speechRequestController = null
      speechLoading.value = false
    }
  }
}

onBeforeUnmount(clearSpeech)

function getRenderedMessageContent(message: AiChatMessageItemData) {
  return getMessageContent(message)
}

function canRetryMessage(message: AiChatMessageItemData) {
  const messages = props.allMessages ?? [message]
  const latestAssistantMessage = [...messages].reverse().find((item) => item.role === 'assistant')

  const numericId = Number(message.id)
  return (
    props.showMessageActions &&
    message.role === 'assistant' &&
    message.id === latestAssistantMessage?.id &&
    Number.isSafeInteger(numericId) &&
    numericId > 0 &&
    message.id !== props.streamingMessageId &&
    message.id !== 'welcome'
  )
}
</script>

<template>
  <Message
    :align="message.role === 'user' ? 'end' : 'start'"
    class="text-sm/5"
    :class="isWelcomeMessage ? 'justify-center' : ''"
  >
    <Checkbox
      v-if="selectable && message.id !== 'welcome' && hasAiChatMessageContent(message)"
      :model-value="selected"
      :aria-label="t('ai_chat.select_message')"
      class="mt-1.5"
      @update:model-value="$emit('select', message, $event === true)"
    />
    <MessageContent
      class="group/message"
      :class="
        isWelcomeMessage
          ? 'w-full items-center gap-1'
          : message.role === 'assistant'
            ? 'w-full gap-1'
            : 'max-w-[85%] gap-1'
      "
    >
      <template
        v-if="
          isWelcomeMessage ||
          message.role === 'user' ||
          getRenderedMessageContent(message) ||
          ((message.status === 'pending' || message.status === 'streaming') &&
            !getMessageContent(message)) ||
          (isAwaitingConfirmation(message) && !getMessageContent(message))
        "
      >
        <Bubble
          :align="message.role === 'user' ? 'end' : 'start'"
          :variant="isWelcomeMessage ? 'ghost' : message.role === 'user' ? 'muted' : 'outline'"
          :class="message.role === 'assistant' ? 'w-full max-w-full' : ''"
        >
          <BubbleContent
            :class="[
              isWelcomeMessage ? 'p-0 text-center' : 'rounded-lg',
              message.role === 'assistant'
                ? 'w-full border-transparent bg-background px-3 py-2 text-foreground dark:bg-input/30'
                : '',
            ]"
          >
            <div
              v-if="isWelcomeMessage"
              class="flex flex-col items-center gap-1.5 px-4 pt-10 pb-4 text-center"
            >
              <span class="mb-1.5 size-12 shrink-0" aria-hidden="true">
                <AiChatAssistantAvatar />
              </span>
              <p class="text-base font-semibold text-primary">{{ t('ai_chat.welcome_title') }}</p>
              <p class="text-xs/5 text-muted-foreground">{{ t('ai_chat.welcome_subtitle') }}</p>
            </div>
            <AiMessageContent
              v-else-if="message.role === 'assistant'"
              :content="getRenderedMessageContent(message)"
              :image-source="imageSource"
              :status="isMessageInProgress(message) ? 'streaming' : (message.status ?? 'done')"
              :streaming="isMessageInProgress(message)"
              :waiting-label="
                isAwaitingConfirmation(message) && !isMessageInProgress(message)
                  ? t('ai_chat.waiting_for_confirmation')
                  : undefined
              "
            />
            <template v-else>
              <button
                v-if="imageSource"
                type="button"
                class="mb-2 block max-w-full cursor-zoom-in rounded-md focus-visible:ring-2 focus-visible:ring-ring"
                :aria-label="t('ai_chat.image.open_preview')"
                @click="imagePreviewOpen = true"
              >
                <img
                  :src="imageSource"
                  :alt="t('ai_chat.image.preview')"
                  class="max-h-60 max-w-full rounded-md object-contain sm:max-w-[320px]"
                />
              </button>
              <p
                v-else-if="imageLoadFailed"
                class="mb-2 text-xs text-muted-foreground"
                role="status"
              >
                {{ t('ai_chat.image.load_failed') }}
              </p>
              <p v-if="message.pdf" class="flex items-center gap-2 break-all">
                <FileText class="size-4 shrink-0" aria-hidden="true" />
                {{ message.pdf.name }}
              </p>
              <p v-if="message.content" class="whitespace-pre-wrap">{{ message.content }}</p>
            </template>
            <p
              v-if="message.role === 'assistant' && imageLoadFailed"
              class="text-xs text-muted-foreground"
              role="status"
            >
              {{ t('ai_chat.image.load_failed') }}
            </p>
          </BubbleContent>
        </Bubble>
      </template>
      <Dialog v-model:open="imagePreviewOpen">
        <DialogContent class="max-h-[90vh] max-w-[85vw] p-3 sm:max-w-xl" :show-close-button="false">
          <DialogClose as-child>
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              class="absolute top-1 right-1 z-10"
              :title="t('common.cancel')"
              :aria-label="t('common.cancel')"
            >
              <X class="size-4" aria-hidden="true" />
            </Button>
          </DialogClose>
          <DialogTitle class="sr-only">{{ t('ai_chat.image.preview') }}</DialogTitle>
          <img
            v-if="imageSource"
            :src="imageSource"
            :alt="t('ai_chat.image.preview')"
            class="max-h-[82vh] max-w-full object-contain"
          />
        </DialogContent>
      </Dialog>
      <AiChatMessageTimeline :message="message" :current-time="currentTime" />
      <TraceCollapsible
        v-if="
          showMessageActions &&
          message.id !== 'welcome' &&
          (getMessageContent(message) ||
            (message.role === 'assistant' && message.citations?.length))
        "
        class="mt-1"
      >
        <div
          class="ai-chat-message-actions relative z-10 flex h-8 items-center gap-1 opacity-0 transition-opacity group-hover/message:opacity-100 focus-within:opacity-100"
          :class="[
            message.role === 'user' ? 'justify-end' : 'justify-start',
            {
              'opacity-100':
                Boolean(speechAudioUrl || speechLoading) ||
                (message.role === 'assistant' &&
                  Boolean(message.citations?.length) &&
                  !getMessageContent(message)),
            },
          ]"
        >
          <template v-if="message.role === 'assistant' && message.citations?.length">
            <CollapsibleTrigger as-child>
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                class="text-muted-foreground"
                :title="t('ai_chat.sources.open')"
                :aria-label="t('ai_chat.sources.open')"
              >
                <BookOpen class="size-3.5" aria-hidden="true" />
              </Button>
            </CollapsibleTrigger>
          </template>
          <span v-if="speechTooLong" class="text-xs text-muted-foreground" role="status">
            {{ t('ai_chat.speech.too_long') }}
          </span>
          <Button
            v-else-if="speechContent && !speechAudioUrl"
            type="button"
            variant="ghost"
            size="icon-sm"
            class="text-muted-foreground"
            :title="t(speechLoading ? 'ai_chat.speech.cancel' : 'ai_chat.speech.read')"
            :aria-label="t(speechLoading ? 'ai_chat.speech.cancel' : 'ai_chat.speech.read')"
            @click="speechLoading ? clearSpeech() : requestSpeech()"
          >
            <LoaderCircle v-if="speechLoading" class="size-3.5 animate-spin" />
            <Volume2 v-else class="size-3.5" />
          </Button>
          <span v-if="speechLoading" class="text-xs text-muted-foreground" role="status">
            {{ t('ai_chat.speech.generating') }}
          </span>
          <span v-else-if="speechFailed" class="text-xs text-destructive" role="status">
            {{ t('ai_chat.speech.failed') }}
          </span>
          <audio
            v-if="speechAudioUrl"
            :src="speechAudioUrl"
            controls
            class="ai-chat-speech-player"
            :aria-label="t('ai_chat.speech.player_label')"
          />
          <Button
            v-if="getMessageContent(message)"
            type="button"
            variant="ghost"
            size="icon-sm"
            class="text-muted-foreground"
            :title="t('ai_chat.copy_message')"
            :aria-label="t('ai_chat.copy_message')"
            @click="$emit('copy', { ...message, content: getMessageContent(message) })"
          >
            <Copy class="size-3.5" />
          </Button>
          <Button
            v-if="canRetryMessage(message)"
            type="button"
            variant="ghost"
            size="icon-sm"
            class="text-muted-foreground"
            :title="t('ai_chat.retry_message')"
            :aria-label="t('ai_chat.retry_message')"
            :disabled="loading"
            @click="$emit('retry', message)"
          >
            <RotateCcw class="size-3.5" />
          </Button>
        </div>
        <TraceCollapsibleContent
          v-if="message.role === 'assistant' && message.citations?.length"
          class="my-0 ml-0 border-0 p-0"
        >
          <div
            class="max-h-[180px] overflow-y-auto overscroll-contain rounded-md border border-border/60 bg-muted/20 px-2.5 py-2"
          >
            <Trace class="gap-1 text-xs">
              <TraceLine
                v-for="citation in message.citations"
                :key="`${citation.documentId}:${citation.chunkId}`"
                class="w-full items-start text-xs"
              >
                <TraceIcon><BookOpen class="size-3" /></TraceIcon>
                <div class="min-w-0 flex-1 space-y-0.5">
                  <TraceTitle :title="citation.title" class="text-xs">{{
                    citation.title
                  }}</TraceTitle>
                  <TraceDescription
                    class="min-w-0 flex-1 shrink text-xs break-words whitespace-normal"
                  >
                    {{ citation.excerpt }}
                  </TraceDescription>
                </div>
              </TraceLine>
            </Trace>
          </div>
        </TraceCollapsibleContent>
      </TraceCollapsible>
    </MessageContent>
  </Message>
</template>
