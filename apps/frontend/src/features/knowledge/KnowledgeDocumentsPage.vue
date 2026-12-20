<script setup lang="ts">
import { usePermission } from '@api-starter-kit/api-client/permission'
import { useAuthStore } from '@api-starter-kit/api-client/stores/auth'
import { Badge, badgeToneClass } from '@api-starter-kit/ui/badge'
import { Button } from '@api-starter-kit/ui/button'
import ConfirmDialog from '@api-starter-kit/ui/common/ConfirmDialog.vue'
import DataTable from '@api-starter-kit/ui/common/DataTable.vue'
import DataTableTextFilter from '@api-starter-kit/ui/common/DataTableTextFilter.vue'
import ListPage from '@api-starter-kit/ui/common/ListPage.vue'
import { Dialog } from '@api-starter-kit/ui/dialog'
import { formatDateTime } from '@api-starter-kit/ui/lib/format'
import { FilePenLine, RotateCw, Trash2 } from '@lucide/vue'
import type { ColumnDef } from '@tanstack/vue-table'
import { toast } from 'vue-sonner'

import { useRemoteList } from '@/composables/useRemoteList'
import { listSystemRoleCatalog, type SystemRoleOption } from '@/features/access-control/api'
import {
  createKnowledgeDocument,
  deleteKnowledgeDocument,
  type KnowledgeDocument,
  type KnowledgeDocumentInput,
  listKnowledgeDocuments,
  previewKnowledgeMetadata,
  reindexKnowledgeDocument,
  reindexKnowledgeDocuments,
  updateKnowledgeDocument,
} from '@/features/knowledge/api'
import KnowledgeDocumentDialog from '@/features/knowledge/components/KnowledgeDocumentDialog.vue'
import { useDelayedDialog } from '@/lib/use-delayed-dialog'

const auth = useAuthStore()
const { t } = useI18n()
const { can } = usePermission()
const canManage = computed(() => can('knowledge:manage'))
const documentTable = useTemplateRef<{ clearSelection: () => void }>('documentTable')
const documents = ref<KnowledgeDocument[]>([])
const titleFilter = ref('')
const summaryFilter = ref('')
const contentFilter = ref('')
const page = ref(1)
const pageCount = ref(1)
const loading = ref(false)
const saving = ref(false)
const metadataLoading = ref(false)
const metadataSuggestion = ref<Awaited<ReturnType<typeof previewKnowledgeMetadata>> | null>(null)
const roles = ref<SystemRoleOption[]>([])
const rolesLoaded = ref(false)
const rolesLoading = ref(false)
const selectedDocument = ref<KnowledgeDocument | null>(null)
const pendingDelete = ref<KnowledgeDocument | null>(null)
const deleteDialogOpen = ref(false)
const deleting = ref(false)
const pendingReindex = ref<KnowledgeDocument | null>(null)
const reindexDialogOpen = ref(false)
const reindexing = ref(false)
const batchReindexDialogOpen = ref(false)
const batchReindexing = ref(false)
const pendingBatchReindex = ref<KnowledgeDocument[]>([])
const batchReindexCompleted = ref(0)
const mutationBusy = computed(
  () => saving.value || deleting.value || reindexing.value || batchReindexing.value
)
const {
  open: dialogOpen,
  mounted: dialogMounted,
  show: showDialog,
  close: closeDialog,
  onOpenChange: onDialogOpenChange,
} = useDelayedDialog()

