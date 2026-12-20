<script setup lang="ts">
import { Badge } from '@api-starter-kit/ui/badge'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@api-starter-kit/ui/dialog'
import { formatDateTime } from '@api-starter-kit/ui/lib/format'

import type { AiEvaluationRun } from '@/features/ai-evaluations/api'

const props = defineProps<{
  loading: boolean
  runs: AiEvaluationRun[]
}>()
const open = defineModel<boolean>('open', { required: true })
const emit = defineEmits<{
  select: [run: AiEvaluationRun]
}>()
const { t } = useI18n()
</script>

<template>
  <Dialog v-model:open="open">
    <DialogContent class="max-h-[85vh] overflow-y-auto sm:max-w-3xl">
      <DialogHeader>
        <DialogTitle>{{ t('ai_evaluations.run_history') }}</DialogTitle>
        <DialogDescription>{{ t('ai_evaluations.run_history_description') }}</DialogDescription>
      </DialogHeader>
      <div v-if="props.loading" class="py-8 text-center text-sm text-muted-foreground">
        {{ t('common.loading') }}
      </div>
      <div
        v-else-if="props.runs.length === 0"
        class="py-8 text-center text-sm text-muted-foreground"
      >
        {{ t('ai_evaluations.no_runs') }}
      </div>
      <div v-else class="space-y-2">
        <button
          v-for="run in props.runs"
          :key="run.id"
          type="button"
          class="flex w-full flex-wrap items-center justify-between gap-3 rounded-lg border p-3 text-left transition-colors hover:bg-muted/40"
          @click="emit('select', run)"
        >
          <span class="min-w-0">
            <span class="block font-medium">{{ formatDateTime(run.createdAt) }}</span>
            <span class="block text-xs text-muted-foreground"
              >{{ run.modelId }} · {{ run.completedCases }}/{{ run.totalCases }}</span
            >
          </span>
          <span class="flex items-center gap-2">
            <Badge variant="outline">{{ t(`ai_evaluations.status.${run.status}`) }}</Badge>
            <strong v-if="run.score !== null" class="text-sm">{{ run.score }}%</strong>
          </span>
        </button>
      </div>
    </DialogContent>
  </Dialog>
</template>
