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
const codeTags = new Set(['code', 'pre'])

function isFileUrl(value: unknown) {
  return typeof value === 'string' && value.trim().toLowerCase().startsWith('file:')
}

function stripFileUrlsFromNodes(nodes: AttachmentImageMarkdownNode[]): AttachmentImageMarkdownNode[] {
  const result: AttachmentImageMarkdownNode[] = []
  for (const node of nodes) {
    if (typeof node === 'string') {
      const cleaned = node.replace(/\bfile:\/\/[^\s<>)]+/gi, '')
      if (cleaned) result.push(cleaned)
      continue
    }
    if (!Array.isArray(node)) continue
    const [tag, attrs] = node
    if (codeTags.has(tag)) {
      result.push(node)
      continue
    }
    const children =
      node.length > 2
        ? stripFileUrlsFromNodes(node.slice(2) as AttachmentImageMarkdownNode[])
        : []
    if (tag === 'a' && isFileUrl(attrs?.href)) {
      result.push(...children)
      continue
    }
    if (tag === 'img' && isFileUrl(attrs?.src)) {
      if (typeof attrs?.alt === 'string' && attrs.alt) result.push(attrs.alt)
      continue
    }
    node.splice(2, node.length - 2, ...children)
    result.push(node)
  }
  return result
}

const stripFileProtocolPlugin: ComarkPlugin = {
  name: 'strip-file-protocol',
  post(state) {
    const nodes = state.tree.nodes as AttachmentImageMarkdownNode[]
    const next = stripFileUrlsFromNodes(nodes)
    nodes.splice(0, nodes.length, ...next)
  },
}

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
  stripFileProtocolPlugin,
  linkify(),
  security(),
  taskList(),
])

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
        :value="props.content"
        :options="markdownOptions"
        :plugins="markdownPlugins"
        :streaming="isStreaming"
        :caret="isStreaming"
      />
      <template #fallback>
        <div class="comark-content">{{ props.content }}</div>
      </template>
    </Suspense>
  </div>
</template>
