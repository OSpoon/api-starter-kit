<script setup lang="ts">
import {
  History,
  ListChecks,
  LogOut,
  MessageCirclePlus,
  Minus,
  Printer,
  RefreshCw,
  Trash2,
  UserRound,
  X,
} from '@lucide/vue'
import { useTimeoutFn } from '@vueuse/core'
import { computed, onBeforeUnmount, onMounted, ref, toRefs } from 'vue'

import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import type { AiChatUsageSummary } from '@/features/ai/api'
import AiChatUsageReceipt from '@/features/ai/components/AiChatUsageReceipt.vue'
import {
  USAGE_RECEIPT_FAILED_EVENT,
  USAGE_RECEIPT_REQUEST_EVENT,
  type UsageReceiptPayload,
} from '@/features/ai/components/usage-receipt-payload'

import AiChatAssistantAvatar from './AiChatAssistantAvatar.vue'

interface ChatConversation {
  id: string | number
  title: string
}

const props = defineProps<{
  assistantTitle: string
  ownerName: string
  ownerInitials: string
  isStandalone: boolean
  isSelectingMessages: boolean
  selectableMessageCount: number
  loading: boolean
  conversations: ChatConversation[]
  currentConversationId: string | number | null
  hasMoreConversations: boolean
  loadingConversations: boolean
  usage: AiChatUsageSummary | null
  usageLoading: boolean
  usageError: string | null
}>()
const {
  assistantTitle,
  ownerName,
  ownerInitials,
  isStandalone,
  isSelectingMessages,
  selectableMessageCount,
  loading,
  conversations,
  currentConversationId,
  hasMoreConversations,
  loadingConversations,
  usage,
  usageLoading,
  usageError,
} = toRefs(props)
const emit = defineEmits<{
  selectMessages: []
  clear: []
  selectConversation: [id: string | number]
  deleteConversation: [id: string | number]
  loadMoreConversations: []
  close: []
  logout: []
  usageOpen: []
}>()
const { t, locale } = useI18n()
const usagePopoverOpen = ref(false)
const usageReceiptOpen = ref(false)
const usageCloseTimer = useTimeoutFn(() => (usagePopoverOpen.value = false), 180, {
  immediate: false,
})
const usageNumberFormatter = computed(() => new Intl.NumberFormat(locale.value))

function formatUsageTokens(value: number) {
  return usageNumberFormatter.value.format(value)
}

function formatUsageCost(value: number) {
  return new Intl.NumberFormat(locale.value, {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: 4,
    maximumFractionDigits: 4,
  }).format(value)
}

function openUsagePopover() {
  usageCloseTimer.stop()
  if (!usagePopoverOpen.value) {
    usagePopoverOpen.value = true
    emit('usageOpen')
  }
}

function scheduleCloseUsagePopover() {
  usageCloseTimer.stop()
  usageCloseTimer.start()
}

function handleUsageReceiptFailure() {
  usageReceiptOpen.value = true
}

function openUsageReceipt() {
  usageCloseTimer.stop()
  usagePopoverOpen.value = false
  const handled = !window.dispatchEvent(
    new CustomEvent<UsageReceiptPayload>(USAGE_RECEIPT_REQUEST_EVENT, {
      cancelable: true,
      detail: {
        title: assistantTitle.value,
        ownerName: ownerName.value,
        ownerInitials: ownerInitials.value,
        usage: usage.value,
      },
    })
  )

  if (handled) return
  usageReceiptOpen.value = true
}

onMounted(() => {
  window.addEventListener(USAGE_RECEIPT_FAILED_EVENT, handleUsageReceiptFailure)
})

onBeforeUnmount(() => {
  window.removeEventListener(USAGE_RECEIPT_FAILED_EVENT, handleUsageReceiptFailure)
})

function selectConversation(id: string | number) {
  emit('selectConversation', id)
}

function startMessageSelection() {
  emit('selectMessages')
}

function clearChat() {
  emit('clear')
}

function closeAssistant() {
  emit('close')
}
</script>

