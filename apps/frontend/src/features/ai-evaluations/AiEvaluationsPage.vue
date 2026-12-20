<script setup lang="ts">
import { usePermission } from '@api-starter-kit/api-client/permission'
import { useAuthStore } from '@api-starter-kit/api-client/stores/auth'
import { Badge, badgeToneClass } from '@api-starter-kit/ui/badge'
import { Button } from '@api-starter-kit/ui/button'
import ConfirmDialog from '@api-starter-kit/ui/common/ConfirmDialog.vue'
import DataTable from '@api-starter-kit/ui/common/DataTable.vue'
import DataTableFacetFilter from '@api-starter-kit/ui/common/DataTableFacetFilter.vue'
import DataTableTextFilter from '@api-starter-kit/ui/common/DataTableTextFilter.vue'
import ListPage from '@api-starter-kit/ui/common/ListPage.vue'
import { Dialog } from '@api-starter-kit/ui/dialog'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@api-starter-kit/ui/dropdown-menu'
import { formatDateTime } from '@api-starter-kit/ui/lib/format'
import { History, MoreHorizontal, Play, TrendingUp } from '@lucide/vue'
import type { ColumnDef } from '@tanstack/vue-table'
import { useIntervalFn } from '@vueuse/core'
import { toast } from 'vue-sonner'

import { useRemoteList } from '@/composables/useRemoteList'
import type {
  AiEvaluationCase,
  AiEvaluationCaseInput,
  AiEvaluationRun,
  AiEvaluationSource,
} from '@/features/ai-evaluations/api'
import {
  createAiEvaluationCase,
  deleteAiEvaluationCase,
  getAiEvaluationRun,
  isAiEvaluationConflict,
  listAiEvaluationCases,
  listAiEvaluationRuns,
  startAiEvaluationRun,
  updateAiEvaluationCase,
} from '@/features/ai-evaluations/api'
import AiEvaluationCaseFormDialog from '@/features/ai-evaluations/components/AiEvaluationCaseFormDialog.vue'
import AiEvaluationCaseHistoryDialog from '@/features/ai-evaluations/components/AiEvaluationCaseHistoryDialog.vue'
import AiEvaluationRunHistoryDialog from '@/features/ai-evaluations/components/AiEvaluationRunHistoryDialog.vue'
import AiEvaluationRunResultDialog from '@/features/ai-evaluations/components/AiEvaluationRunResultDialog.vue'

const auth = useAuthStore()
const { t } = useI18n()
const { can } = usePermission()
const cases = ref<AiEvaluationCase[]>([])
const selectedCaseIds = ref<number[]>([])
const nameSearch = ref('')
const questionSearch = ref('')
const sourceFilter = ref<AiEvaluationSource[]>([])
const page = ref(1)
const pageCount = ref(1)
const totalCases = ref(0)
const loading = ref(false)
const saving = ref(false)
const deleting = ref(false)
const runsLoading = ref(false)
const runs = ref<AiEvaluationRun[]>([])
const caseFormOpen = ref(false)
const historyDialogOpen = ref(false)
const caseHistoryDialogOpen = ref(false)
const runDialogOpen = ref(false)
const pendingCase = ref<AiEvaluationCase | null>(null)
const caseToDelete = ref<AiEvaluationCase | null>(null)
const runCaseIds = ref<number[] | undefined>(undefined)
const clearSelectionAfterRun = ref<(() => void) | null>(null)
const confirmAction = ref<'delete' | 'run' | null>(null)
const currentRun = ref<AiEvaluationRun | null>(null)
const caseHistoryCase = ref<AiEvaluationCase | null>(null)

const sourceOptions = computed(() => [
  { value: 'chat', label: t('ai_evaluations.source_chat') },
  { value: 'manual', label: t('ai_evaluations.source_manual') },
])