const columns = computed<ColumnDef<KnowledgeDocument>[]>(() => [
  {
    accessorKey: 'title',
    meta: { label: t('knowledge.name') },
    header: () => t('knowledge.name'),
    cell: ({ row }) =>
      h(
        'div',
        { class: 'max-w-80 truncate font-medium', title: row.original.title },
        row.original.title
      ),
  },
  {
    id: 'index',
    meta: { label: t('knowledge.index_status') },
    header: () => t('knowledge.index_status'),
    cell: ({ row }) =>
      h(
        Badge,
        {
          variant: 'outline',
          class: badgeToneClass(row.original.chunkCount > 0 ? 'success' : 'warning'),
        },
        () =>
          row.original.chunkCount > 0
            ? t('knowledge.indexed', { count: row.original.chunkCount })
            : t('knowledge.not_indexed')
      ),
  },
  {
    id: 'enabled',
    meta: { label: t('knowledge.status') },
    header: () => t('knowledge.status'),
    cell: ({ row }) =>
      h(
        Badge,
        { variant: 'outline', class: badgeToneClass(row.original.enabled ? 'success' : 'muted') },
        () => t(row.original.enabled ? 'knowledge.enabled' : 'knowledge.disabled')
      ),
  },
  {
    id: 'roles',
    meta: { label: t('knowledge.roles') },
    header: () => t('knowledge.roles'),
    cell: ({ row }) =>
      h(
        'span',
        { class: 'text-sm text-muted-foreground' },
        row.original.roles.map((role) => role.name).join(', ') || t('knowledge.all_readers')
      ),
  },
  {
    accessorKey: 'updatedAt',
    meta: { label: t('knowledge.updated_at') },
    header: () => t('knowledge.updated_at'),
    cell: ({ row }) => formatDateTime(row.original.updatedAt),
  },
  {
    id: 'actions',
    enableHiding: false,
    meta: { label: t('common.actions') },
    header: () => h('div', { class: 'text-right' }, t('common.actions')),
    cell: ({ row }) =>
      h('div', { class: 'flex justify-end gap-1' }, [
        h(
          Button,
          {
            variant: 'ghost',
            size: 'icon',
            title: t('knowledge.reindex'),
            'aria-label': t('knowledge.reindex'),
            disabled: !canManage.value || mutationBusy.value,
            onClick: () => requestReindex(row.original),
          },
          () => h(RotateCw, { class: 'size-4' })
        ),
        h(
          Button,
          {
            variant: 'ghost',
            size: 'icon',
            title: t('common.edit'),
            'aria-label': t('common.edit'),
            disabled: mutationBusy.value,
            onClick: () => openEditDialog(row.original),
          },
          () => h(FilePenLine, { class: 'size-4' })
        ),
        h(
          Button,
          {
            variant: 'ghost',
            size: 'icon',
            class: 'text-destructive',
            title: t('common.delete'),
            'aria-label': t('common.delete'),
            disabled: mutationBusy.value,
            onClick: () => requestDelete(row.original),
          },
          () => h(Trash2, { class: 'size-4' })
        ),
      ]),
  },
])

async function fetchDocuments(nextPage = page.value, isCurrent: () => boolean = () => true) {
  loading.value = true
  try {
    const result = await listKnowledgeDocuments(auth.token, nextPage, {
      title: titleFilter.value,
      summary: summaryFilter.value,
      content: contentFilter.value,
    })
    if (!isCurrent()) return
    documents.value = result.items
    page.value = result.meta.currentPage
    pageCount.value = result.meta.lastPage
  } catch (error) {
    if (isCurrent()) {
      toast.error(error instanceof Error ? error.message : t('knowledge.fetch_failed'))
    }
  } finally {
    if (isCurrent()) loading.value = false
  }
}

const { runLoad } = useRemoteList(page, fetchDocuments)

function resetFilters() {
  titleFilter.value = ''
  summaryFilter.value = ''
  contentFilter.value = ''
  void runLoad(1)
}

async function ensureRolesLoaded() {
  if (rolesLoaded.value) return true
  if (rolesLoading.value) return false
  rolesLoading.value = true
  try {
    roles.value = await listSystemRoleCatalog(auth.token)
    rolesLoaded.value = true
    return true
  } catch (error) {
    toast.error(error instanceof Error ? error.message : t('knowledge.roles_load_failed'))
    return false
  } finally {
    rolesLoading.value = false
  }
}

