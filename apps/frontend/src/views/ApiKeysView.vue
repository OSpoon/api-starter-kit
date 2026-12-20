<script setup lang="ts">
import { usePermission } from '@api-starter-kit/api-client/permission'
import { useAuthStore } from '@api-starter-kit/api-client/stores/auth'
import { Badge, badgeToneClass } from '@api-starter-kit/ui/badge'
import { Button } from '@api-starter-kit/ui/button'
import ConfirmDialog from '@api-starter-kit/ui/common/ConfirmDialog.vue'
import DataTable from '@api-starter-kit/ui/common/DataTable.vue'
import DataTableTextFilter from '@api-starter-kit/ui/common/DataTableTextFilter.vue'
import FormDialogContent from '@api-starter-kit/ui/common/FormDialogContent.vue'
import FormDialogFooter from '@api-starter-kit/ui/common/FormDialogFooter.vue'
import ListPage from '@api-starter-kit/ui/common/ListPage.vue'
import { Dialog } from '@api-starter-kit/ui/dialog'
import { useCopyText } from '@api-starter-kit/ui/lib/clipboard'
import { formatDateOnly, formatDateTime } from '@api-starter-kit/ui/lib/format'
import { Check, Copy, Trash2 } from '@lucide/vue'
import type { ColumnDef } from '@tanstack/vue-table'
import { toast } from 'vue-sonner'

import ApiKeyForm from '@/components/workbench/ApiKeyForm.vue'
import { useRemoteList } from '@/composables/useRemoteList'
import type { ApiKeySummary } from '@/features/api-keys/api'
import { createApiKey, listApiKeys, revokeApiKey } from '@/features/api-keys/api'
import { useDelayedDialog } from '@/lib/use-delayed-dialog'

const auth = useAuthStore()
const { copy: copyText } = useCopyText()
const tokenText = ref<HTMLElement | null>(null)
const copiedReset = useTimeoutFn(
  () => {
    copied.value = false
  },
  2000,
  { immediate: false }
)
const { can } = usePermission()
const { t } = useI18n()

const keys = ref<ApiKeySummary[]>([])
const nameFilter = ref('')
const prefixFilter = ref('')
const page = ref(1)
const pageCount = ref(1)
const loading = ref(false)
const {
  open: dialogOpen,
  mounted: dialogMounted,
  show: showDialog,
  close: closeDialog,
  onOpenChange: onDialogOpenChange,
} = useDelayedDialog()
const creating = ref(false)

const {
  open: tokenDialogOpen,
  mounted: tokenDialogMounted,
  show: showTokenDialog,
  close: closeTokenDialog,
  onOpenChange: onTokenDialogOpenChange,
} = useDelayedDialog()
const createdToken = ref('')
const embedSnippet = computed(
  () =>
    `<script async src="https://assistant-web.example.com/widget.js" data-api-key="${createdToken.value}">` +
    '</scr' +
    'ipt>'
)
const copied = ref(false)

const revokeDialogOpen = ref(false)
const pendingRevokeId = ref<number | null>(null)
const pendingRevokeIsRemove = ref(false)
const revoking = ref(false)