<template>
  <div class="flex items-center justify-between border-b bg-card px-4 py-3">
    <div class="flex min-w-0 items-center gap-2">
      <Popover v-model:open="usagePopoverOpen">
        <PopoverTrigger as-child>
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            class="size-8 shrink-0 rounded-md border bg-background p-0 transition-colors hover:bg-muted"
            :title="t('ai_chat.usage.open')"
            :aria-label="t('ai_chat.usage.open')"
            @mouseenter="openUsagePopover"
            @mouseleave="scheduleCloseUsagePopover"
          >
            <span class="size-5 shrink-0" aria-hidden="true">
              <AiChatAssistantAvatar />
            </span>
          </Button>
        </PopoverTrigger>
        <PopoverContent
          side="bottom"
          align="start"
          class="w-80"
          @mouseenter="openUsagePopover"
          @mouseleave="scheduleCloseUsagePopover"
        >
          <div v-if="usageLoading" class="space-y-3" aria-live="polite">
            <div class="grid grid-cols-2 gap-2">
              <div class="space-y-2 rounded-md border p-3">
                <div class="h-3 w-16 animate-pulse rounded bg-muted" />
                <div class="h-5 w-24 animate-pulse rounded bg-muted" />
              </div>
              <div class="space-y-2 rounded-md border p-3">
                <div class="h-3 w-16 animate-pulse rounded bg-muted" />
                <div class="h-5 w-24 animate-pulse rounded bg-muted" />
              </div>
            </div>
            <p class="text-xs text-muted-foreground">{{ t('common.loading') }}</p>
          </div>
          <div v-else-if="usageError" class="space-y-3" role="alert">
            <p class="text-sm text-destructive">{{ usageError }}</p>
            <Button
              type="button"
              variant="outline"
              size="sm"
              class="w-full"
              @click="emit('usageOpen')"
            >
              <RefreshCw class="mr-2 size-3.5" aria-hidden="true" />
              {{ t('ai_chat.usage.retry') }}
            </Button>
          </div>
          <div v-else-if="usage" class="space-y-3">
            <div class="grid grid-cols-2 gap-2">
              <div class="rounded-md border bg-muted/30 p-3">
                <p class="text-xs text-muted-foreground">
                  {{ t('ai_chat.usage.total_tokens') }}
                </p>
                <p class="mt-1 text-lg font-semibold tabular-nums">
                  {{ formatUsageTokens(usage.totalTokens) }}
                </p>
              </div>
              <div class="rounded-md border bg-muted/30 p-3">
                <p class="text-xs text-muted-foreground">
                  {{ t('ai_chat.usage.estimated_cost') }}
                </p>
                <p
                  v-if="usage.estimatedCostUsd !== null"
                  class="mt-1 text-lg font-semibold tabular-nums"
                >
                  {{ formatUsageCost(usage.estimatedCostUsd) }}
                </p>
                <p v-else class="mt-1 text-sm font-medium text-muted-foreground">
                  {{ t('ai_chat.usage.amount_placeholder') }}
                </p>
              </div>
            </div>

            <dl class="space-y-1.5 border-t pt-3 text-xs">
              <div class="flex justify-between gap-3">
                <dt class="text-muted-foreground">{{ t('ai_chat.usage.input_tokens') }}</dt>
                <dd class="font-medium tabular-nums">
                  {{ formatUsageTokens(usage.inputTokens) }}
                </dd>
              </div>
              <div class="flex justify-between gap-3">
                <dt class="text-muted-foreground">{{ t('ai_chat.usage.output_tokens') }}</dt>
                <dd class="font-medium tabular-nums">
                  {{ formatUsageTokens(usage.outputTokens) }}
                </dd>
              </div>
              <div class="flex justify-between gap-3">
                <dt class="text-muted-foreground">
                  {{ t('ai_chat.usage.cache_read_tokens') }}
                </dt>
                <dd class="font-medium tabular-nums">
                  {{ formatUsageTokens(usage.cacheReadTokens) }}
                </dd>
              </div>
              <div class="flex justify-between gap-3">
                <dt class="text-muted-foreground">
                  {{ t('ai_chat.usage.cache_write_tokens') }}
                </dt>
                <dd class="font-medium tabular-nums">
                  {{ formatUsageTokens(usage.cacheWriteTokens) }}
                </dd>
              </div>
              <div class="flex justify-between gap-3">
                <dt class="text-muted-foreground">{{ t('ai_chat.usage.model_calls') }}</dt>
                <dd class="font-medium tabular-nums">
                  {{ formatUsageTokens(usage.modelCalls) }}
                </dd>
              </div>
            </dl>

            <div v-if="usage.models.length" class="space-y-2 border-t pt-3">
              <p class="text-xs font-medium">{{ t('ai_chat.usage.by_model') }}</p>
              <div
                v-for="model in usage.models"
                :key="`${model.providerId}:${model.modelId}`"
                class="flex items-start justify-between gap-3 text-xs"
              >
                <span class="min-w-0 break-all text-muted-foreground">{{ model.modelId }}</span>
                <span class="shrink-0 text-right font-medium tabular-nums">
                  <span class="block">{{ formatUsageTokens(model.totalTokens) }}</span>
                  <span
                    v-if="model.estimatedCostUsd !== null"
                    class="block font-normal text-muted-foreground"
                  >
                    {{ formatUsageCost(model.estimatedCostUsd) }}
                  </span>
                </span>
              </div>
            </div>

            <Button
              type="button"
              variant="outline"
              size="sm"
              class="w-full"
              @click="openUsageReceipt"
            >
              <Printer class="mr-2 size-3.5" aria-hidden="true" />
              {{ t('ai_chat.usage.receipt.open') }}
            </Button>
          </div>
        </PopoverContent>
      </Popover>
      <span class="truncate text-sm font-medium">{{ assistantTitle }}</span>
    </div>
    <div class="flex items-center gap-1">
      <Button
        v-if="!isSelectingMessages"
        variant="ghost"
        class="text-muted-foreground"
        size="icon-sm"
        :title="t('ai_chat.select_messages')"
        :aria-label="t('ai_chat.select_messages')"
        :disabled="loading || selectableMessageCount === 0"
        @click="startMessageSelection"
      >
        <ListChecks class="size-4" />
      </Button>
      <Button
        variant="ghost"
        class="text-muted-foreground"
        size="icon-sm"
        :title="t('ai_chat.new_chat')"
        :class="{ 'md:hidden': isStandalone }"
        @click="clearChat"
      >
        <MessageCirclePlus class="size-4" />
      </Button>
      <DropdownMenu>
        <DropdownMenuTrigger as-child>
          <Button
            variant="ghost"
            size="icon-sm"
            class="text-muted-foreground"
            :title="t('ai_chat.history')"
            :class="{ 'md:hidden': isStandalone }"
          >
            <History class="size-4" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" class="max-h-80 w-64 overflow-y-auto">
          <div
            v-if="conversations.length === 0"
            class="p-3 text-center text-xs text-muted-foreground"
          >
            {{ t('ai_chat.no_history') }}
          </div>
          <DropdownMenuItem
            v-for="conversation in conversations"
            :key="conversation.id"
            class="group flex min-w-0 items-center justify-between gap-2"
            @click="selectConversation(conversation.id)"
          >
            <span
              class="min-w-0 flex-1 truncate"
              :class="{ 'font-medium': conversation.id === currentConversationId }"
            >
              {{ conversation.title }}
            </span>
            <Button
              variant="ghost"
              size="icon-sm"
              class="shrink-0 text-muted-foreground"
              :title="t('common.delete')"
              @click.stop="emit('deleteConversation', conversation.id)"
            >
              <Trash2 class="size-3.5" />
            </Button>
          </DropdownMenuItem>
          <div v-if="hasMoreConversations" class="p-2">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              class="w-full"
              :disabled="loadingConversations"
              @click.stop="emit('loadMoreConversations')"
            >
              {{
                loadingConversations
                  ? t('ai_chat.loading_more_history')
                  : t('ai_chat.load_more_history')
              }}
            </Button>
          </div>
        </DropdownMenuContent>
      </DropdownMenu>
      <DropdownMenu v-if="isStandalone">
        <DropdownMenuTrigger as-child>
          <Button
            variant="ghost"
            size="icon-sm"
            class="text-muted-foreground md:hidden"
            :title="t('nav.account')"
            :aria-label="t('nav.account')"
          >
            <UserRound class="size-4" aria-hidden="true" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem @click="emit('logout')">
            <LogOut class="size-4" aria-hidden="true" />
            {{ t('auth.logout') }}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <Button
        v-if="!isStandalone"
        variant="ghost"
        size="icon-sm"
        class="text-muted-foreground"
        :title="t('ai_chat.minimize')"
        @click="closeAssistant"
      >
        <Minus class="size-4" />
      </Button>
      <Button
        v-if="!isStandalone"
        variant="ghost"
        size="icon-sm"
        class="text-muted-foreground"
        :title="t('common.cancel')"
        @click="closeAssistant"
      >
        <X class="size-4" />
      </Button>
    </div>
    <AiChatUsageReceipt
      :open="usageReceiptOpen"
      :title="assistantTitle"
      :owner-name="ownerName"
      :owner-initials="ownerInitials"
      :usage="usage"
      @update:open="usageReceiptOpen = $event"
    />
  </div>
</template>