async function fetchCases(nextPage = page.value, isCurrent: () => boolean = () => true) {
  loading.value = true
  try {
    const source = sourceFilter.value.length === 1 ? sourceFilter.value[0] : undefined
    const result = await listAiEvaluationCases(
      auth.token,
      nextPage,
      nameSearch.value,
      questionSearch.value,
      source
    )
    if (!isCurrent()) return
    cases.value = result.items
    page.value = result.meta.currentPage
    pageCount.value = result.meta.lastPage
    totalCases.value = result.meta.total
  } catch (error) {
    if (isCurrent())
      toast.error(error instanceof Error ? error.message : t('ai_evaluations.fetch_failed'))
  } finally {
    if (isCurrent()) loading.value = false
  }
}
const { runLoad } = useRemoteList(page, fetchCases)

const columns = computed<ColumnDef<AiEvaluationCase>[]>(() => [
  {
    accessorKey: 'name',
    meta: { label: t('ai_evaluations.case_name') },
    header: () => t('ai_evaluations.case_name'),
    cell: ({ row }) =>
      h(
        'div',
        { class: 'max-w-56 truncate font-medium', title: row.original.name },
        row.original.name
      ),
  },
  {
    accessorKey: 'question',
    meta: { label: t('ai_evaluations.question') },
    header: () => t('ai_evaluations.question'),
    cell: ({ row }) =>
      h(
        'div',
        { class: 'max-w-96 truncate text-sm text-muted-foreground', title: row.original.question },
        row.original.question
      ),
  },
  {
    id: 'reference',
    meta: { label: t('ai_evaluations.reference_answer') },
    header: () => t('ai_evaluations.reference_answer'),
    cell: ({ row }) =>
      h(
        'div',
        {
          class: 'max-w-72 truncate text-sm text-muted-foreground',
          title: row.original.referenceAnswer,
        },
        row.original.referenceAnswer
      ),
  },
  {
    id: 'source',
    meta: { label: t('ai_evaluations.source') },
    header: () => t('ai_evaluations.source'),
    cell: ({ row }) =>
      h(
        Badge,
        {
          variant: 'outline',
          class: badgeToneClass(row.original.sourceConversationId ? 'info' : 'muted'),
        },
        () =>
          t(
            row.original.sourceConversationId
              ? 'ai_evaluations.source_chat'
              : 'ai_evaluations.source_manual'
          )
      ),
  },
  {
    accessorKey: 'updatedAt',
    meta: { label: t('ai_evaluations.updated_at') },
    header: () => t('ai_evaluations.updated_at'),
    cell: ({ row }) => formatDateTime(row.original.updatedAt),
  },
  {
    id: 'actions',
    enableHiding: false,
    meta: { label: t('common.actions') },
    header: () => h('div', { class: 'text-right' }, t('common.actions')),
    cell: ({ row }) => {
      const item = row.original
      return h('div', { class: 'flex justify-end gap-1' }, [
        h(
          Button,
          {
            variant: 'ghost',
            size: 'icon',
            title: t('ai_evaluations.case_history'),
            'aria-label': t('ai_evaluations.case_history'),
            onClick: () => void openCaseHistory(item),
          },
          () => h(TrendingUp, { class: 'size-4' })
        ),
        can('ai-evaluations:run')
          ? h(
              Button,
              {
                variant: 'ghost',
                size: 'icon',
                title: t('ai_evaluations.run_single'),
                'aria-label': t('ai_evaluations.run_single'),
                onClick: () => requestRun([item.id]),
              },
              () => h(Play, { class: 'size-4' })
            )
          : null,
        h(
          DropdownMenu,
          { modal: false },
          {
            default: () => [
              h(DropdownMenuTrigger, { asChild: true }, () =>
                h(
                  Button,
                  {
                    variant: 'ghost',
                    size: 'icon',
                    title: t('common.more_actions'),
                    'aria-label': t('common.more_actions'),
                  },
                  () => h(MoreHorizontal, { class: 'size-4' })
                )
              ),
              h(DropdownMenuContent, { align: 'end' }, () => [
                can('ai-evaluations:manage')
                  ? h(DropdownMenuItem, { onSelect: () => openCaseForm(item) }, () =>
                      t('common.edit')
                    )
                  : null,
                can('ai-evaluations:manage')
                  ? h(
                      DropdownMenuItem,
                      {
                        class: 'text-destructive focus:text-destructive',
                        onSelect: () => requestDelete(item),
                      },
                      () => t('common.delete')
                    )
                  : null,
              ]),
            ],
          }
        ),
      ])
    },
  },
])

