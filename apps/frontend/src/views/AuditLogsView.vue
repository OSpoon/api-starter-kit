<script setup lang="ts">
import { useAuthStore } from '@api-starter-kit/api-client/stores/auth'
import { Badge } from '@api-starter-kit/ui/badge'
import { Button } from '@api-starter-kit/ui/button'
import DataTable from '@api-starter-kit/ui/common/DataTable.vue'
import DataTableFacetFilter from '@api-starter-kit/ui/common/DataTableFacetFilter.vue'
import DataTableTextFilter from '@api-starter-kit/ui/common/DataTableTextFilter.vue'
import ListPage from '@api-starter-kit/ui/common/ListPage.vue'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@api-starter-kit/ui/dialog'
import { Eye } from '@lucide/vue'
import type { ColumnDef } from '@tanstack/vue-table'
import { toast } from 'vue-sonner'

import { useRemoteList } from '@/composables/useRemoteList'
import { type AuditLogEntry, listAuditLogs } from '@/features/access-control/api'

const auth = useAuthStore()
const { t, te } = useI18n()
const loading = ref(false)
const page = ref(1)
const entries = ref<AuditLogEntry[]>([])
const pageCount = ref(1)
const sourceFilter = ref<string[]>([])
const outcomeFilter = ref<string[]>([])
const actionFilter = ref('')
const targetTypeFilter = ref('')
const targetIdFilter = ref('')
const actorNameFilter = ref('')
const actorEmailFilter = ref('')
const selectedEntry = ref<AuditLogEntry | null>(null)
const detailsOpen = computed({
  get: () => selectedEntry.value !== null,
  set: (open: boolean) => {
    if (!open) selectedEntry.value = null
  },
})
const metadataJson = computed(() => {
  const details = Object.fromEntries(
    Object.entries(selectedEntry.value?.metadata ?? {}).filter(
      ([key]) => !['actorType', 'source', 'outcome', 'reason'].includes(key)
    )
  )
  return JSON.stringify(details, null, 2)
})
const sourceFilterOptions = computed(() =>
  [
    'http',
    'api_key',
    'ai_agent',
    'wecom',
    'feishu',
    'dingtalk',
    'channel',
    'test',
    'system',
    'legacy',
  ].map((value) => ({ value, label: sourceLabel(value) }))
)
const outcomeFilterOptions = computed(() =>
  ['success', 'denied', 'failure', 'attempted', 'expired', 'cancelled', 'unknown'].map((value) => ({
    value,
    label: outcomeLabel(value),
  }))
)
function outcomeVariant(outcome: string): 'secondary' | 'destructive' | 'outline' {
  if (outcome === 'success') return 'secondary'
  if (outcome === 'failure' || outcome === 'denied') return 'destructive'
  return 'outline'
}

