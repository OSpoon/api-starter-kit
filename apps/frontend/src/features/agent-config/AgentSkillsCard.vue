<script setup lang="ts">
import { usePermission } from '@api-starter-kit/api-client/permission'
import { useAuthStore } from '@api-starter-kit/api-client/stores/auth'
import { Button } from '@api-starter-kit/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@api-starter-kit/ui/card'
import ConfirmDialog from '@api-starter-kit/ui/common/ConfirmDialog.vue'
import DataTable from '@api-starter-kit/ui/common/DataTable.vue'
import { FormControl, FormField, FormItem, FormLabel, FormMessage } from '@api-starter-kit/ui/form'
import { Input } from '@api-starter-kit/ui/input'
import { firstFormError } from '@api-starter-kit/ui/lib/form-validation'
import { Switch } from '@api-starter-kit/ui/switch'
import { Download, RefreshCw, Trash2 } from '@lucide/vue'
import type { ColumnDef } from '@tanstack/vue-table'
import { toTypedSchema } from '@vee-validate/zod'
import { useForm } from 'vee-validate'
import { h } from 'vue'
import { toast } from 'vue-sonner'
import { z } from 'zod'

import { useRemoteList } from '@/composables/useRemoteList'

import {
  type AgentSkill,
  installAgentSkills,
  listAgentSkills,
  removeAgentSkill,
  updateAgentSkill,
} from './api'

const props = defineProps<{ active: boolean }>()
const { t } = useI18n()
const auth = useAuthStore()
const { can } = usePermission()
const items = ref<AgentSkill[]>([])
const page = ref(1)
const pageCount = ref(1)
const loading = ref(false)
const installing = ref(false)
const selectedZip = shallowRef<File>()
const changingSkill = ref<string | null>(null)
const pendingDelete = ref<AgentSkill | null>(null)
const deleteOpen = ref(false)

const schema = toTypedSchema(
  z.object({
    source: z.string().trim().min(1, t('agent_config.skills_source_required')),
  })
)
const form = useForm({ validationSchema: schema, initialValues: { source: '' } })

watch(
  () => props.active,
  (active) => {
    if (!active) form.resetForm({ values: { source: form.values.source } })
  }
)

const { runLoad: load } = useRemoteList(page, async (nextPage, isCurrent) => {
  loading.value = true
  try {
    const result = await listAgentSkills(auth.token, nextPage)
    if (!isCurrent()) return
    items.value = result.items
    page.value = result.meta.currentPage
    pageCount.value = result.meta.lastPage
  } catch (error) {
    if (!isCurrent()) return
    toast.error(error instanceof Error ? error.message : t('agent_config.skills_load_failed'))
  } finally {
    if (isCurrent()) loading.value = false
  }
})

async function install(source: string | File) {
  installing.value = true
  try {
    const result = await installAgentSkills(auth.token, source)
    selectedZip.value = undefined
    form.resetForm({ values: { source: '' } })
    await load(1)
    toast.success(
      result.installed.length
        ? t('agent_config.skills_installed', { count: result.installed.length })
        : t('agent_config.skills_install_complete')
    )
  } catch (error) {
    toast.error(error instanceof Error ? error.message : t('agent_config.skills_install_failed'))
  } finally {
    installing.value = false
  }
}

const submit = form.handleSubmit(
  ({ source }) => install(selectedZip.value ?? source),
  ({ errors }) => toast.error(firstFormError(errors, t('common.form_check_errors')))
)

const zipInput = useTemplateRef<HTMLInputElement>('zipInput')

function selectZip(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file || !can('agent-config:update') || installing.value) return
  selectedZip.value = file
  form.setFieldValue('source', file.name)
}

async function toggleSkill(skill: AgentSkill, enabled: boolean) {
  changingSkill.value = skill.code
  try {
    const updated = await updateAgentSkill(auth.token, skill.code, enabled)
    items.value = items.value.map((item) => (item.code === skill.code ? updated : item))
    toast.success(t('agent_config.enabled_updated'))
  } catch (error) {
    toast.error(error instanceof Error ? error.message : t('agent_config.skills_update_failed'))
  } finally {
    changingSkill.value = null
  }
}

async function confirmDelete() {
  if (!pendingDelete.value) return
  changingSkill.value = pendingDelete.value.code
  try {
    await removeAgentSkill(auth.token, pendingDelete.value.code)
    deleteOpen.value = false
    pendingDelete.value = null
    await load(items.value.length <= 1 && page.value > 1 ? page.value - 1 : page.value)
    toast.success(t('agent_config.skills_removed'))
  } catch (error) {
    toast.error(error instanceof Error ? error.message : t('agent_config.skills_remove_failed'))
  } finally {
    changingSkill.value = null
  }
}

