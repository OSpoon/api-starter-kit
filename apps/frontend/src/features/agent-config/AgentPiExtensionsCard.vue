<script setup lang="ts">
import { usePermission } from '@api-starter-kit/api-client/permission'
import { useAuthStore } from '@api-starter-kit/api-client/stores/auth'
import { Badge, badgeToneClass } from '@api-starter-kit/ui/badge'
import { Button } from '@api-starter-kit/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@api-starter-kit/ui/card'
import ConfirmDialog from '@api-starter-kit/ui/common/ConfirmDialog.vue'
import DataTable from '@api-starter-kit/ui/common/DataTable.vue'
import { FormControl, FormField, FormItem, FormLabel, FormMessage } from '@api-starter-kit/ui/form'
import { Input } from '@api-starter-kit/ui/input'
import { firstFormError } from '@api-starter-kit/ui/lib/form-validation'
import { Download, RefreshCw, SquarePen, Trash2 } from '@lucide/vue'
import type { ColumnDef } from '@tanstack/vue-table'
import { toTypedSchema } from '@vee-validate/zod'
import { useForm } from 'vee-validate'
import { h } from 'vue'
import { toast } from 'vue-sonner'
import { z } from 'zod'

import { useRemoteList } from '@/composables/useRemoteList'
import type { AgentPiExtensionPackage } from '@/features/agent-config/api'
import {
  installAgentPiExtension,
  listAgentPiExtensions,
  removeAgentPiExtension,
} from '@/features/agent-config/api'

const props = defineProps<{ active: boolean }>()
const { t } = useI18n()
const auth = useAuthStore()
const { can } = usePermission()
const items = ref<AgentPiExtensionPackage[]>([])
const page = ref(1)
const pageCount = ref(1)
const pendingInstallSource = ref<string | null>(null)
const pendingDelete = ref<AgentPiExtensionPackage | null>(null)
const installConfirmOpen = ref(false)
const deleteConfirmOpen = ref(false)
const loading = ref(false)
const saving = ref(false)

const sourceSchema = toTypedSchema(
  z.object({
    source: z
      .string()
      .trim()
      .min(1, t('agent_config.extensions_source_required'))
      .regex(
        /^npm:(?:@[^/@]+\/[^/@]+|[^/@]+)@\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/,
        t('agent_config.extensions_source_invalid')
      ),
  })
)
const form = useForm({ validationSchema: sourceSchema, initialValues: { source: '' } })

watch(
  () => props.active,
  (active) => {
    if (!active) form.resetForm({ values: { source: form.values.source } })
  }
)

const { runLoad: load } = useRemoteList(page, async (nextPage, isCurrent) => {
  loading.value = true
  try {
    const result = await listAgentPiExtensions(auth.token, nextPage)
    if (!isCurrent()) return
    items.value = result.items
    page.value = result.meta.currentPage
    pageCount.value = result.meta.lastPage
  } catch (error) {
    if (!isCurrent()) return
    toast.error(error instanceof Error ? error.message : t('agent_config.extensions_load_failed'))
  } finally {
    if (isCurrent()) loading.value = false
  }
})

const requestInstall = form.handleSubmit(
  ({ source }) => {
    pendingInstallSource.value = source
    installConfirmOpen.value = true
  },
  ({ errors }) => toast.error(firstFormError(errors, t('common.form_check_errors')))
)

async function confirmInstall() {
  const packageSource = pendingInstallSource.value
  if (!packageSource) return
  saving.value = true
  try {
    await installAgentPiExtension(auth.token, packageSource)
    pendingInstallSource.value = null
    installConfirmOpen.value = false
    form.resetForm()
    await load(1)
    toast.success(t('agent_config.extensions_installed'))
  } catch (error) {
    toast.error(
      error instanceof Error ? error.message : t('agent_config.extensions_install_failed')
    )
  } finally {
    saving.value = false
  }
}

function beginUpdate(packageItem: AgentPiExtensionPackage) {
  form.setFieldValue('source', packageItem.source)
}

async function confirmDelete() {
  if (!pendingDelete.value) return
  saving.value = true
  try {
    await removeAgentPiExtension(auth.token, pendingDelete.value.source)
    deleteConfirmOpen.value = false
    pendingDelete.value = null
    await load(items.value.length <= 1 && page.value > 1 ? page.value - 1 : page.value)
    toast.success(t('agent_config.extensions_removed'))
  } catch (error) {
    toast.error(error instanceof Error ? error.message : t('agent_config.extensions_remove_failed'))
  } finally {
    saving.value = false
  }
}

