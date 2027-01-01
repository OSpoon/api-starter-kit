<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { computed } from 'vue'
import { Marker, MarkerContent } from '@api-starter-kit/ui/marker'
import {
  type AttachmentImageMarkdownNode,
  resolveAiChatAttachmentImageNodes,
} from '@api-starter-kit/ai-chat-contract/attachment-image'
import type { ComarkPlugin } from '@comark/vue'
import { Markdown } from '@comark/vue'
import linkify from '@comark/vue/plugins/linkify'
import security from '@comark/vue/plugins/security'
import taskList from '@comark/vue/plugins/task-list'

export type AiMessageContentStatus = 'pending' | 'streaming' | 'done' | 'error' | 'interrupted'

const props = withDefaults(
  defineProps<{
    content: string
    status?: AiMessageContentStatus
    streaming?: boolean
    waitingLabel?: string
    imageSource?: string | null
  }>(),
  {
    status: 'done',
    streaming: false,
  }
)

const { t } = useI18n()
function createAttachmentImagePlugin(imageSource?: string | null): ComarkPlugin {
  return {
    name: 'attachment-image',
    post(state) {
      const nodes = state.tree.nodes as AttachmentImageMarkdownNode[]
      const next = resolveAiChatAttachmentImageNodes(nodes, imageSource)
      nodes.splice(0, nodes.length, ...next)
    },
  }
}

const markdownOptions = { registerDefaultPlugins: false }
const markdownPlugins = computed(() => [
  createAttachmentImagePlugin(props.imageSource),
  linkify(),
  security(),
  taskList(),
])
const safeContent = computed(() =>
  props.content
    .replace(/!?\[([^\]]*)\]\(\s*<?file:\/\/[^)]*\)/gi, '$1')
    .replace(/\bfile:\/\/[^\s<>)]+/gi, '')
)

const isWaiting = computed(
  () =>
    props.content.trim().length === 0 &&
    (['pending', 'streaming'].includes(props.status) || Boolean(props.waitingLabel))
)
const isStreaming = computed(() => props.streaming || props.status === 'streaming')
const isError = computed(() => props.status === 'error')
</script>

<template>
  <Marker v-if="isWaiting" role="status">
    <MarkerContent :class="{ 'assistant-chat-shimmer': !waitingLabel }">
      {{ waitingLabel || t('ai_chat.waiting') }}
    </MarkerContent>
  </Marker>
  <div v-else class="ai-message-content-markdown" :class="{ 'ai-message-content-error': isError }">
    <Suspense>
      <Markdown
        :key="props.imageSource ?? ''"
        :value="safeContent"
        :options="markdownOptions"
        :plugins="markdownPlugins"
        :streaming="isStreaming"
        :caret="isStreaming"
      />
      <template #fallback>
        <div class="comark-content">{{ safeContent }}</div>
      </template>
    </Suspense>
  </div>
</template>