async function openCreateDialog() {
  if (mutationBusy.value) return
  if (!(await ensureRolesLoaded())) return
  selectedDocument.value = null
  metadataSuggestion.value = null
  showDialog()
}

async function openEditDialog(document: KnowledgeDocument) {
  if (mutationBusy.value) return
  if (!(await ensureRolesLoaded())) return
  selectedDocument.value = document
  metadataSuggestion.value = null
  showDialog()
}

async function previewMetadata(file: File) {
  metadataLoading.value = true
  try {
    metadataSuggestion.value = await previewKnowledgeMetadata(auth.token, file)
  } catch (error) {
    metadataSuggestion.value = null
    toast.warning(error instanceof Error ? error.message : t('knowledge.metadata_failed'))
  } finally {
    metadataLoading.value = false
  }
}

function requestDelete(document: KnowledgeDocument) {
  if (mutationBusy.value) return
  pendingDelete.value = document
  deleteDialogOpen.value = true
}

function requestReindex(document: KnowledgeDocument) {
  if (!canManage.value || mutationBusy.value) return
  pendingReindex.value = document
  reindexDialogOpen.value = true
}

function requestBatchReindex(rows: KnowledgeDocument[]) {
  if (!canManage.value || loading.value || mutationBusy.value || !rows.length) return
  pendingBatchReindex.value = [...rows]
  batchReindexCompleted.value = 0
  batchReindexDialogOpen.value = true
}

function onBatchReindexOpenChange(open: boolean) {
  if (!batchReindexing.value) batchReindexDialogOpen.value = open
}

async function confirmBatchReindex() {
  if (!canManage.value || mutationBusy.value || !pendingBatchReindex.value.length) return
  const targets = [...pendingBatchReindex.value]
  batchReindexing.value = true
  try {
    const result = await reindexKnowledgeDocuments(
      auth.token,
      targets.map((document) => document.id),
      (completed) => (batchReindexCompleted.value = completed)
    )
    batchReindexDialogOpen.value = false
    pendingBatchReindex.value = []
    documentTable.value?.clearSelection()
    if (result.failed.length) {
      const description = result.failed
        .map(({ id, message }) =>
          t('knowledge.batch_reindex_failure_detail', {
            title: targets.find((document) => document.id === id)?.title ?? String(id),
            message: message || t('knowledge.reindex_failed'),
          })
        )
        .join('\n')
      const summary = t('knowledge.batch_reindex_partial', {
        success: result.items.length,
        failed: result.failed.length,
      })
      const options = {
        description,
        duration: 10000,
        classes: { description: 'max-h-48 overflow-y-auto whitespace-pre-line break-words' },
      }
      if (result.items.length) toast.warning(summary, options)
      else toast.error(summary, options)
    } else {
      toast.success(t('knowledge.batch_reindex_success', { count: result.items.length }))
    }
    await runLoad()
  } finally {
    batchReindexing.value = false
  }
}

async function saveDocument(input: KnowledgeDocumentInput) {
  saving.value = true
  try {
    if (selectedDocument.value) {
      await updateKnowledgeDocument(auth.token, selectedDocument.value.id, input)
    } else {
      await createKnowledgeDocument(auth.token, input)
    }
    closeDialog()
    await runLoad()
    toast.success(t('knowledge.save_success'))
  } catch (error) {
    toast.error(error instanceof Error ? error.message : t('knowledge.save_failed'))
  } finally {
    saving.value = false
  }
}

async function confirmDelete() {
  if (!pendingDelete.value) return
  deleting.value = true
  try {
    await deleteKnowledgeDocument(auth.token, pendingDelete.value.id)
    deleteDialogOpen.value = false
    pendingDelete.value = null
    await runLoad(documents.value.length <= 1 && page.value > 1 ? page.value - 1 : page.value)
    toast.success(t('knowledge.delete_success'))
  } catch (error) {
    toast.error(error instanceof Error ? error.message : t('knowledge.delete_failed'))
  } finally {
    deleting.value = false
  }
}