const columns = computed<ColumnDef<ApiKeySummary>[]>(() => [
  {
    accessorKey: 'id',
    meta: { label: t('api_keys.id') },
    header: () => t('api_keys.id'),
    cell: ({ row }) =>
      h('code', { class: 'font-mono text-xs text-muted-foreground' }, String(row.original.id)),
  },
  {
    accessorKey: 'name',
    meta: { label: t('api_keys.name') },
    header: () => t('api_keys.name'),
    cell: ({ row }) => h('div', { class: 'font-medium' }, row.original.name),
  },
  {
    id: 'key',
    meta: { label: t('api_keys.key') },
    header: () => t('api_keys.key'),
    cell: ({ row }) => {
      const key = row.original
      const value = key.key ?? `${key.prefix}••••••••`

      return h('div', { class: 'flex min-w-0 items-center gap-1' }, [
        h(
          'code',
          {
            class: 'block max-w-70 truncate font-mono text-xs text-muted-foreground',
            title: value,
          },
          value
        ),
        key.key
          ? h(
              Button,
              {
                variant: 'ghost',
                size: 'icon',
                class: 'shrink-0 text-muted-foreground hover:text-primary',
                title: t('api_keys.copy_success'),
                'aria-label': t('api_keys.copy_success'),
                onClick: () => void copyTokenValue(key.key!),
              },
              () => h(Copy, { class: 'size-4' })
            )
          : null,
      ])
    },
  },
  {
    id: 'status',
    meta: { label: t('api_keys.key_status') },
    header: () => t('api_keys.key_status'),
    cell: ({ row }) => {
      const key = row.original
      return h(
        Badge,
        {
          variant: 'outline',
          class: key.revokedAt ? badgeToneClass('muted') : badgeToneClass('success'),
        },
        () => (key.revokedAt ? t('api_keys.revoked') : t('api_keys.active'))
      )
    },
  },
  {
    accessorKey: 'createdAt',
    meta: { label: t('api_keys.created_at') },
    header: () => t('api_keys.created_at'),
    cell: ({ row }) => formatDateOnly(row.original.createdAt),
  },
  {
    accessorKey: 'lastUsedAt',
    meta: { label: t('api_keys.last_used') },
    header: () => t('api_keys.last_used'),
    cell: ({ row }) => formatDateTime(row.original.lastUsedAt, t('api_keys.never_used')),
  },
  {
    id: 'actions',
    enableHiding: false,
    meta: { label: t('common.actions') },
    header: () => h('div', { class: 'text-right' }, t('common.actions')),
    cell: ({ row }) => {
      const key = row.original
      return h('div', { class: 'flex justify-end gap-1' }, [
        can('api-keys:delete')
          ? h(
              Button,
              {
                variant: 'ghost',
                size: 'icon',
                class: 'text-destructive',
                title: t('common.delete'),
                'aria-label': t('common.delete'),
                onClick: () => requestRevokeKey(key.id, Boolean(key.revokedAt)),
              },
              () => h(Trash2, { class: 'size-4' })
            )
          : null,
      ])
    },
  },
])

async function fetchKeys(nextPage = page.value, isCurrent: () => boolean = () => true) {
  loading.value = true
  try {
    const result = await listApiKeys(auth.token, nextPage, {
      name: nameFilter.value,
      prefix: prefixFilter.value,
    })
    if (!isCurrent()) return
    keys.value = result.items
    page.value = result.meta.currentPage
    pageCount.value = result.meta.lastPage
  } catch (error) {
    if (isCurrent()) {
      toast.error(error instanceof Error ? error.message : t('api_keys.fetch_failed'))
    }
  } finally {
    if (isCurrent()) loading.value = false
  }
}

const { runLoad } = useRemoteList(page, fetchKeys)

function resetFilters() {
  nameFilter.value = ''
  prefixFilter.value = ''
  void runLoad(1)
}

function openCreateDialog() {
  showDialog()
}

async function copyTokenValue(value: string) {
  try {
    await copyText(value)
    toast.success(t('api_keys.copy_success'))
  } catch {
    toast.error(t('api_keys.copy_failed'))
  }
}

async function handleCreateKey(values: { name: string; expiresIn: string }) {
  creating.value = true
  try {
    const apiKey = await createApiKey(auth.token, {
      name: values.name.trim(),
      expiresIn: values.expiresIn,
    })
    createdToken.value = apiKey.key || ''
    closeDialog()
    showTokenDialog()
    await runLoad()
    toast.success(t('api_keys.create_success'))
  } catch (error) {
    toast.error(error instanceof Error ? error.message : t('api_keys.create_failed'))
  } finally {
    creating.value = false
  }
}

function requestRevokeKey(id: number, revoked: boolean) {
  pendingRevokeId.value = id
  pendingRevokeIsRemove.value = revoked
  revokeDialogOpen.value = true
}

async function confirmRevokeKey() {
  if (!pendingRevokeId.value) {
    return
  }

  const id = pendingRevokeId.value
  revoking.value = true

  try {
    const result = await revokeApiKey(auth.token, id)
    revokeDialogOpen.value = false
    pendingRevokeId.value = null

    if ('deleted' in result && result.deleted) {
      const nextPage = keys.value.length <= 1 && page.value > 1 ? page.value - 1 : page.value
      await runLoad(nextPage)
      toast.success(t('api_keys.remove_success'))
    } else {
      await runLoad()
      toast.success(t('api_keys.revoke_success'))
    }
  } catch (error) {
    toast.error(error instanceof Error ? error.message : t('api_keys.revoke_failed'))
  } finally {
    revoking.value = false
  }
}

