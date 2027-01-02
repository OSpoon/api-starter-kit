<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { Button } from '@api-starter-kit/ui/button'
import { MessageCircle, MessageCirclePlus, Trash2 } from '@lucide/vue'
import { toRefs } from 'vue'

interface ChatConversation {
  id: string | number
  title: string
}

const props = defineProps<{
  conversations: ChatConversation[]
  currentConversationId: string | number | null
  hasMoreConversations: boolean
  loadingConversations: boolean
}>()
const { conversations, currentConversationId, hasMoreConversations, loadingConversations } =
  toRefs(props)
const emit = defineEmits<{
  clear: []
  selectConversation: [id: string | number]
  deleteConversation: [id: string | number]
  loadMoreConversations: []
}>()
const { t } = useI18n()

function selectConversation(id: string | number) {
  emit('selectConversation', id)
}

function clearChat() {
  emit('clear')
}
</script>

<template>
  <aside class="hidden w-64 shrink-0 flex-col border-r bg-sidebar text-sidebar-foreground md:flex">
    <div class="flex h-16 shrink-0 items-center justify-between border-b px-2">
      <h2 class="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
        {{ t('ai_chat.history') }}
      </h2>
      <Button
        type="button"
        variant="ghost"
        size="icon-sm"
        class="text-sidebar-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground"
        :title="t('ai_chat.new_chat')"
        :aria-label="t('ai_chat.new_chat')"
        @click="clearChat"
      >
        <MessageCirclePlus class="size-4" aria-hidden="true" />
      </Button>
    </div>
    <div class="min-h-0 flex-1 overflow-y-auto p-2">
      <div
        v-if="conversations.length === 0"
        class="rounded-lg px-3 py-6 text-center text-xs text-muted-foreground"
      >
        {{ t('ai_chat.no_history') }}
      </div>
      <div v-else class="space-y-1">
        <div
          v-for="conversation in conversations"
          :key="conversation.id"
          class="group flex min-w-0 items-center gap-1 rounded-lg"
        >
          <Button
            type="button"
            variant="ghost"
            class="h-8 min-w-0 flex-1 justify-start gap-2 rounded-md p-2 text-left text-sm text-sidebar-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground"
            :class="{
              'bg-sidebar-accent font-medium text-sidebar-accent-foreground':
                conversation.id === currentConversationId,
            }"
            @click="selectConversation(conversation.id)"
          >
            <MessageCircle class="size-3.5 shrink-0" aria-hidden="true" />
            <span class="min-w-0 flex-1 truncate">{{ conversation.title }}</span>
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            class="ai-chat-sidebar-delete-btn shrink-0 text-sidebar-foreground opacity-0 transition-opacity group-hover:opacity-100 hover:bg-sidebar-accent hover:text-sidebar-accent-foreground focus-visible:opacity-100"
            :title="t('common.delete')"
            :aria-label="t('common.delete')"
            @click="emit('deleteConversation', conversation.id)"
          >
            <Trash2 class="size-3.5" aria-hidden="true" />
          </Button>
        </div>
      </div>
      <Button
        v-if="hasMoreConversations"
        type="button"
        variant="ghost"
        size="sm"
        class="mt-2 w-full text-sidebar-foreground"
        :disabled="loadingConversations"
        @click="emit('loadMoreConversations')"
      >
        {{
          loadingConversations ? t('ai_chat.loading_more_history') : t('ai_chat.load_more_history')
        }}
      </Button>
    </div>
    <div v-if="$slots.sidebarFooter" class="shrink-0 border-t p-2">
      <slot name="sidebarFooter" />
    </div>
  </aside>
</template>
