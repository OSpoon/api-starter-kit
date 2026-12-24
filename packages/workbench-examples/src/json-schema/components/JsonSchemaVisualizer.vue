<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { Button } from '@api-starter-kit/ui/button'
import { downloadBlob } from '@api-starter-kit/ui/lib/download'
import { Textarea } from '@api-starter-kit/ui/textarea'
import { DownloadIcon, FileJsonIcon } from '@lucide/vue'

import { useSchemaStore } from '../hooks/useSchemaStore.ts'
import { useTranslation } from '../hooks/useTranslation.ts'

withDefaults(defineProps<{ class?: string; readOnly?: boolean }>(), { readOnly: false })

const store = useSchemaStore()
const schema = computed(() => store.schema.value)
const t = useTranslation()

let lastStoreJson = JSON.stringify(schema.value)
const editorText = ref(JSON.stringify(schema.value, null, 2))

watch(
  schema,
  (newSchema) => {
    const newJson = JSON.stringify(newSchema)
    if (newJson === lastStoreJson) return
    lastStoreJson = newJson
    editorText.value = JSON.stringify(newSchema, null, 2)
  },
  { deep: true }
)

const handleEditorUpdate = () => {
  try {
    const parsed = JSON.parse(editorText.value)
    const newJson = JSON.stringify(parsed)
    if (newJson === lastStoreJson) return
    lastStoreJson = newJson
    store.replaceSchema(parsed)
  } catch {}
}

const handleDownload = () => {
  const content = JSON.stringify(schema.value, null, 2)
  downloadBlob(
    new Blob([content], { type: 'application/json' }),
    t.visualizerDownloadFileName ?? 'schema.json'
  )
}
</script>

<template>
  <div class="relative flex h-full flex-col overflow-hidden">
    <div
      class="flex shrink-0 items-center justify-between border-b bg-secondary/80 px-4 py-2 backdrop-blur-xs"
    >
      <div class="flex items-center gap-2">
        <FileJsonIcon class="size-4.5" />
        <span class="shrink-0 text-sm font-medium whitespace-nowrap">{{ t.visualizerSource }}</span>
      </div>
      <Button
        variant="ghost"
        size="icon-sm"
        type="button"
        @click="handleDownload"
        class="p-1.5"
        :title="t.visualizerDownloadTitle"
      >
        <DownloadIcon class="size-4" />
      </Button>
    </div>
    <div class="relative flex min-h-0 grow">
      <Textarea
        v-model="editorText"
        @input="handleEditorUpdate"
        :readonly="readOnly"
        class="size-full resize-none border-0 p-4 font-mono text-sm text-foreground"
        spellcheck="false"
      />
    </div>
  </div>
</template>