const columns = computed<ColumnDef<AgentPiExtensionPackage>[]>(() => [
  {
    accessorKey: 'name',
    meta: { label: t('agent_config.extension_name') },
    header: () => t('agent_config.extension_name'),
    cell: ({ row }) => h('div', { class: 'font-medium' }, row.original.name),
  },
  {
    id: 'version',
    meta: { label: t('agent_config.extension_version') },
    header: () => t('agent_config.extension_version'),
    cell: ({ row }) =>
      h('div', { class: 'font-mono text-xs' }, [
        h('div', row.original.version),
        row.original.installedVersion && row.original.installedVersion !== row.original.version
          ? h(
              'div',
              { class: 'text-muted-foreground' },
              t('agent_config.extension_installed_version', {
                version: row.original.installedVersion,
              })
            )
          : null,
      ]),
  },
  {
    accessorKey: 'source',
    meta: { label: t('agent_config.extension_source') },
    header: () => t('agent_config.extension_source'),
    cell: ({ row }) =>
      h(
        'div',
        {
          class: 'max-w-lg truncate font-mono text-xs text-muted-foreground',
          title: row.original.source,
        },
        row.original.source
      ),
  },
  {
    id: 'status',
    meta: { label: t('agent_config.mcp_health') },
    header: () => t('agent_config.extension_status'),
    cell: ({ row }) =>
      h(
        Badge,
        {
          variant: 'outline',
          class: badgeToneClass(row.original.installed ? 'success' : 'danger'),
        },
        () =>
          row.original.installed
            ? t('agent_config.extension_installed')
            : t('agent_config.extension_missing')
      ),
  },
  {
    id: 'actions',
    enableHiding: false,
    meta: { label: t('common.actions') },
    header: () => h('div', { class: 'text-right' }, t('common.actions')),
    cell: ({ row }) =>
      h('div', { class: 'flex justify-end gap-2' }, [
        h(
          Button,
          {
            variant: 'ghost',
            size: 'icon',
            title: t('agent_config.extension_change_version'),
            'aria-label': t('agent_config.extension_change_version'),
            disabled: !can('agent-config:update') || loading.value || saving.value,
            onClick: () => beginUpdate(row.original),
          },
          () => h(SquarePen, { class: 'size-4' })
        ),
        h(
          Button,
          {
            variant: 'ghost',
            size: 'icon',
            class: 'text-destructive',
            title: t('common.delete'),
            'aria-label': t('agent_config.extension_remove', { name: row.original.name }),
            disabled: !can('agent-config:update') || loading.value || saving.value,
            onClick: () => {
              pendingDelete.value = row.original
              deleteConfirmOpen.value = true
            },
          },
          () => h(Trash2, { class: 'size-4' })
        ),
      ]),
  },
])
</script>

<template>
  <Card class="flex min-h-0 flex-1 flex-col">
    <CardHeader class="flex shrink-0 flex-row items-start justify-between gap-4">
      <div class="min-w-0 space-y-1.5">
        <CardTitle>{{ t('agent_config.extensions_title') }}</CardTitle>
        <CardDescription>
          {{ t('agent_config.extensions_description') }}
          <a
            href="https://pi.dev/packages"
            target="_blank"
            rel="noopener noreferrer"
            class="text-primary underline underline-offset-4 hover:text-primary/80"
          >
            {{ t('agent_config.extensions_catalog_link') }}
          </a>
        </CardDescription>
      </div>
      <Button
        variant="outline"
        size="sm"
        :disabled="loading || saving"
        :aria-label="t('common.refresh')"
        :title="t('common.refresh')"
        @click="load()"
      >
        <RefreshCw class="size-4" :class="{ 'animate-spin': loading }" />
      </Button>
    </CardHeader>
    <CardContent class="flex min-h-0 flex-1 flex-col gap-4">
      <form class="flex flex-wrap items-end gap-2" @submit.prevent="requestInstall">
        <FormField v-slot="{ componentField }" name="source" :validate-on-blur="false">
          <FormItem class="min-w-64 flex-1 space-y-2">
            <FormLabel>{{ t('agent_config.extensions_source_label') }}</FormLabel>
            <FormControl>
              <Input
                v-bind="componentField"
                class="font-mono"
                :placeholder="t('agent_config.extensions_source_placeholder')"
                :disabled="!can('agent-config:update') || loading || saving"
              />
            </FormControl>
            <FormMessage />
          </FormItem>
        </FormField>
        <Button
          type="submit"
          :disabled="
            !can('agent-config:update') || loading || saving || !(form.values.source ?? '').trim()
          "
        >
          <Download class="size-4" />{{ t('agent_config.extensions_install') }}
        </Button>
      </form>
      <DataTable
        :columns="columns"
        :data="items"
        :show-search="false"
        :show-view="false"
        :empty-message="loading ? t('common.loading') : t('agent_config.extensions_empty')"
        :server-pagination="{ page, pageCount }"
        @page-change="load"
      />
    </CardContent>
  </Card>
  <ConfirmDialog
    v-model:open="installConfirmOpen"
    :title="t('agent_config.extensions_install_confirm_title')"
    :description="
      t('agent_config.extensions_install_confirm_description', { source: pendingInstallSource })
    "
    :loading="saving"
    :confirm-label="t('agent_config.extensions_install')"
    @confirm="confirmInstall"
  />
  <ConfirmDialog
    v-model:open="deleteConfirmOpen"
    :title="t('agent_config.extensions_remove_title', { name: pendingDelete?.name })"
    :description="
      t('agent_config.extensions_remove_description', { source: pendingDelete?.source })
    "
    :loading="saving"
    @confirm="confirmDelete"
  />
</template>
