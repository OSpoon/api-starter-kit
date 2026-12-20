<script setup lang="ts">
import 'bytemd/dist/index.css'

import type { EditorProps } from 'bytemd'
import { Editor as ByteMDEditor } from 'bytemd'
import zhHans from 'bytemd/locales/zh_Hans.json'
import type { HTMLAttributes } from 'vue'
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'

import { cn } from '../../lib/utils'

const props = withDefaults(
  defineProps<{
    modelValue?: string
    placeholder?: string
    mode?: 'split' | 'tab' | 'auto'
    maxLength?: number
    uploadImages?: EditorProps['uploadImages']
    class?: HTMLAttributes['class']
  }>(),
  {
    modelValue: '',
    placeholder: '',
    mode: 'auto',
    maxLength: undefined,
    uploadImages: undefined,
    class: undefined,
  }
)

const emit = defineEmits<{
  'update:modelValue': [value: string]
}>()

const { locale } = useI18n()
const editorLocale = computed(() => (locale.value.startsWith('zh') ? zhHans : undefined))
const editorRoot = ref<HTMLDivElement | null>(null)
let editor: InstanceType<typeof ByteMDEditor> | null = null
let currentValue = props.modelValue

function buildEditorProps(): EditorProps {
  return {
    value: props.modelValue,
    mode: props.mode,
    placeholder: props.placeholder,
    locale: editorLocale.value,
    maxLength: props.maxLength,
    uploadImages: props.uploadImages,
  }
}

onMounted(() => {
  if (!editorRoot.value) return
  currentValue = props.modelValue
  editor = new ByteMDEditor({
    target: editorRoot.value,
    props: buildEditorProps(),
  })
  editor.$on('change', ({ detail }: { detail: { value: string } }) => {
    currentValue = detail.value
    emit('update:modelValue', detail.value)
  })
})

watch(
  () => [
    props.modelValue,
    props.mode,
    props.placeholder,
    props.maxLength,
    props.uploadImages,
    editorLocale.value,
  ],
  () => {
    if (!editor) return
    const nextProps = buildEditorProps()
    if (props.modelValue === currentValue) {
      const { value: _value, ...rest } = nextProps
      editor.$set(rest)
      return
    }
    currentValue = props.modelValue
    editor.$set(nextProps)
  }
)

onBeforeUnmount(() => {
  editor?.$destroy()
  editor = null
})
</script>

<template>
  <div
    ref="editorRoot"
    :class="
      cn(
        'markdown-editor-root overflow-hidden rounded-md border border-border bg-background',
        props.class
      )
    "
  ></div>
</template>

<style scoped>
.markdown-editor-root :deep(.bytemd) {
  height: 100%;
  color: var(--foreground);
  border: 0;
  background: var(--background);
}

.markdown-editor-root :deep(.bytemd-fullscreen) {
  z-index: 60;
}

.markdown-editor-root :deep(.bytemd-toolbar) {
  border-bottom-color: var(--border);
  background: var(--muted);
}

.markdown-editor-root :deep(.bytemd-toolbar-icon:hover),
.markdown-editor-root :deep(.bytemd-dropdown-item:hover),
.markdown-editor-root :deep(.bytemd-toc-active) {
  background: var(--accent);
}

.markdown-editor-root :deep(.bytemd-toolbar-tab-active),
.markdown-editor-root :deep(.bytemd-toolbar-icon-active),
.markdown-editor-root :deep(.bytemd-sidebar-close:hover) {
  color: var(--primary);
}

.markdown-editor-root :deep(.bytemd-editor .CodeMirror) {
  color: var(--foreground);
  background: var(--background);
  font-family: var(--font-mono);
}

.markdown-editor-root :deep(.bytemd-editor .CodeMirror-placeholder) {
  color: var(--muted-foreground);
}

.markdown-editor-root :deep(.bytemd-editor .CodeMirror-gutters),
.markdown-editor-root :deep(.bytemd-editor .CodeMirror-scrollbar-filler),
.markdown-editor-root :deep(.bytemd-editor .CodeMirror-gutter-filler) {
  background: var(--muted);
  border-right-color: var(--border);
}

.markdown-editor-root :deep(.bytemd-preview .markdown-body) {
  color: var(--foreground);
  font-size: 0.875rem;
  line-height: 1.65;
  word-break: break-word;
}

.markdown-editor-root :deep(.bytemd-preview .markdown-body > :first-child) {
  margin-top: 0;
}

.markdown-editor-root :deep(.bytemd-preview .markdown-body > :last-child) {
  margin-bottom: 0;
}