const columns = computed<ColumnDef<AgentSkill>[]>(() => [
  {
    accessorKey: 'name',
    meta: { label: t('agent_config.skill_name') },
    header: () => t('agent_config.skill_name'),
    cell: ({ row }) =>
      h(
        'div',
        { class: 'max-w-48 truncate font-medium', title: row.original.name },
        row.original.name
      ),
  },
  {
    accessorKey: 'description',
    meta: { label: t('agent_config.skill_description') },
    header: () => t('agent_config.skill_description'),
    cell: ({ row }) =>
      h(
        'div',
        {
          class: 'max-w-lg truncate text-sm text-muted-foreground',
          title: row.original.description,
        },
        row.original.description
      ),
  },
  {
    accessorKey: 'code',
    meta: { label: t('agent_config.skill_code') },
    header: () => t('agent_config.skill_code'),
    cell: ({ row }) => h('code', { class: 'text-xs' }, row.original.code),
  },
  {
    id: 'enabled',
    meta: { label: t('agent_config.enabled') },
    header: () => t('agent_config.enabled'),
    cell: ({ row }) =>
      h(Switch, {
        modelValue: row.original.enabled,
        'aria-label': t('agent_config.toggle_enabled', { name: row.original.name }),
        title: t('agent_config.toggle_enabled', { name: row.original.name }),
        disabled:
          !can('agent-config:update') ||
          loading.value ||
          installing.value ||
          changingSkill.value !== null,
        'onUpdate:modelValue': (enabled: boolean) => void toggleSkill(row.original, enabled),
      }),
  },
  {
    id: 'actions',
    enableHiding: false,
    meta: { label: t('common.actions') },
    header: () => h('div', { class: 'text-right' }, t('common.actions')),
    cell: ({ row }) =>
      h('div', { class: 'flex justify-end' }, [
        h(
          Button,
          {
            variant: 'ghost',
            size: 'icon',
            class: 'text-destructive',
            title: t('common.delete'),
            'aria-label': t('agent_config.remove_skill', { name: row.original.name }),
            disabled:
              !can('agent-config:update') ||
              loading.value ||
              installing.value ||
              changingSkill.value !== null,
            onClick: () => {
              pendingDelete.value = row.original
              deleteOpen.value = true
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
        <CardTitle>{{ t('agent_config.skills_title') }}</CardTitle>
        <CardDescription>
          {{ t('agent_config.skills_description') }}
          <a
            href="https://github.com/OSpoon/starter-skills"
            target="_blank"
            rel="noopener noreferrer"
            class="text-primary underline underline-offset-4 hover:text-primary/80"
          >
            {{ t('agent_config.skills_template_link') }}
          </a>
        </CardDescription>
      </div>
      <Button
        variant="outline"
        size="sm"
        :disabled="loading || installing"
        :aria-label="t('common.refresh')"
        :title="t('common.refresh')"
        @click="load()"
      >
        <RefreshCw class="size-4" :class="{ 'animate-spin': loading }" />
      </Button>
    </CardHeader>
    <CardContent class="flex min-h-0 flex-1 flex-col gap-6">
      <form
        class="grid shrink-0 items-start gap-3 md:grid-cols-[minmax(0,1fr)_auto]"
        @submit.prevent="submit"
      >
        <FormField v-slot="{ componentField }" name="source" :validate-on-blur="false">
          <FormItem>
            <FormLabel>{{ t('agent_config.skills_source') }}</FormLabel>
            <div class="flex gap-2">
              <FormControl>
                <Input
                  v-bind="componentField"
                  :disabled="!can('agent-config:update') || installing"
                  :placeholder="t('agent_config.skills_source_placeholder')"
                  @input="selectedZip = undefined"
                />
              </FormControl>
              <input
                ref="zipInput"
                type="file"
                accept=".zip,application/zip"
                hidden
                @change="selectZip"
              />
              <Button
                v-if="can('agent-config:update')"
                type="button"
                variant="outline"
                :disabled="installing || loading"
                @click="zipInput?.click()"
              >
                {{ t('agent_config.select_skill_zip') }}
              </Button>
            </div>
            <FormMessage />
          </FormItem>
        </FormField>
        <Button
          type="submit"
          class="md:mt-5.5"
          :disabled="
            !can('agent-config:update') ||
            installing ||
            loading ||
            (!selectedZip && !(form.values.source ?? '').trim())
          "
        >
          <RefreshCw v-if="installing" class="size-4 animate-spin" />
          <Download v-else class="size-4" />
          {{ t(selectedZip ? 'agent_config.upload_skill_zip' : 'agent_config.install_skill') }}
        </Button>
      </form>
      <DataTable
        class="skills-data-table min-h-0 flex-1"
        :columns="columns"
        :data="items"
        :show-view="false"
        :empty-message="loading ? t('common.loading') : t('agent_config.skills_empty')"
        :server-pagination="{ page, pageCount }"
        @page-change="load"
      />
    </CardContent>
  </Card>
  <ConfirmDialog
    v-model:open="deleteOpen"
    :title="t('agent_config.remove_skill_title')"
    :description="t('agent_config.remove_skill_description', { name: pendingDelete?.name ?? '' })"
    :loading="changingSkill !== null"
    @confirm="confirmDelete"
  />
</template>

<style scoped>
.skills-data-table :deep([data-slot='table']) {
  table-layout: fixed;
  width: max-content;
  min-width: 100%;
}

.skills-data-table :deep([data-slot='table'] th:nth-child(1)),
.skills-data-table :deep([data-slot='table'] td:nth-child(1)) {
  width: 14rem;
}

.skills-data-table :deep([data-slot='table'] th:nth-child(2)),
.skills-data-table :deep([data-slot='table'] td:nth-child(2)) {
  width: 24rem;
  max-width: 24rem;
}

.skills-data-table :deep([data-slot='table'] th:nth-child(3)),
.skills-data-table :deep([data-slot='table'] td:nth-child(3)) {
  width: 13rem;
}

.skills-data-table :deep([data-slot='table'] th:nth-child(4)),
.skills-data-table :deep([data-slot='table'] td:nth-child(4)) {
  width: 7rem;
}

.skills-data-table :deep([data-slot='table'] th:nth-child(5)),
.skills-data-table :deep([data-slot='table'] td:nth-child(5)) {
  width: 5rem;
}
</style>
