<script setup lang="ts">
import { usePermission } from '@api-starter-kit/api-client/permission'
import { useAuthStore } from '@api-starter-kit/api-client/stores/auth'
import { Badge } from '@api-starter-kit/ui/badge'
import { Button } from '@api-starter-kit/ui/button'
import ConfirmDialog from '@api-starter-kit/ui/common/ConfirmDialog.vue'
import DataTable from '@api-starter-kit/ui/common/DataTable.vue'
import DataTableTextFilter from '@api-starter-kit/ui/common/DataTableTextFilter.vue'
import ListPage from '@api-starter-kit/ui/common/ListPage.vue'
import { Label } from '@api-starter-kit/ui/label'
import { formatDateTime } from '@api-starter-kit/ui/lib/format'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@api-starter-kit/ui/select'
import { Pencil, Play, Trash2 } from '@lucide/vue'
import type { ColumnDef } from '@tanstack/vue-table'
import { computed, h, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import { toast } from 'vue-sonner'

import { useRemoteList } from '@/composables/useRemoteList'
import AiWorkflowFormDialog from '@/features/ai-workflows/components/AiWorkflowFormDialog.vue'

import {
  type AiWorkflowItem,
  createAiWorkflow,
  deleteAiWorkflow,
  listAiWorkflows,
  updateAiWorkflow,
} from './api'

const { t } = useI18n()
const router = useRouter()
const auth = useAuthStore()
const { can } = usePermission()

const items = ref<AiWorkflowItem[]>([])
const loading = ref(false)
const createOpen = ref(false)
const creating = ref(false)
const deleting = ref(false)
const deleteTarget = ref<AiWorkflowItem | null>(null)
const searchName = ref('')
const statusFilter = ref<'all' | 'enabled' | 'disabled'>('all')
const page = ref(1)
const perPage = 20
const total = ref(0)

const columns = computed<ColumnDef<AiWorkflowItem>[]>(() => [
  {
    accessorKey: 'name',
    header: t('ai_workflows.name'),
    meta: { label: t('ai_workflows.name') },
  },
  {
    accessorKey: 'code',
    header: t('ai_workflows.code'),
    meta: { label: t('ai_workflows.code') },
  },
  {
    accessorKey: 'status',
    header: t('ai_workflows.status'),
    meta: { label: t('ai_workflows.status') },
    cell: ({ row }) => {
      const enabled = row.original.status === 'enabled'
      return h(
        'button',
        {
          type: 'button',
          disabled: !can('ai-workflows:manage'),
          class: can('ai-workflows:manage') ? 'cursor-pointer' : 'cursor-default',
          onClick: () => handleToggleStatus(row.original),
        },
        [
          h(Badge, { variant: enabled ? 'default' : 'secondary' }, () =>
            enabled ? t('ai_workflows.status_enabled') : t('ai_workflows.status_disabled')
          ),
        ]
      )
    },
  },
  {
    accessorKey: 'version',
    header: t('ai_workflows.version'),
    meta: { label: t('ai_workflows.version') },
    cell: ({ row }) => {
      const pubVer = row.original.publishedVersion ?? row.original.version
      const hasDraft = row.original.hasUnpublishedChanges
      return h('div', { class: 'flex items-center gap-1.5' }, [
        h('span', { class: 'font-mono text-xs' }, `v${pubVer}`),
        hasDraft
          ? h(Badge, { variant: 'outline', class: 'h-4 px-1.5 text-[10px] text-amber-600' }, () =>
              t('ai_workflows.draft_badge')
            )
          : null,
      ])
    },
  },
  {
    id: 'metrics',
    header: t('ai_workflows.metrics'),
    meta: { label: t('ai_workflows.metrics') },
    cell: ({ row }) => {
      const m = row.original.metrics
      if (!m || m.totalRuns === 0) {
        return h(
          'span',
          { class: 'text-xs text-muted-foreground' },
          t('ai_workflows.metrics_empty')
        )
      }
      const avgSec = m.avgDurationMs !== null ? (m.avgDurationMs / 1000).toFixed(1) : '-'
      return h('div', { class: 'flex items-center gap-2 text-xs text-muted-foreground' }, [
        h('span', t('ai_workflows.metrics_runs', { count: m.totalRuns })),
        m.successRate !== null
          ? h('span', t('ai_workflows.metrics_success_rate', { rate: m.successRate }))
          : null,
        h('span', t('ai_workflows.metrics_avg_duration', { seconds: avgSec })),
      ])
    },
  },
  {
    accessorKey: 'updatedAt',
    header: t('ai_workflows.updated_at'),
    meta: { label: t('ai_workflows.updated_at') },
    cell: ({ row }) => formatDateTime(row.original.updatedAt),
  },
  {
    id: 'actions',
    header: () => h('div', { class: 'w-full text-right' }, t('ai_workflows.actions')),
    enableHiding: false,
    meta: { label: t('ai_workflows.actions') },
    cell: ({ row }) =>
      h('div', { class: 'flex items-center justify-end gap-1' }, [
        can('ai-workflows:run')
          ? h(
              Button,
              {
                size: 'sm',
                variant: 'ghost',
                title: t('ai_workflows.run'),
                'aria-label': t('ai_workflows.run'),
                onClick: () => handleRun(row.original),
              },
              () => h(Play, { class: 'size-4' })
            )
          : null,
        h(
          Button,
          {
            size: 'sm',
            variant: 'ghost',
            title: t('ai_workflows.edit_canvas'),
            'aria-label': t('ai_workflows.edit_canvas'),
            onClick: () =>
              router.push({ name: 'ai-workflow-canvas', params: { id: row.original.id } }),
          },
          () => h(Pencil, { class: 'size-4' })
        ),
        can('ai-workflows:manage') && !row.original.isBuiltin
          ? h(
              Button,
              {
                size: 'sm',
                variant: 'ghost',
                title: t('ai_workflows.delete'),
                'aria-label': t('ai_workflows.delete'),
                onClick: () => (deleteTarget.value = row.original),
              },
              () => h(Trash2, { class: 'size-4 text-destructive' })
            )
          : null,
      ]),
  },
])

const { runLoad: loadWorkflows } = useRemoteList(page, async (targetPage, isCurrent) => {
  loading.value = true
  try {
    const res = await listAiWorkflows(auth.token, {
      page: targetPage,
      limit: perPage,
      name: searchName.value,
      status: statusFilter.value === 'all' ? undefined : statusFilter.value,
    })
    if (!isCurrent()) return
    items.value = res.items
    page.value = res.meta.currentPage
    total.value = res.meta.total
  } catch (error) {
    if (!isCurrent()) return
    toast.error(error instanceof Error ? error.message : t('ai_workflows.load_failed'))
  } finally {
    if (isCurrent()) loading.value = false
  }
})

async function handleCreate(values: { code: string; name: string; description: string | null }) {
  creating.value = true
  try {
    const created = await createAiWorkflow(auth.token, {
      code: values.code,
      name: values.name,
      description: values.description,
      graph: {
        nodes: [
          {
            id: 'start-1',
            type: 'start',
            label: t('ai_workflows.canvas.node_start'),
            position: { x: 80, y: 220 },
            data: {},
          },
          {
            id: 'tool-1',
            type: 'tool',
            label: t('ai_workflows.canvas.node_tool'),
            position: { x: 500, y: 220 },
            data: {
              toolName: 'search_knowledge',
              argsTemplate: JSON.stringify({ query: '{{prompt}}', limit: 5 }),
            },
          },
          {
            id: 'llm-1',
            type: 'llm',
            label: t('ai_workflows.canvas.node_llm'),
            position: { x: 920, y: 220 },
            data: {
              prompt:
                '请结合以下参考资料，回答用户问题并输出简明摘要与重点结论：\n\n用户问题：{{prompt}}\n\n参考资料：\n{{lastOutput}}',
              outputKey: 'summary',
            },
          },
          {
            id: 'condition-1',
            type: 'condition',
            label: t('ai_workflows.canvas.node_condition'),
            position: { x: 1340, y: 220 },
            data: {
              expression: 'summary',
            },
          },
          {
            id: 'confirm-1',
            type: 'confirm',
            label: t('ai_workflows.canvas.node_confirm'),
            position: { x: 1760, y: 70 },
            data: {
              prompt: '请确认摘要结果无误后放行输出？',
            },
          },
          {
            id: 'end-1',
            type: 'end',
            label: t('ai_workflows.canvas.node_end'),
            position: { x: 2180, y: 220 },
            data: {
              output: '{{summary}}',
            },
          },
        ],
        edges: [
          { id: 'e-start-tool', source: 'start-1', target: 'tool-1' },
          { id: 'e-tool-llm', source: 'tool-1', target: 'llm-1' },
          { id: 'e-llm-condition', source: 'llm-1', target: 'condition-1' },
          {
            id: 'e-condition-confirm',
            source: 'condition-1',
            sourceHandle: 'true',
            target: 'confirm-1',
          },
          {
            id: 'e-condition-end',
            source: 'condition-1',
            sourceHandle: 'false',
            target: 'end-1',
          },
          { id: 'e-confirm-end', source: 'confirm-1', target: 'end-1' },
        ],
      },
    })
    createOpen.value = false
    toast.success(t('ai_workflows.created_success'))
    await router.push({ name: 'ai-workflow-canvas', params: { id: created.id } })
  } catch (error) {
    toast.error(error instanceof Error ? error.message : t('ai_workflows.action_failed'))
  } finally {
    creating.value = false
  }
}

async function handleToggleStatus(item: AiWorkflowItem) {
  if (!can('ai-workflows:manage')) return
  const nextStatus = item.status === 'enabled' ? 'disabled' : 'enabled'
  try {
    await updateAiWorkflow(auth.token, item.id, { status: nextStatus })
    toast.success(
      nextStatus === 'enabled'
        ? t('ai_workflows.toggled_enabled')
        : t('ai_workflows.toggled_disabled')
    )
    await loadWorkflows(page.value)
  } catch (error) {
    toast.error(error instanceof Error ? error.message : t('ai_workflows.action_failed'))
  }
}

async function handleRun(item: AiWorkflowItem) {
  await router.push({
    name: 'ai-workflow-canvas',
    params: { id: item.id },
    query: { run: '1' },
  })
}

async function handleDelete() {
  if (!deleteTarget.value) return
  deleting.value = true
  try {
    await deleteAiWorkflow(auth.token, deleteTarget.value.id)
    deleteTarget.value = null
    toast.success(t('ai_workflows.deleted_success'))
    await loadWorkflows(1)
  } catch (error) {
    toast.error(error instanceof Error ? error.message : t('ai_workflows.action_failed'))
  } finally {
    deleting.value = false
  }
}
</script>

<template>
  <ListPage
    :title="t('ai_workflows.title')"
    :description="t('ai_workflows.description')"
    :action-label="t('ai_workflows.create')"
    :show-action="can('ai-workflows:manage')"
    :loading="loading"
    @refresh="loadWorkflows(page)"
    @action="createOpen = true"
  >
    <DataTable
      :columns="columns"
      :data="items"
      :loading="loading"
      :empty-text="t('ai_workflows.empty')"
      filters-layout="inline"
      :pagination="{
        page,
        pageSize: perPage,
        total,
        onPageChange: (nextPage: number) => loadWorkflows(nextPage),
      }"
    >
      <template #filters>
        <DataTableTextFilter
          id="ai-workflows-search"
          v-model="searchName"
          :label="t('ai_workflows.name')"
          :placeholder="t('ai_workflows.search_placeholder')"
          @submit="loadWorkflows(1)"
        />
        <div class="grid min-w-0 gap-1.5 text-sm font-normal">
          <Label for="ai-workflows-status-filter" class="font-normal whitespace-nowrap">
            {{ t('ai_workflows.status') }}
          </Label>
          <Select
            :model-value="statusFilter"
            @update:model-value="
              (val) => {
                statusFilter = val as 'all' | 'enabled' | 'disabled'
                loadWorkflows(1)
              }
            "
          >
            <SelectTrigger id="ai-workflows-status-filter" class="h-9 w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">{{ t('ai_workflows.status_all') }}</SelectItem>
              <SelectItem value="enabled">{{ t('ai_workflows.status_enabled') }}</SelectItem>
              <SelectItem value="disabled">{{ t('ai_workflows.status_disabled') }}</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </template>
    </DataTable>

    <AiWorkflowFormDialog v-model:open="createOpen" :saving="creating" @submit="handleCreate" />

    <ConfirmDialog
      :open="Boolean(deleteTarget)"
      :title="t('ai_workflows.delete_title')"
      :description="t('ai_workflows.delete_confirm', { name: deleteTarget?.name ?? '' })"
      :loading="deleting"
      @update:open="(open) => !open && !deleting && (deleteTarget = null)"
      @confirm="handleDelete"
    />
  </ListPage>
</template>
