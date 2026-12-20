<script setup lang="ts">
import { Badge } from '@api-starter-kit/ui/badge'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@api-starter-kit/ui/dialog'
import { Check, LoaderCircle, X } from '@lucide/vue'

import type { AiEvaluationRun } from '@/features/ai-evaluations/api'

defineProps<{
  run: AiEvaluationRun | null
}>()
const open = defineModel<boolean>('open', { required: true })
const { t } = useI18n()
</script>

<template>
  <Dialog v-model:open="open">
    <DialogContent class="flex max-h-[90vh] flex-col gap-4 overflow-hidden sm:max-w-3xl">
      <DialogHeader class="shrink-0">
        <DialogTitle>{{ t('ai_evaluations.run_result_title') }}</DialogTitle>
        <DialogDescription>
          <span v-if="run"
            >{{ run.modelId }} · {{ run.completedCases }}/{{ run.totalCases }}
            {{ t('ai_evaluations.completed_cases') }}</span
          >
        </DialogDescription>
      </DialogHeader>
      <div v-if="run" class="min-h-0 overflow-y-auto pb-6">
        <div
          class="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border bg-muted/20 p-4"
        >
          <div>
            <p class="font-medium">{{ t(`ai_evaluations.status.${run.status}`) }}</p>
            <p v-if="run.error" class="mt-1 text-sm text-destructive">
              {{ run.error }}
            </p>
          </div>
          <div class="text-right">
            <p class="text-2xl font-semibold tabular-nums">
              {{ run.score === null ? '—' : `${run.score}%` }}
            </p>
            <p class="text-xs text-muted-foreground">{{ t('ai_evaluations.overall_score') }}</p>
          </div>
        </div>
        <div
          v-if="run.results.length === 0"
          class="flex items-center justify-center gap-2 rounded-lg border border-dashed py-6 text-sm text-muted-foreground"
        >
          <LoaderCircle
            v-if="run.status === 'queued' || run.status === 'running'"
            class="size-4 animate-spin"
          />
          <span>{{
            run.status === 'queued' || run.status === 'running'
              ? t('ai_evaluations.run_in_progress')
              : t('ai_evaluations.no_results')
          }}</span>
        </div>
        <div v-else class="space-y-4">
          <article v-for="result in run.results" :key="result.caseId" class="rounded-xl border p-4">
            <div class="flex flex-wrap items-center justify-between gap-3">
              <div class="flex min-w-0 items-center gap-2">
                <component
                  :is="result.passed ? Check : X"
                  class="size-4 shrink-0"
                  :class="result.passed ? 'text-emerald-600' : 'text-destructive'"
                />
                <h3 class="truncate font-medium">{{ result.caseName }}</h3>
              </div>
              <Badge :variant="result.passed ? 'default' : 'destructive'">
                {{ result.score }}%
              </Badge>
            </div>
            <p class="mt-3 text-sm whitespace-pre-wrap">{{ result.question }}</p>
            <div class="mt-4 grid gap-3">
              <div class="rounded-lg bg-muted/30 p-3">
                <p class="mb-2 text-xs font-semibold tracking-wide text-muted-foreground uppercase">
                  {{ t('ai_evaluations.reference_answer') }}
                </p>
                <p class="text-sm whitespace-pre-wrap">{{ result.referenceAnswer }}</p>
              </div>
              <div class="rounded-lg bg-muted/30 p-3">
                <p class="mb-2 text-xs font-semibold tracking-wide text-muted-foreground uppercase">
                  {{ t('ai_evaluations.actual_answer') }}
                </p>
                <p class="text-sm whitespace-pre-wrap">
                  {{ result.actualAnswer || result.error || t('ai_evaluations.empty_answer') }}
                </p>
              </div>
            </div>
            <div class="mt-3 grid gap-2 sm:grid-cols-2">
              <p class="text-xs text-muted-foreground">
                {{ t('ai_evaluations.tool_check') }}:
                {{ result.actualTools.join(' → ') || t('ai_evaluations.no_tool_calls') }}
                <span :class="result.toolsPassed ? 'text-emerald-600' : 'text-destructive'">{{
                  result.toolsPassed
                    ? ` · ${t('ai_evaluations.check_passed')}`
                    : ` · ${t('ai_evaluations.check_failed')}`
                }}</span>
              </p>
              <p class="text-xs text-muted-foreground">
                {{ t('ai_evaluations.reference_similarity') }}:
                <span
                  :class="
                    result.referenceSimilarity >= 50 ? 'text-emerald-600' : 'text-destructive'
                  "
                  >{{ result.referenceSimilarity }}%</span
                >
              </p>
              <p class="text-xs text-muted-foreground">
                {{ t('ai_evaluations.rubric_check') }}:
                <span
                  v-for="check in [...result.requiredTerms, ...result.forbiddenTerms]"
                  :key="check.term"
                  class="mr-2 inline-flex items-center gap-1"
                  :class="check.passed ? 'text-emerald-600' : 'text-destructive'"
                >
                  {{ check.passed ? '✓' : '×' }} {{ check.term }}
                </span>
                <span v-if="!result.requiredTerms.length && !result.forbiddenTerms.length">{{
                  t('ai_evaluations.no_rubric_terms')
                }}</span>
              </p>
            </div>
          </article>
        </div>
      </div>
    </DialogContent>
  </Dialog>
</template>