async function copyToken() {
  try {
    await copyText(createdToken.value, tokenText.value)
    copied.value = true
    copiedReset.stop()
    copiedReset.start()
    toast.success(t('api_keys.copy_success'))
  } catch {
    toast.error(t('api_keys.copy_failed'))
  }
}

async function copyEmbedSnippet() {
  try {
    await copyText(embedSnippet.value)
    toast.success(t('api_keys.snippet_copied'))
  } catch {
    toast.error(t('api_keys.copy_failed'))
  }
}
</script>

<template>
  <ListPage
    :title="t('api_keys.title')"
    :loading="loading"
    :action-label="t('api_keys.generate_new')"
    :show-action="can('api-keys:create')"
    @action="openCreateDialog"
  >
    <DataTable
      :columns="columns"
      :data="keys"
      storage-key="api-keys-table"
      :empty-message="loading ? t('common.loading') : t('api_keys.no_keys')"
      :server-pagination="{ page, pageCount }"
      @search="runLoad(1)"
      @reset="resetFilters"
      @page-change="page = $event"
    >
      <template #filters>
        <DataTableTextFilter
          id="api-key-name-filter"
          v-model="nameFilter"
          :label="t('api_keys.name')"
          :placeholder="t('api_keys.filter_name')"
        />
        <DataTableTextFilter
          id="api-key-prefix-filter"
          v-model="prefixFilter"
          :label="t('api_keys.prefix')"
          :placeholder="t('api_keys.filter_prefix')"
        />
      </template>
    </DataTable>

    <template #dialogs>
      <Dialog v-if="dialogMounted" :open="dialogOpen" @update:open="onDialogOpenChange">
        <FormDialogContent
          :title="t('api_keys.dialog_create_title')"
          :description="t('api_keys.dialog_create_desc')"
          class="overflow-visible sm:max-w-106.25"
        >
          <ApiKeyForm
            class="flex-1 overflow-hidden"
            :open="dialogOpen"
            :creating="creating"
            @success="handleCreateKey"
            @cancel="closeDialog"
          />
        </FormDialogContent>
      </Dialog>

      <Dialog
        v-if="tokenDialogMounted"
        :open="tokenDialogOpen"
        @update:open="onTokenDialogOpenChange"
      >
        <FormDialogContent
          :title="t('api_keys.dialog_token_title')"
          :description="t('api_keys.dialog_token_desc')"
          class="sm:max-w-155"
        >
          <div class="px-6 pb-6">
            <div class="flex items-center gap-2 overflow-x-auto rounded-md border bg-muted p-3">
              <p ref="tokenText" class="shrink-0 font-mono text-sm/snug whitespace-nowrap">
                {{ createdToken }}
              </p>
              <Button size="sm" variant="secondary" class="ml-auto shrink-0" @click="copyToken">
                <Check v-if="copied" class="mr-1 size-4 text-chart-3" />
                <Copy v-else class="mr-1 size-4" />
                {{ copied ? t('api_keys.copied') : t('api_keys.copy') }}
              </Button>
            </div>
            <div class="mt-4 space-y-2">
              <p class="text-sm font-medium">{{ t('api_keys.embed_snippet') }}</p>
              <pre
                class="overflow-x-auto rounded-md border bg-muted p-3 text-xs"
              ><code>{{ embedSnippet }}</code></pre>
              <Button size="sm" variant="secondary" @click="copyEmbedSnippet">
                <Copy class="mr-1 size-4" />
                {{ t('api_keys.copy_snippet') }}
              </Button>
            </div>
          </div>
          <FormDialogFooter class="justify-end">
            <Button @click="closeTokenDialog">{{ t('api_keys.done') }}</Button>
          </FormDialogFooter>
        </FormDialogContent>
      </Dialog>

      <ConfirmDialog
        v-model:open="revokeDialogOpen"
        :title="pendingRevokeIsRemove ? t('api_keys.remove_title') : t('api_keys.revoke_title')"
        :description="
          pendingRevokeIsRemove ? t('api_keys.remove_confirm') : t('api_keys.revoke_confirm')
        "
        :confirm-label="pendingRevokeIsRemove ? t('common.delete') : t('api_keys.revoke')"
        :loading="revoking"
        @confirm="confirmRevokeKey"
      />
    </template>
  </ListPage>
</template>