function resetFilters() {
  nameSearch.value = ''
  questionSearch.value = ''
  sourceFilter.value = []
  selectedCaseIds.value = []
  void runLoad(1)
}

async function openCaseForm(evaluationCase: AiEvaluationCase | null = null) {
  if (!can('ai-evaluations:manage')) return
  pendingCase.value = evaluationCase
  await nextTick()
  caseFormOpen.value = true
}

async function saveCase(input: AiEvaluationCaseInput) {
  saving.value = true
  try {
    if (pendingCase.value) {
      await updateAiEvaluationCase(auth.token, pendingCase.value.id, input)
    } else {
      await createAiEvaluationCase(auth.token, input)
    }
    caseFormOpen.value = false
    await runLoad()
    toast.success(t('ai_evaluations.save_success'))
  } catch (error) {
    toast.error(error instanceof Error ? error.message : t('ai_evaluations.save_failed'))
  } finally {
    saving.value = false
  }
}

function requestDelete(item: AiEvaluationCase) {
  caseToDelete.value = item
  confirmAction.value = 'delete'
}

async function confirmDelete() {
  if (!caseToDelete.value) return
  deleting.value = true
  try {
    await deleteAiEvaluationCase(auth.token, caseToDelete.value.id)
    confirmAction.value = null
    selectedCaseIds.value = selectedCaseIds.value.filter((id) => id !== caseToDelete.value?.id)
    await runLoad(cases.value.length <= 1 && page.value > 1 ? page.value - 1 : page.value)
    toast.success(t('ai_evaluations.delete_success'))
  } catch (error) {
    toast.error(error instanceof Error ? error.message : t('ai_evaluations.delete_failed'))
  } finally {
    deleting.value = false
  }
}

function requestRun(caseIds?: number[], clearSelection?: () => void) {
  if (!can('ai-evaluations:run')) return
  if (caseIds?.length === 0 || (!caseIds && totalCases.value === 0)) {
    toast.warning(t('ai_evaluations.no_cases_to_run'))
    return
  }
  runCaseIds.value = caseIds
  clearSelectionAfterRun.value = clearSelection ?? null
  confirmAction.value = 'run'
}

async function confirmRun() {
  try {
    const run = await startAiEvaluationRun(auth.token, runCaseIds.value)
    currentRun.value = run
    runDialogOpen.value = true
    confirmAction.value = null
    clearSelectionAfterRun.value?.()
    clearSelectionAfterRun.value = null
    if (run.status === 'queued' || run.status === 'running') resumePolling()
    toast.success(t('ai_evaluations.run_started'))
  } catch (error) {
    toast.error(
      isAiEvaluationConflict(error)
        ? t('ai_evaluations.run_already_active')
        : error instanceof Error
          ? error.message
          : t('ai_evaluations.run_failed')
    )
  }
}

async function openRunHistory() {
  historyDialogOpen.value = true
  runsLoading.value = true
  try {
    const result = await listAiEvaluationRuns(auth.token)
    runs.value = result.items
  } catch (error) {
    toast.error(error instanceof Error ? error.message : t('ai_evaluations.fetch_runs_failed'))
  } finally {
    runsLoading.value = false
  }
}

async function openCaseHistory(evaluationCase: AiEvaluationCase) {
  caseHistoryCase.value = evaluationCase
  caseHistoryDialogOpen.value = true
}

function showRun(run: AiEvaluationRun) {
  currentRun.value = run
  historyDialogOpen.value = false
  runDialogOpen.value = true
  if (run.status === 'queued' || run.status === 'running') resumePolling()
}

async function pollCurrentRun() {
  const run = currentRun.value
  if (!run || (run.status !== 'queued' && run.status !== 'running')) return
  try {
    currentRun.value = await getAiEvaluationRun(auth.token, run.id)
    if (currentRun.value.status === 'completed' || currentRun.value.status === 'failed') {
      pausePolling()
    }
  } catch (error) {
    pausePolling()
    toast.error(error instanceof Error ? error.message : t('ai_evaluations.run_refresh_failed'))
  }
}

const { pause: pausePolling, resume: resumePolling } = useIntervalFn(pollCurrentRun, 1_500, {
  immediate: false,
})