const columns = computed<ColumnDef<AuditLogEntry>[]>(() => [
  {
    accessorKey: 'createdAt',
    meta: { label: t('audit_logs.time') },
    header: () => t('audit_logs.time'),
    cell: ({ row }) =>
      new Intl.DateTimeFormat(undefined, {
        dateStyle: 'medium',
        timeStyle: 'medium',
      }).format(new Date(row.original.createdAt)),
  },
  {
    id: 'actor',
    meta: { label: t('audit_logs.actor') },
    header: () => t('audit_logs.actor'),
    cell: ({ row }) =>
      row.original.actorType === 'api_key'
        ? actorTypeLabel(row.original.actorType)
        : row.original.actor
          ? h('div', [
              h(
                'p',
                { class: 'font-medium' },
                row.original.actor.fullName || row.original.actor.email
              ),
              h('p', { class: 'text-xs text-muted-foreground' }, row.original.actor.email),
            ])
          : actorTypeLabel(row.original.actorType),
  },
  {
    accessorKey: 'action',
    meta: { label: t('audit_logs.action') },
    header: () => t('audit_logs.action'),
    cell: ({ row }) => h(Badge, { variant: 'secondary' }, () => actionLabel(row.original.action)),
  },
  {
    id: 'target',
    meta: { label: t('audit_logs.target') },
    header: () => t('audit_logs.target'),
    cell: ({ row }) =>
      `${targetTypeLabel(row.original.targetType)}${row.original.targetId ? ` #${row.original.targetId}` : ''}`,
  },
  {
    accessorKey: 'outcome',
    meta: { label: t('audit_logs.outcome') },
    header: () => t('audit_logs.outcome'),
    cell: ({ row }) =>
      h(Badge, { variant: outcomeVariant(row.original.outcome) }, () =>
        outcomeLabel(row.original.outcome)
      ),
  },
  {
    accessorKey: 'source',
    meta: { label: t('audit_logs.origin') },
    header: () => t('audit_logs.origin'),
    cell: ({ row }) => sourceLabel(row.original.source),
  },
  {
    accessorKey: 'ipAddress',
    meta: { label: t('audit_logs.source_ip') },
    header: () => t('audit_logs.source_ip'),
    cell: ({ row }) => row.original.ipAddress || '-',
  },
  {
    id: 'details',
    meta: { label: t('audit_logs.details') },
    header: () => t('audit_logs.details'),
    cell: ({ row }) =>
      h(
        Button,
        {
          variant: 'ghost',
          size: 'icon',
          title: t('audit_logs.view_details'),
          'aria-label': t('audit_logs.view_details'),
          onClick: () => (selectedEntry.value = row.original),
        },
        () => h(Eye, { class: 'size-4' })
      ),
  },
])

function actionLabel(action: string) {
  const key = `audit_logs.actions.${action}`
  return te(key) ? t(key) : action
}

function targetTypeLabel(targetType: string) {
  const key = `audit_logs.targets.${targetType}`
  return te(key) ? t(key) : targetType
}

function outcomeLabel(outcome: string) {
  const key = `audit_logs.outcomes.${outcome}`
  return te(key) ? t(key) : outcome
}

function sourceLabel(source: string) {
  const key = `audit_logs.sources.${source}`
  return te(key) ? t(key) : source
}

function actorTypeLabel(actorType: string) {
  const key = `audit_logs.actor_types.${actorType}`
  return te(key) ? t(key) : actorType
}

function reasonLabel(reasonCode: string | null) {
  if (!reasonCode) return '-'
  const key = `audit_logs.reasons.${reasonCode}`
  return te(key) ? t(key) : reasonCode
}

async function load(nextPage = page.value, isCurrent: () => boolean = () => true) {
  loading.value = true
  try {
    const result = await listAuditLogs(auth.token, nextPage, {
      action: actionFilter.value.trim(),
      targetType: targetTypeFilter.value.trim(),
      targetId: targetIdFilter.value.trim(),
      actorName: actorNameFilter.value.trim(),
      actorEmail: actorEmailFilter.value.trim(),
      source: sourceFilter.value,
      outcome: outcomeFilter.value,
    })
    if (!isCurrent()) return
    entries.value = result.items
    page.value = result.meta.currentPage
    pageCount.value = result.meta.lastPage
  } catch (error) {
    if (isCurrent()) toast.error(error instanceof Error ? error.message : t('common.error'))
  } finally {
    if (isCurrent()) loading.value = false
  }
}

const { runLoad } = useRemoteList(page, load)

function resetFilters() {
  actionFilter.value = ''
  targetTypeFilter.value = ''
  targetIdFilter.value = ''
  actorNameFilter.value = ''
  actorEmailFilter.value = ''
  sourceFilter.value = []
  outcomeFilter.value = []
  void runLoad(1)
}
</script>

