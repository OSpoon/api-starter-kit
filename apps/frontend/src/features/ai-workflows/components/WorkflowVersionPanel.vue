<script setup lang="ts">
import { Badge } from '@api-starter-kit/ui/badge'
import { Button } from '@api-starter-kit/ui/button'
import { formatDateTime } from '@api-starter-kit/ui/lib/format'
import { History, RotateCcw, X } from '@lucide/vue'
import { useI18n } from 'vue-i18n'

import type { AiWorkflowVersionItem } from '../api'

defineProps<{
  open: boolean
  versions: AiWorkflowVersionItem[]
  publishedVersion: number | null
  canManage: boolean
  rollingBack: boolean
}>()

const emit = defineEmits<{
  close: []
  rollback: [version: number, publish: boolean]
}>()

const { t } = useI18n()
</script>

<template>
  <div
    v-if="open"
    class="absolute top-3 left-3 z-20 flex max-h-[calc(100%-5.5rem)] w-72 flex-col rounded-xl border bg-card/95 p-3 shadow-lg backdrop-blur"
  >
    <div class="flex items-center justify-between border-b pb-2">
      <span class="inline-flex items-center gap-1.5 text-xs font-semibold">
        <History class="size-3.5" />
        {{ t('ai_workflows.canvas.versions_title') }}
      </span>
      <Button
        type="button"
        size="icon"
        variant="ghost"
        class="size-6"
        :aria-label="t('ai_workflows.canvas.versions_close')"
        @click="emit('close')"
      >
        <X class="size-3.5" />
      </Button>
    </div>

    <div class="mt-2.5 flex-1 space-y-2 overflow-y-auto pr-0.5">
      <div v-if="versions.length === 0" class="py-4 text-center text-xs text-muted-foreground">
        {{ t('ai_workflows.canvas.versions_empty') }}
      </div>
      <div
        v-for="item in versions"
        :key="item.id"
        class="space-y-1.5 rounded-lg border bg-background/80 p-2.5 text-xs"
      >
        <div class="flex items-center justify-between">
          <span class="font-mono font-semibold">v{{ item.version }}</span>
          <Badge v-if="item.version === publishedVersion" variant="default" class="h-4 text-[10px]">
            {{ t('ai_workflows.canvas.version_live') }}
          </Badge>
        </div>
        <p v-if="item.note" class="text-[11px] text-muted-foreground">{{ item.note }}</p>
        <div class="text-[10px] text-muted-foreground">{{ formatDateTime(item.createdAt) }}</div>
        <div v-if="canManage" class="flex gap-1.5 pt-1">
          <Button
            type="button"
            size="sm"
            variant="outline"
            class="h-6 flex-1 px-2 text-[11px]"
            :disabled="rollingBack"
            @click="emit('rollback', item.version, false)"
          >
            <RotateCcw class="mr-1 size-3" />
            {{ t('ai_workflows.canvas.version_restore_draft') }}
          </Button>
          <Button
            v-if="item.version !== publishedVersion"
            type="button"
            size="sm"
            class="h-6 flex-1 px-2 text-[11px]"
            :disabled="rollingBack"
            @click="emit('rollback', item.version, true)"
          >
            {{ t('ai_workflows.canvas.version_rollback_live') }}
          </Button>
        </div>
      </div>
    </div>
  </div>
</template>
