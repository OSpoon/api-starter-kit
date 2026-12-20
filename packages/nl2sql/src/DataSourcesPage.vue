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
import { formatDateTime } from '@api-starter-kit/ui/lib/format'
import { Switch } from '@api-starter-kit/ui/switch'
import { FileSpreadsheet, Pencil, PlugZap, Trash2 } from '@lucide/vue'
import type { ColumnDef } from '@tanstack/vue-table'
import { computed, h, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { toast } from 'vue-sonner'

import {
  type CreateNl2SqlDataSourceInput,
  createNl2SqlDataSource,
  deleteNl2SqlDataSource,
  listNl2SqlDataSources,
  type Nl2SqlDataSource,
  testNl2SqlDataSource,
  type UpdateNl2SqlDataSourceInput,
  updateNl2SqlDataSource,
} from './api'
import DataSourceFormDialog from './DataSourceFormDialog.vue'
import DataSourceMetadataDialog from './DataSourceMetadataDialog.vue'

const { t } = useI18n()
const auth = useAuthStore()
const { can } = usePermission()

const items = ref<Nl2SqlDataSource[]>([])
const loading = ref(false)
const saving = ref(false)
const deleting = ref(false)
const testingId = ref<number | null>(null)
const togglingId = ref<number | null>(null)

const search = ref('')
const dialectFilter = ref<string[]>([])
const appliedSearch = ref('')
const appliedDialects = ref<string[]>([])

const formOpen = ref(false)
const editing = ref<Nl2SqlDataSource | null>(null)
const deleteTarget = ref<Nl2SqlDataSource | null>(null)
const metadataOpen = ref(false)
const metadataTarget = ref<Nl2SqlDataSource | null>(null)

const dialectOptions = computed(() => [
  { value: 'postgres', label: 'PostgreSQL' },
  { value: 'mysql', label: 'MySQL' },
])

const filteredItems = computed(() => {
  const keyword = appliedSearch.value.trim().toLowerCase()
  const dialects = appliedDialects.value
  return items.value.filter((item) => {
    if (dialects.length > 0 && !dialects.includes(item.dialect)) {
      return false
    }
    if (!keyword) return true
    return (
      item.name.toLowerCase().includes(keyword) ||
      (item.host ?? '').toLowerCase().includes(keyword) ||
      (item.database ?? '').toLowerCase().includes(keyword)
    )
  })
})

function applyFilters() {
  appliedSearch.value = search.value
  appliedDialects.value = [...dialectFilter.value]
}

function resetFilters() {
  search.value = ''
  dialectFilter.value = []
  appliedSearch.value = ''
  appliedDialects.value = []
}

async function loadDataSources() {
  loading.value = true
  try {
    items.value = await listNl2SqlDataSources(auth.token)
  } catch (error) {
    toast.error(error instanceof Error ? error.message : t('nl2sql.fetch_failed'))
  } finally {
    loading.value = false
  }
}

function openCreate() {
  editing.value = null
  formOpen.value = true
}

function openEdit(item: Nl2SqlDataSource) {
  editing.value = item
  formOpen.value = true
}

function openMetadata(item: Nl2SqlDataSource) {
  metadataTarget.value = item
  metadataOpen.value = true
}

async function handleSave(payload: CreateNl2SqlDataSourceInput | UpdateNl2SqlDataSourceInput) {
  saving.value = true
  try {
    if (editing.value) {
      await updateNl2SqlDataSource(auth.token, editing.value.id, payload)
      toast.success(t('nl2sql.updated_success'))
    } else {
      await createNl2SqlDataSource(auth.token, payload as CreateNl2SqlDataSourceInput)
      toast.success(t('nl2sql.created_success'))
    }
    formOpen.value = false
    await loadDataSources()
  } catch (error) {
    toast.error(error instanceof Error ? error.message : t('nl2sql.save_failed'))
  } finally {
    saving.value = false
  }
}

async function handleTest(item: Nl2SqlDataSource) {
  testingId.value = item.id
  try {
    const result = await testNl2SqlDataSource(auth.token, item.id)
    if (result.ok) {
      toast.success(t('nl2sql.test_success', { count: result.tableCount ?? 0 }))
    } else {
      toast.error(result.error || t('nl2sql.test_failed'))
    }
    await loadDataSources()
  } catch (error) {
    toast.error(error instanceof Error ? error.message : t('nl2sql.test_failed'))
  } finally {
    testingId.value = null
  }
}

async function handleToggleStatus(item: Nl2SqlDataSource, enabled: boolean) {
  togglingId.value = item.id
  try {
    const nextStatus = enabled ? 'active' : 'disabled'
    await updateNl2SqlDataSource(auth.token, item.id, { status: nextStatus })
    toast.success(enabled ? t('nl2sql.enabled_success') : t('nl2sql.disabled_success'))
    await loadDataSources()
  } catch (error) {
    toast.error(error instanceof Error ? error.message : t('nl2sql.save_failed'))
  } finally {
    togglingId.value = null
  }
}

async function handleDelete() {
  if (!deleteTarget.value) return
  deleting.value = true
  try {
    await deleteNl2SqlDataSource(auth.token, deleteTarget.value.id)
    deleteTarget.value = null
    toast.success(t('nl2sql.deleted_success'))
    await loadDataSources()
  } catch (error) {
    toast.error(error instanceof Error ? error.message : t('nl2sql.delete_failed'))
  } finally {
    deleting.value = false
  }
}

function formatConnectionSummary(item: Nl2SqlDataSource) {
  const defaultPort = item.dialect === 'mysql' ? 3306 : 5432
  const hostPart =
    item.port && item.port !== defaultPort ? `${item.host ?? ''}:${item.port}` : (item.host ?? '')
  return `${hostPart}/${item.database ?? ''}`
}

function formatConnectionFull(item: Nl2SqlDataSource) {
  const schema =
    item.businessSchema && item.businessSchema !== item.database ? ` (${item.businessSchema})` : ''
  return `${item.host ?? ''}:${item.port ?? ''}/${item.database ?? ''}${schema}`
}

const columns = computed<ColumnDef<Nl2SqlDataSource>[]>(() => [
  {
    accessorKey: 'name',
    header: t('nl2sql.name'),
    meta: { label: t('nl2sql.name') },
    cell: ({ row }) => {
      const item = row.original
      return h('div', { class: 'min-w-0' }, [
        h('div', { class: 'max-w-52 truncate font-medium', title: item.name }, item.name),
        item.tableAllowlist?.length
          ? h(
              'div',
              { class: 'text-xs text-muted-foreground' },
              t('nl2sql.allowlist_count', { count: item.tableAllowlist.length })
            )
          : null,
      ])
    },
  },
  {
    accessorKey: 'dialect',
    header: t('nl2sql.dialect'),
    meta: { label: t('nl2sql.dialect') },
    cell: ({ row }) =>
      h(Badge, { variant: 'outline', class: 'uppercase' }, () => row.original.dialect),
  },
  {
    id: 'connection',
    header: t('nl2sql.connection'),
    meta: { label: t('nl2sql.connection') },
    cell: ({ row }) => {
      const item = row.original
      return h(
        'div',
        {
          class: 'max-w-56 truncate font-mono text-xs text-muted-foreground',
          title: formatConnectionFull(item),
        },
        formatConnectionSummary(item)
      )
    },
  },
  {
    accessorKey: 'status',
    header: t('nl2sql.status'),
    meta: { label: t('nl2sql.status') },
    cell: ({ row }) => {
      const item = row.original
      const tone =
        item.status === 'active' ? 'success' : item.status === 'disabled' ? 'muted' : 'danger'
      const label =
        item.status === 'active'
          ? t('nl2sql.status_active')
          : item.status === 'disabled'
            ? t('nl2sql.status_disabled')
            : t('nl2sql.status_error')
      return h('div', { class: 'min-w-0' }, [
        h(
          Badge,
          {
            variant: 'outline',
            class: badgeToneClass(tone),
          },
          () => label
        ),
        item.lastError
          ? h(
              'div',
              {
                class: 'mt-1 max-w-xs truncate text-xs text-destructive',
                title: item.lastError,
              },
              item.lastError
            )
          : null,
      ])
    },
  },
  {
    accessorKey: 'lastTestedAt',
    header: t('nl2sql.last_tested_at'),
    meta: { label: t('nl2sql.last_tested_at') },
    cell: ({ row }) =>
      h(
        'span',
        { class: 'text-xs text-muted-foreground' },
        formatDateTime(row.original.lastTestedAt)
      ),
  },
  {
    id: 'enabled',
    header: t('nl2sql.enabled'),
    meta: { label: t('nl2sql.enabled') },
    cell: ({ row }) => {
      const item = row.original
      return h(Switch, {
        modelValue: item.status !== 'disabled',
        disabled: !can('nl2sql:manage') || togglingId.value === item.id,
        'aria-label': t('nl2sql.toggle_status', { name: item.name }),
        title: t('nl2sql.toggle_status', { name: item.name }),
        'onUpdate:modelValue': (value: boolean) => void handleToggleStatus(item, value),
      })
    },
  },
  {
    id: 'actions',
    enableHiding: false,
    meta: { label: t('common.actions') },
    header: () => h('div', { class: 'text-right' }, t('common.actions')),
    cell: ({ row }) => {
      const item = row.original
      const canManage = can('nl2sql:manage')
      return h('div', { class: 'flex justify-end gap-1' }, [
        canManage
          ? h(
              Button,
              {
                type: 'button',
                variant: 'ghost',
                size: 'icon',
                disabled: testingId.value === item.id,
                title: t('nl2sql.test_connection'),
                'aria-label': t('nl2sql.test_connection'),
                onClick: () => void handleTest(item),
              },
              () => h(PlugZap, { class: 'size-4', 'aria-hidden': 'true' })
            )
          : null,
        h(
          Button,
          {
            type: 'button',
            variant: 'ghost',
            size: 'icon',
            title: t('nl2sql.metadata_io_title'),
            'aria-label': t('nl2sql.metadata_io_title'),
            onClick: () => openMetadata(item),
          },
          () => h(FileSpreadsheet, { class: 'size-4', 'aria-hidden': 'true' })
        ),
        canManage
          ? h(
              Button,
              {
                type: 'button',
                variant: 'ghost',
                size: 'icon',
                title: t('common.edit'),
                'aria-label': t('common.edit'),
                onClick: () => openEdit(item),
              },
              () => h(Pencil, { class: 'size-4', 'aria-hidden': 'true' })
            )
          : null,
        canManage
          ? h(
              Button,
              {
                type: 'button',
                variant: 'ghost',
                size: 'icon',
                class: 'text-destructive hover:text-destructive',
                title: t('common.delete'),
                'aria-label': t('common.delete'),
                onClick: () => {
                  deleteTarget.value = item
                },
              },
              () => h(Trash2, { class: 'size-4', 'aria-hidden': 'true' })
            )
          : null,
      ])
    },
  },
])

onMounted(() => void loadDataSources())
</script>

<template>
  <ListPage
    :title="t('nl2sql.title')"
    :action-label="t('nl2sql.create_data_source')"
    :show-action="can('nl2sql:manage')"
    :loading="loading"
    @refresh="loadDataSources"
    @action="openCreate"
  >
    <DataTable
      :columns="columns"
      :data="filteredItems"
      storage-key="nl2sql-data-sources-table"
      :empty-message="loading ? t('common.loading') : t('nl2sql.empty')"
      @search="applyFilters"
      @reset="resetFilters"
    >
      <template #filters>
        <DataTableTextFilter
          id="nl2sql-data-source-search"
          v-model="search"
          :label="t('nl2sql.name')"
          :placeholder="t('nl2sql.search_placeholder')"
        />
        <DataTableFacetFilter
          v-model="dialectFilter"
          :label="t('nl2sql.dialect')"
          :options="dialectOptions"
        />
      </template>
    </DataTable>

    <template #dialogs>
      <DataSourceFormDialog
        :open="formOpen"
        :saving="saving"
        :editing="editing"
        @update:open="formOpen = $event"
        @submit="handleSave"
      />

      <DataSourceMetadataDialog
        :open="metadataOpen"
        :data-source="metadataTarget"
        :can-manage="can('nl2sql:manage')"
        @update:open="metadataOpen = $event"
        @imported="loadDataSources"
      />

      <ConfirmDialog
        :open="Boolean(deleteTarget)"
        :title="t('nl2sql.delete_title')"
        :description="t('nl2sql.delete_confirm', { name: deleteTarget?.name ?? '' })"
        :loading="deleting"
        @update:open="
          (open) => {
            if (!open) deleteTarget = null
          }
        "
        @confirm="handleDelete"
      />
    </template>
  </ListPage>
</template>