<template>
  <ListPage :title="t('audit_logs.title')" :loading="loading" action-label="" :show-action="false">
    <DataTable
      :columns="columns"
      :data="entries"
      storage-key="audit-logs-table"
      :empty-message="loading ? t('common.loading') : t('common.no_data')"
      :server-pagination="{ page, pageCount }"
      @search="runLoad(1)"
      @reset="resetFilters"
      @page-change="page = $event"
    >
      <template #filters>
        <DataTableTextFilter
          id="audit-action-filter"
          v-model="actionFilter"
          :label="t('audit_logs.action')"
          :placeholder="t('audit_logs.filter_action')"
        />
        <DataTableTextFilter
          id="audit-target-type-filter"
          v-model="targetTypeFilter"
          :label="t('audit_logs.target_type')"
          :placeholder="t('audit_logs.filter_target_type')"
        />
        <DataTableTextFilter
          id="audit-target-id-filter"
          v-model="targetIdFilter"
          :label="t('audit_logs.target_id')"
          :placeholder="t('audit_logs.filter_target_id')"
        />
        <DataTableTextFilter
          id="audit-actor-name-filter"
          v-model="actorNameFilter"
          :label="t('audit_logs.actor_name')"
          :placeholder="t('audit_logs.filter_actor_name')"
        />
        <DataTableTextFilter
          id="audit-actor-email-filter"
          v-model="actorEmailFilter"
          :label="t('audit_logs.actor_email')"
          :placeholder="t('audit_logs.filter_actor_email')"
        />
        <DataTableFacetFilter
          v-model="outcomeFilter"
          :label="t('audit_logs.outcome')"
          :options="outcomeFilterOptions"
        />
        <DataTableFacetFilter
          v-model="sourceFilter"
          :label="t('audit_logs.origin')"
          :options="sourceFilterOptions"
        />
      </template>
    </DataTable>
    <template #dialogs>
      <Dialog v-model:open="detailsOpen">
        <DialogContent class="max-h-[85vh] max-w-2xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{{ t('audit_logs.details') }}</DialogTitle>
            <DialogDescription v-if="selectedEntry">
              {{ actionLabel(selectedEntry.action) }} ·
              {{ targetTypeLabel(selectedEntry.targetType) }}
              {{ selectedEntry.targetId ? `#${selectedEntry.targetId}` : '' }}
            </DialogDescription>
          </DialogHeader>
          <dl v-if="selectedEntry" class="grid grid-cols-1 gap-x-6 gap-y-3 text-sm sm:grid-cols-2">
            <div>
              <dt class="text-muted-foreground">{{ t('audit_logs.outcome') }}</dt>
              <dd>{{ outcomeLabel(selectedEntry.outcome) }}</dd>
            </div>
            <div>
              <dt class="text-muted-foreground">{{ t('audit_logs.origin') }}</dt>
              <dd>
                {{ sourceLabel(selectedEntry.source) }} ·
                {{ actorTypeLabel(selectedEntry.actorType) }}
              </dd>
            </div>
            <div>
              <dt class="text-muted-foreground">{{ t('audit_logs.request') }}</dt>
              <dd>
                {{ selectedEntry.requestMethod || '-' }} {{ selectedEntry.requestRoute || '-' }}
              </dd>
            </div>
            <div>
              <dt class="text-muted-foreground">{{ t('audit_logs.reason') }}</dt>
              <dd>{{ reasonLabel(selectedEntry.reasonCode) }}</dd>
            </div>
            <div>
              <dt class="text-muted-foreground">{{ t('audit_logs.request_id') }}</dt>
              <dd class="break-all">{{ selectedEntry.requestId || '-' }}</dd>
            </div>
            <div>
              <dt class="text-muted-foreground">{{ t('audit_logs.trace_id') }}</dt>
              <dd class="break-all">{{ selectedEntry.traceId || '-' }}</dd>
            </div>
            <div>
              <dt class="text-muted-foreground">{{ t('audit_logs.source_ip') }}</dt>
              <dd>{{ selectedEntry.ipAddress || '-' }}</dd>
            </div>
            <div>
              <dt class="text-muted-foreground">{{ t('audit_logs.user_agent') }}</dt>
              <dd class="break-words">{{ selectedEntry.userAgent || '-' }}</dd>
            </div>
            <div class="sm:col-span-2">
              <dt class="text-muted-foreground">{{ t('audit_logs.metadata') }}</dt>
              <dd>
                <pre
                  class="mt-1 max-h-64 overflow-auto rounded-md bg-muted p-3 text-xs break-words whitespace-pre-wrap"
                  >{{ metadataJson }}</pre
                >
              </dd>
            </div>
          </dl>
        </DialogContent>
      </Dialog>
    </template>
  </ListPage>
</template>
