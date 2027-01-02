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
const urlAttributeNames = new Set([
  'href',
  'xlink:href',
  'src',
  'poster',
  'action',
  'cite',
  'background',
  'ping',
])
const namedHtmlEntities: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  colon: ':',
  sol: '/',
  bsol: '\\',
  tab: '\t',
  newline: '\n',
}
const allowedMarkdownProtocols = ['http', 'https', 'mailto', 'tel']
const safeAttachmentImageSourcePattern = /^data:image\/(?:png|jpeg|webp);base64,/i
const bareFileUrlPattern = /\bfile:\/+[^\s<>)]+/gi

function decodeHtmlEntities(value: string) {
  let result = value
  for (let pass = 0; pass < 5; pass += 1) {
    const decoded = result
      .replace(/&#x([0-9a-f]+);?/gi, (match, hex: string) => {
        const code = Number.parseInt(hex, 16)
        return code <= 0x10ffff ? String.fromCodePoint(code) : match
      })
      .replace(/&#(\d+);?/g, (match, dec: string) => {
        const code = Number.parseInt(dec, 10)
        return code <= 0x10ffff ? String.fromCodePoint(code) : match
      })
      .replace(
        /&([a-z]+);?/gi,
        (match, name: string) => namedHtmlEntities[name.toLowerCase()] ?? match
      )
    if (decoded === result) break
    result = decoded
  }
  return result
}

function normalizeUrlForProtocolCheck(value: string) {
  let decoded = value
  for (let pass = 0; pass < 3; pass += 1) {
    try {
      const next = decodeURIComponent(decoded)
      if (next === decoded) break
      decoded = next
    } catch {
      break
    }
  }
  decoded = decodeHtmlEntities(decoded)
  try {
    decoded = decodeURIComponent(decoded)
  } catch {
    // Keep the HTML-decoded string when trailing percent sequences are invalid.
  }
  // Remove ASCII control characters and whitespace before scheme inspection.
  let normalized = ''
  for (let index = 0; index < decoded.length; index += 1) {
    const code = decoded.charCodeAt(index)
    if (code > 0x20 && code !== 0x7f) normalized += decoded[index]
  }
  return normalized.toLowerCase()
}

function isFileUrl(value: unknown) {
  return typeof value === 'string' && normalizeUrlForProtocolCheck(value).startsWith('file:')
}

function stripFileUrlAttrs(attrs: Record<string, unknown>) {
  let changed = false
  const nextAttrs: Record<string, unknown> = { ...attrs }
  for (const [key, value] of Object.entries(attrs)) {
    const normalizedKey = key.toLowerCase().replace(/^(?:v-bind:|[:.^])+/, '')
    if (urlAttributeNames.has(normalizedKey) && isFileUrl(value)) {
      delete nextAttrs[key]
      changed = true
    }
  }
  return changed ? nextAttrs : attrs
}

function stripFileUrlsFromNodes(
  nodes: AttachmentImageMarkdownNode[]
): AttachmentImageMarkdownNode[] {
  const result: AttachmentImageMarkdownNode[] = []
  for (const node of nodes) {
    if (typeof node === 'string') {
      const cleaned = node.replace(bareFileUrlPattern, '')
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
      node.length > 2 ? stripFileUrlsFromNodes(node.slice(2) as AttachmentImageMarkdownNode[]) : []
    if (tag === 'a' && isFileUrl(attrs?.href)) {
      result.push(...children)
      continue
    }
    if (tag === 'img' && isFileUrl(attrs?.src)) {
      if (typeof attrs?.alt === 'string' && attrs.alt) result.push(attrs.alt)
      continue
    }
    const nextAttrs =
      attrs && typeof attrs === 'object'
        ? stripFileUrlAttrs(attrs as Record<string, unknown>)
        : attrs
    result.push([tag, nextAttrs, ...children] as AttachmentImageMarkdownNode)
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

function getSafeAttachmentImageSource(imageSource?: string | null) {
  if (typeof imageSource !== 'string') return undefined
  const trimmed = imageSource.trim()
  if (trimmed.startsWith('blob:') || safeAttachmentImageSourcePattern.test(trimmed)) {
    return trimmed
  }
  return undefined
}

function stashAttachmentImages(
  nodes: AttachmentImageMarkdownNode[],
  stashedNodes: WeakSet<Exclude<AttachmentImageMarkdownNode, string>>
) {
  for (const node of nodes) {
    if (!Array.isArray(node)) continue
    const [tag, attrs] = node
    if (codeTags.has(tag)) continue
    if (tag === 'img' && attrs?.src === 'attachment:image') {
      stashedNodes.add(node)
      const nextAttrs = { ...attrs }
      delete nextAttrs.src
      ;(node as unknown[])[1] = nextAttrs
      continue
    }
    if (node.length > 2) {
      stashAttachmentImages(node.slice(2) as AttachmentImageMarkdownNode[], stashedNodes)
    }
  }
}

function restoreStashedAttachmentImages(
  nodes: AttachmentImageMarkdownNode[],
  stashedNodes: WeakSet<Exclude<AttachmentImageMarkdownNode, string>>
): AttachmentImageMarkdownNode[] {
  return nodes.map((node) => {
    if (!Array.isArray(node)) return node
    const [tag, attrs] = node
    if (stashedNodes.has(node)) {
      return [
        tag,
        { ...attrs, src: 'attachment:image' },
        ...node.slice(2),
      ] as AttachmentImageMarkdownNode
    }
    if (!codeTags.has(tag) && node.length > 2) {
      return [
        tag,
        attrs,
        ...restoreStashedAttachmentImages(
          node.slice(2) as AttachmentImageMarkdownNode[],
          stashedNodes
        ),
      ] as AttachmentImageMarkdownNode
    }
    return node
  })
}

function createAttachmentImagePlugins(imageSource?: string | null): {
  stash: ComarkPlugin
  resolve: ComarkPlugin
} {
  const safeImageSource = getSafeAttachmentImageSource(imageSource)
  const stashedNodes = new WeakSet<Exclude<AttachmentImageMarkdownNode, string>>()
  return {
    stash: {
      name: 'stash-attachment-image',
      post(state) {
        stashAttachmentImages(state.tree.nodes as AttachmentImageMarkdownNode[], stashedNodes)
      },
    },
    resolve: {
      name: 'attachment-image',
      post(state) {
        const nodes = state.tree.nodes as AttachmentImageMarkdownNode[]
        const restored = restoreStashedAttachmentImages(nodes, stashedNodes)
        const next = resolveAiChatAttachmentImageNodes(restored, safeImageSource)
        nodes.splice(0, nodes.length, ...next)
      },
    },
  }
}

const hasAttachmentToken = computed(() => props.content.includes('attachment:image'))
const markdownOptions = { registerDefaultPlugins: false }
const markdownPlugins = computed(() => {
  const attachmentImagePlugins = createAttachmentImagePlugins(props.imageSource)
  return [
    stripFileProtocolPlugin,
    linkify(),
    attachmentImagePlugins.stash,
    security({ allowedProtocols: allowedMarkdownProtocols, allowDataImages: false }),
    attachmentImagePlugins.resolve,
    taskList(),
  ]
})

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
        :key="hasAttachmentToken ? (props.imageSource ?? '') : ''"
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