const confirmTitle = computed(() =>
  confirmAction.value === 'run'
    ? t('ai_evaluations.confirm_run_title')
    : t('ai_evaluations.confirm_delete_title')
)
const confirmDescription = computed(() =>
  confirmAction.value === 'run'
    ? t('ai_evaluations.confirm_run_description', {
        count: runCaseIds.value?.length ?? totalCases.value,
      })
    : t('ai_evaluations.confirm_delete_description')
)
const confirmLabel = computed(() =>
  confirmAction.value === 'run' ? t('ai_evaluations.run') : t('common.delete')
)

function handleConfirmationOpenChange(open: boolean) {
  if (open) return
  confirmAction.value = null
  clearSelectionAfterRun.value = null
}
</script>

<template>
  <ListPage
    :title="t('ai_evaluations.title')"
    :loading="loading"
    :action-label="t('ai_evaluations.create_case')"
    :show-action="can('ai-evaluations:manage')"
    @action="openCaseForm()"
  >
    <DataTable
      :columns="columns"
      :data="cases"
      storage-key="ai-evaluations-table"
      :empty-message="loading ? t('common.loading') : t('ai_evaluations.no_cases')"
      :server-pagination="{ page, pageCount }"
      :selectable="can('ai-evaluations:run')"
      :get-row-id="(item) => String(item.id)"
      @selection-change="selectedCaseIds = $event.map((item) => item.id)"
      @search="runLoad(1)"
      @reset="resetFilters"
      @page-change="page = $event"
    >
      <template #toolbar-trailing>
        <div class="flex flex-wrap items-center gap-2">
          <Button
            v-if="can('ai-evaluations:run')"
            class="gap-1"
            variant="outline"
            @click="requestRun()"
          >
            <Play class="size-4" />{{ t('ai_evaluations.run_all') }}
          </Button>
          <Button class="gap-1" variant="outline" @click="openRunHistory">
            <History class="size-4" />{{ t('ai_evaluations.run_history') }}
          </Button>
        </div>
      </template>
      <template #filters>
        <DataTableTextFilter
          id="ai-evaluations-name-search"
          v-model="nameSearch"
          :label="t('ai_evaluations.case_name')"
          :placeholder="t('ai_evaluations.search_name_placeholder')"
        />
        <DataTableTextFilter
          id="ai-evaluations-question-search"
          v-model="questionSearch"
          :label="t('ai_evaluations.question')"
          :placeholder="t('ai_evaluations.search_question_placeholder')"
        />
        <DataTableFacetFilter
          v-model="sourceFilter"
          :label="t('ai_evaluations.source_filter')"
          :options="sourceOptions"
        />
      </template>
      <template #selection-actions="{ rows, clearSelection, disabled }">
        <Button
          v-if="can('ai-evaluations:run')"
          class="gap-1"
          size="sm"
          :disabled="disabled"
          @click="
            requestRun(
              rows.map((item) => item.id),
              clearSelection
            )
          "
        >
          <Play class="size-4" />
          {{ t('ai_evaluations.run_selected', { count: rows.length }) }}
        </Button>
      </template>
    </DataTable>

    <template #dialogs>
      <Dialog v-model:open="caseFormOpen">
        <AiEvaluationCaseFormDialog
          v-model:open="caseFormOpen"
          :evaluation-case="pendingCase"
          :saving="saving"
          @save="saveCase"
        />
      </Dialog>

      <AiEvaluationRunHistoryDialog
        v-model:open="historyDialogOpen"
        :loading="runsLoading"
        :runs="runs"
        @select="showRun"
      />

      <AiEvaluationCaseHistoryDialog
        v-model:open="caseHistoryDialogOpen"
        :evaluation-case="caseHistoryCase"
      />

      <AiEvaluationRunResultDialog v-model:open="runDialogOpen" :run="currentRun" />

      <ConfirmDialog
        :open="confirmAction !== null"
        :title="confirmTitle"
        :description="confirmDescription"
        :loading="deleting"
        :confirm-label="confirmLabel"
        @update:open="handleConfirmationOpenChange"
        @confirm="confirmAction === 'run' ? confirmRun() : confirmDelete()"
      />
    </template>
  </ListPage>
</template>