.markdown-editor-root :deep(.bytemd-preview .markdown-body h1),
.markdown-editor-root :deep(.bytemd-preview .markdown-body h2),
.markdown-editor-root :deep(.bytemd-preview .markdown-body h3),
.markdown-editor-root :deep(.bytemd-preview .markdown-body h4),
.markdown-editor-root :deep(.bytemd-preview .markdown-body h5),
.markdown-editor-root :deep(.bytemd-preview .markdown-body h6) {
  margin: 1rem 0 0.5rem;
  font-weight: 600;
  line-height: 1.35;
}

.markdown-editor-root :deep(.bytemd-preview .markdown-body h1) {
  padding-bottom: 0.3rem;
  border-bottom: 1px solid var(--border);
  font-size: 1.5rem;
}

.markdown-editor-root :deep(.bytemd-preview .markdown-body h2) {
  padding-bottom: 0.25rem;
  border-bottom: 1px solid var(--border);
  font-size: 1.25rem;
}

.markdown-editor-root :deep(.bytemd-preview .markdown-body h3) {
  font-size: 1.075rem;
}

.markdown-editor-root :deep(.bytemd-preview .markdown-body h4) {
  font-size: 0.95rem;
}

.markdown-editor-root :deep(.bytemd-preview .markdown-body h5),
.markdown-editor-root :deep(.bytemd-preview .markdown-body h6) {
  font-size: 0.875rem;
  color: var(--muted-foreground);
}

.markdown-editor-root :deep(.bytemd-preview .markdown-body p) {
  margin: 0.5rem 0;
}

.markdown-editor-root :deep(.bytemd-preview .markdown-body ul) {
  margin: 0.5rem 0;
  padding-left: 1.5rem;
  list-style-type: disc;
}

.markdown-editor-root :deep(.bytemd-preview .markdown-body ol) {
  margin: 0.5rem 0;
  padding-left: 1.5rem;
  list-style-type: decimal;
}

.markdown-editor-root :deep(.bytemd-preview .markdown-body li) {
  margin: 0.2rem 0;
}

.markdown-editor-root :deep(.bytemd-preview .markdown-body li > ul),
.markdown-editor-root :deep(.bytemd-preview .markdown-body li > ol) {
  margin: 0.2rem 0;
}

.markdown-editor-root :deep(.bytemd-preview .markdown-body blockquote) {
  margin: 0.75rem 0;
  padding: 0.125rem 0 0.125rem 0.875rem;
  border-left: 3px solid var(--border);
  color: var(--muted-foreground);
}

.markdown-editor-root :deep(.bytemd-preview .markdown-body strong) {
  font-weight: 600;
}

.markdown-editor-root :deep(.bytemd-preview .markdown-body hr) {
  margin: 1rem 0;
  border: 0;
  border-top: 1px solid var(--border);
}

.markdown-editor-root :deep(.bytemd-preview .markdown-body code) {
  padding: 0.125rem 0.35rem;
  border-radius: 0.25rem;
  background: var(--muted);
  font-family: var(--font-mono);
  font-size: 0.85em;
}

.markdown-editor-root :deep(.bytemd-preview .markdown-body pre) {
  margin: 0.75rem 0;
  padding: 0.75rem 1rem;
  overflow-x: auto;
  border: 1px solid var(--border);
  border-radius: 0.375rem;
  background: var(--muted);
  font-size: 0.8125rem;
  line-height: 1.55;
}

.markdown-editor-root :deep(.bytemd-preview .markdown-body pre code) {
  padding: 0;
  border-radius: 0;
  background: transparent;
  font-size: inherit;
}

.markdown-editor-root :deep(.bytemd-preview .markdown-body a) {
  color: var(--primary);
  text-decoration: underline;
  text-underline-offset: 2px;
}

.markdown-editor-root :deep(.bytemd-preview .markdown-body table) {
  width: 100%;
  margin: 0.75rem 0;
  border-collapse: collapse;
  font-size: 0.8125rem;
}

.markdown-editor-root :deep(.bytemd-preview .markdown-body th),
.markdown-editor-root :deep(.bytemd-preview .markdown-body td) {
  padding: 0.375rem 0.625rem;
  border: 1px solid var(--border);
  text-align: left;
}

.markdown-editor-root :deep(.bytemd-preview .markdown-body th) {
  background: var(--muted);
  font-weight: 600;
}

.markdown-editor-root :deep(.bytemd-preview .markdown-body img) {
  max-width: 100%;
  border-radius: 0.375rem;
}

.markdown-editor-root :deep(.bytemd-split .bytemd-preview),
.markdown-editor-root :deep(.bytemd-sidebar),
.markdown-editor-root :deep(.bytemd-toolbar),
.markdown-editor-root :deep(.bytemd-status) {
  border-color: var(--border);
}
</style>
