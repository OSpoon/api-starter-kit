<script setup lang="ts">
import { useAuthStore } from '@api-starter-kit/api-client/stores/auth'
import { Badge } from '@api-starter-kit/ui/badge'
import { Button } from '@api-starter-kit/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@api-starter-kit/ui/dialog'
import { formatDateTime } from '@api-starter-kit/ui/lib/format'
import { toast } from 'vue-sonner'

import type { AiEvaluationCase, AiEvaluationCaseHistoryItem } from '@/features/ai-evaluations/api'
import { listAiEvaluationCaseHistory } from '@/features/ai-evaluations/api'
import AiEvaluationCaseHistoryChart from '@/features/ai-evaluations/components/AiEvaluationCaseHistoryChart.vue'

const props = defineProps<{
  evaluationCase: AiEvaluationCase | null
}>()
const open = defineModel<boolean>('open', { required: true })
const { t, locale } = useI18n()
const auth = useAuthStore()
const caseHistoryPageSize = 20
const caseHistoryItems = ref<AiEvaluationCaseHistoryItem[]>([])
const selectedHistoryItem = ref<AiEvaluationCaseHistoryItem | null>(null)
const caseHistoryLoading = ref(false)
const caseHistoryPage = ref(1)
const caseHistoryPageCount = ref(1)
const caseHistoryTotal = ref(0)

async function loadCaseHistory(nextPage = caseHistoryPage.value) {
  const evaluationCase = props.evaluationCase
  if (!evaluationCase) return
  caseHistoryLoading.value = true
  try {
    const result = await listAiEvaluationCaseHistory(auth.token, evaluationCase.id, nextPage)
    caseHistoryItems.value = result.items
    caseHistoryPage.value = result.meta.currentPage
    caseHistoryPageCount.value = result.meta.lastPage
    caseHistoryTotal.value = result.meta.total
    selectedHistoryItem.value = result.items[0] ?? null
  } catch (error) {
    toast.error(
      error instanceof Error ? error.message : t('ai_evaluations.fetch_case_history_failed')
    )
  } finally {
    caseHistoryLoading.value = false
  }
}

watch(
  () => [open.value, props.evaluationCase?.id] as const,
  ([isOpen]) => {
    if (!isOpen || !props.evaluationCase) return
    caseHistoryItems.value = []
    selectedHistoryItem.value = null
    caseHistoryPage.value = 1
    caseHistoryPageCount.value = 1
    caseHistoryTotal.value = 0
    void loadCaseHistory(1)
  }
)
</script>

<template>
  <Dialog v-model:open="open">
    <DialogContent class="flex max-h-[90vh] flex-col gap-4 overflow-hidden sm:max-w-lg">
      <DialogHeader class="shrink-0">
        <DialogTitle>{{ t('ai_evaluations.case_history') }}</DialogTitle>
        <DialogDescription>
          {{ props.evaluationCase?.name }} · {{ t('ai_evaluations.case_history_description') }}
        </DialogDescription>
      </DialogHeader>
      <div class="min-h-0 flex-1 overflow-y-auto pb-6">
        <div v-if="caseHistoryLoading" class="py-8 text-center text-sm text-muted-foreground">
          {{ t('common.loading') }}
        </div>
        <div
          v-else-if="caseHistoryItems.length === 0"
          class="py-8 text-center text-sm text-muted-foreground"
        >
          {{ t('ai_evaluations.no_case_history') }}
        </div>
        <div v-else class="space-y-5">
          <section class="rounded-xl border p-4">
            <div class="mb-4 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 class="font-medium">{{ t('ai_evaluations.score_trend') }}</h3>
                <p class="text-xs text-muted-foreground">
                  {{ t('ai_evaluations.history_points', { count: caseHistoryTotal }) }}
                </p>
              </div>
              <Badge variant="outline">
                {{ t('ai_evaluations.history_page', { page: caseHistoryPage }) }}
              </Badge>
            </div>
            <AiEvaluationCaseHistoryChart
              :items="caseHistoryItems"
              :selected-run-id="selectedHistoryItem?.runId ?? null"
              :locale="locale"
              @select="selectedHistoryItem = $event"
            />
          </section>

          <article v-if="selectedHistoryItem" class="rounded-xl border p-4">
            <div class="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h3 class="font-medium">{{ t('ai_evaluations.point_details') }}</h3>
                <p class="mt-1 text-xs text-muted-foreground">
                  {{ selectedHistoryItem.modelId }} ·
                  {{ formatDateTime(selectedHistoryItem.createdAt) }} ·
                  {{ t(`ai_evaluations.status.${selectedHistoryItem.status}`) }}
                </p>
              </div>
              <Badge :variant="selectedHistoryItem.result.passed ? 'default' : 'destructive'">
                {{ selectedHistoryItem.result.score }}%
              </Badge>
            </div>
            <p class="mt-4 text-sm whitespace-pre-wrap">
              {{ selectedHistoryItem.result.question }}
            </p>
            <div class="mt-4 grid gap-3">
              <div class="rounded-lg bg-muted/30 p-3">
                <p class="mb-2 text-xs font-semibold tracking-wide text-muted-foreground uppercase">
                  {{ t('ai_evaluations.reference_answer') }}
                </p>
                <p class="text-sm whitespace-pre-wrap">
                  {{ selectedHistoryItem.result.referenceAnswer }}
                </p>
              </div>
              <div class="rounded-lg bg-muted/30 p-3">
                <p class="mb-2 text-xs font-semibold tracking-wide text-muted-foreground uppercase">
                  {{ t('ai_evaluations.actual_answer') }}
                </p>
                <p class="text-sm whitespace-pre-wrap">
                  {{
                    selectedHistoryItem.result.actualAnswer ||
                    selectedHistoryItem.result.error ||
                    t('ai_evaluations.empty_answer')
                  }}
                </p>
              </div>
            </div>
          </article>

          <div
            v-if="caseHistoryPageCount > 1"
            class="flex flex-wrap items-center justify-between gap-3"
          >
            <p class="text-xs text-muted-foreground">
              {{
                t('ai_evaluations.history_range', {
                  start: (caseHistoryPage - 1) * caseHistoryPageSize + 1,
                  end: Math.min(caseHistoryPage * caseHistoryPageSize, caseHistoryTotal),
                  total: caseHistoryTotal,
                })
              }}
            </p>
            <div class="flex items-center gap-2">
              <Button
                variant="outline"
                size="sm"
                :disabled="caseHistoryLoading || caseHistoryPage <= 1"
                @click="loadCaseHistory(caseHistoryPage - 1)"
              >
                {{ t('ai_evaluations.newer_history') }}
              </Button>
              <Button
                variant="outline"
                size="sm"
                :disabled="caseHistoryLoading || caseHistoryPage >= caseHistoryPageCount"
                @click="loadCaseHistory(caseHistoryPage + 1)"
              >
                {{ t('ai_evaluations.older_history') }}
              </Button>
            </div>
          </div>
        </div>
      </div>
    </DialogContent>
  </Dialog>
</template>