async function confirmReindex() {
  if (!pendingReindex.value) return
  reindexing.value = true
  try {
    await reindexKnowledgeDocument(auth.token, pendingReindex.value.id)
    reindexDialogOpen.value = false
    pendingReindex.value = null
    await runLoad()
    toast.success(t('knowledge.reindex_success'))
  } catch (error) {
    toast.error(error instanceof Error ? error.message : t('knowledge.reindex_failed'))
  } finally {
    reindexing.value = false
  }
}
</script>

<template>
  <ListPage
    :title="t('knowledge.title')"
    :loading="loading || batchReindexing"
    :action-label="t('knowledge.create')"
    :show-action="canManage && !batchReindexing"
    @action="openCreateDialog"
  >
    <DataTable
      ref="documentTable"
      :columns="columns"
      :data="documents"
      storage-key="knowledge-documents-table"
      :empty-message="loading ? t('common.loading') : t('knowledge.empty')"
      :server-pagination="{ page, pageCount }"
      @search="runLoad(1)"
      @reset="resetFilters"
      :selectable="canManage"
      :get-row-id="(document) => String(document.id)"
      :selection-disabled="loading || mutationBusy"
      @page-change="page = $event"
    >
      <template #filters>
        <DataTableTextFilter
          id="knowledge-title-filter"
          v-model="titleFilter"
          :label="t('knowledge.name')"
          :placeholder="t('knowledge.filter_title')"
        />
        <DataTableTextFilter
          id="knowledge-summary-filter"
          v-model="summaryFilter"
          :label="t('knowledge.summary')"
          :placeholder="t('knowledge.filter_summary')"
        />
        <DataTableTextFilter
          id="knowledge-content-filter"
          v-model="contentFilter"
          :label="t('knowledge.content')"
          :placeholder="t('knowledge.filter_content')"
        />
      </template>
      <template #selection-actions="{ rows, disabled }">
        <Button v-if="canManage" size="sm" :disabled="disabled" @click="requestBatchReindex(rows)">
          <RotateCw class="size-4" :class="{ 'animate-spin': batchReindexing }" />
          {{ t('knowledge.batch_reindex') }}
        </Button>
      </template>
    </DataTable>
    <template #dialogs>
      <Dialog v-if="dialogMounted" :open="dialogOpen" @update:open="onDialogOpenChange">
        <KnowledgeDocumentDialog
          v-model:open="dialogOpen"
          :document="selectedDocument"
          :roles="roles"
          :saving="saving"
          :metadata-loading="metadataLoading"
          :metadata-suggestion="metadataSuggestion"
          @save="saveDocument"
          @preview="previewMetadata"
        />
      </Dialog>
      <ConfirmDialog
        v-model:open="deleteDialogOpen"
        :title="t('knowledge.delete_title')"
        :description="t('knowledge.delete_desc', { title: pendingDelete?.title ?? '' })"
        :confirm-label="t('common.delete')"
        :loading="deleting"
        @confirm="confirmDelete"
      />
      <ConfirmDialog
        v-model:open="reindexDialogOpen"
        :title="t('knowledge.reindex_title')"
        :description="t('knowledge.reindex_desc', { title: pendingReindex?.title ?? '' })"
        :confirm-label="t('knowledge.reindex')"
        :loading="reindexing"
        @confirm="confirmReindex"
      />
      <ConfirmDialog
        :open="batchReindexDialogOpen"
        @update:open="onBatchReindexOpenChange"
        :title="t('knowledge.batch_reindex_title')"
        :description="
          batchReindexing
            ? t('knowledge.batch_reindex_progress', {
                completed: batchReindexCompleted,
                total: pendingBatchReindex.length,
              })
            : t('knowledge.batch_reindex_desc', { count: pendingBatchReindex.length })
        "
        :confirm-label="t('knowledge.batch_reindex')"
        :loading="batchReindexing"
        @confirm="confirmBatchReindex"
      />
    </template>
  </ListPage>
</template>
