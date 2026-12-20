<script setup lang="ts">
import { usePermission } from '@api-starter-kit/api-client/permission'
import { useAuthStore } from '@api-starter-kit/api-client/stores/auth'
import { Badge } from '@api-starter-kit/ui/badge'
import { Button } from '@api-starter-kit/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@api-starter-kit/ui/card'
import DataTable from '@api-starter-kit/ui/common/DataTable.vue'
import FormDialogContent from '@api-starter-kit/ui/common/FormDialogContent.vue'
import FormDialogFooter from '@api-starter-kit/ui/common/FormDialogFooter.vue'
import { Dialog } from '@api-starter-kit/ui/dialog'
import {
  FormControl,
  FormDescription,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from '@api-starter-kit/ui/form'
import { Input } from '@api-starter-kit/ui/input'
import { firstFormError } from '@api-starter-kit/ui/lib/form-validation'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@api-starter-kit/ui/select'
import { Switch } from '@api-starter-kit/ui/switch'
import { ExternalLink, KeyRound, LoaderCircle, RefreshCw } from '@lucide/vue'
import type { ColumnDef } from '@tanstack/vue-table'
import { toTypedSchema } from '@vee-validate/zod'
import { useForm } from 'vee-validate'
import { toast } from 'vue-sonner'
import { z } from 'zod'

import {
  type AgentOpenApiMethod,
  type AgentOpenApiToolConfiguration,
  type AgentToolConfiguration,
  type AgentToolSetting,
  getAgentTools,
  updateAgentTools,
  updateMineruToken,
} from '@/features/agent-config/api'

const { t } = useI18n()
const auth = useAuthStore()
const { can } = usePermission()
const loading = ref(true)
const saving = ref(false)
const tools = ref<AgentToolSetting[]>([])
const openapi = ref<AgentOpenApiToolConfiguration>({
  enabled: false,
  methodModes: {
    GET: 'direct',
    POST: 'confirm',
    PUT: 'confirm',
    PATCH: 'confirm',
    DELETE: 'disabled',
  },
})
const saved = ref('')
const canUpdate = computed(() => can('agent-config:update'))
const mineruSource = ref<AgentToolConfiguration['mineru']['source']>(null)
const mineruMaskedToken = ref<string | null>(null)
const mineruStatusLabel = computed(() =>
  t(mineruSource.value ? 'agent_config.mineru.source_web' : 'agent_config.mineru.source_none')
)
const openApiMethods = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'] as const
const openApiSettingsOpen = ref(false)
const openApiEnableOnSave = ref(false)
const openApiIsEnabling = ref(false)
const openApiDraftModes = ref({ ...openapi.value.methodModes })
const toolSettingsOpen = ref(false)
const toolSettingsCode = ref<AgentToolSetting['code'] | null>(null)
const toolDraftMode = ref<AgentToolSetting['mode']>('direct')
const toolSettingsTool = computed(() =>
  tools.value.find((tool) => tool.code === toolSettingsCode.value)
)
const toolSettingsName = computed(() =>
  toolSettingsCode.value ? t(`agent_config.tool_names.${toolSettingsCode.value}`) : ''
)
const mineruDraftMode = ref<AgentToolSetting['mode']>('direct')
type ToolTableRow = AgentToolSetting & { isOpenApi?: boolean }
const tableTools = computed<ToolTableRow[]>(() => [
  ...tools.value,
  {
    code: 'openapi_operations',
    enabled: openapi.value.enabled,
    mode: 'confirm',
    modeConfigurable: false,
    requiresConfirmation: false,
    isOpenApi: true,
  },
])
const mineruOpen = ref(false)
const mineruForm = useForm({
  initialValues: { token: '' },
  validationSchema: toTypedSchema(
    z.object({
      token: z
        .string()
        .trim()
        .refine(
          (token) => (token ? /^[!-~]{1,1024}$/.test(token) : Boolean(mineruSource.value)),
          t('agent_config.mineru.invalid_token')
        ),
    })
  ),
})
const submitMineru = mineruForm.handleSubmit(
  ({ token }) => saveMineru(token || undefined),
  ({ errors }) => toast.error(firstFormError(errors, t('common.form_check_errors')))
)

const serialize = (items: AgentToolSetting[], openapiSettings: AgentOpenApiToolConfiguration) =>
  JSON.stringify({
    tools: items
      .map(({ code, enabled, mode }) => ({ code, enabled, mode }))
      .sort((a, b) => a.code.localeCompare(b.code)),
    openapi: openapiSettings,
  })

const columns = computed<ColumnDef<ToolTableRow>[]>(() => [
  {
    accessorKey: 'code',
    meta: { label: t('agent_config.tool_name') },
    header: () => t('agent_config.tool_name'),
    cell: ({ row }) => {
      const code = row.original.code
      return h('div', { class: 'min-w-0 max-w-2xl' }, [
        h('div', { class: 'flex items-center gap-2 font-medium' }, [
          t(`agent_config.tool_names.${code}`),
          ...(row.original.code === 'read_pdf_attachment'
            ? [
                h(
                  'span',
                  {
                    class:
                      'inline-flex size-5 items-center justify-center rounded-full bg-muted text-muted-foreground',
                    title: mineruStatusLabel.value,
                    role: 'img',
                    'aria-label': mineruStatusLabel.value,
                  },
                  [h(KeyRound, { class: 'size-3', 'aria-hidden': true })]
                ),
              ]
            : []),
        ]),
        h('div', { class: 'text-xs text-muted-foreground' }, code),
        h(
          'div',
          { class: 'mt-1 max-w-xl whitespace-normal break-words text-xs text-muted-foreground' },
          t(`agent_config.tool_descriptions.${code}`)
        ),
      ])
    },
  },
  {
    id: 'mode',
    meta: { label: t('agent_config.tool_mode') },
    header: () => t('agent_config.tool_mode'),
    cell: ({ row }) => {
      if (row.original.isOpenApi) {
        return h(
          'div',
          { class: 'flex max-w-96 min-w-0 flex-wrap gap-1.5 whitespace-normal' },
          openApiMethods.map((method) => {
            const mode = openapi.value.methodModes[method]
            const label =
              mode === 'direct'
                ? t('agent_config.tool_mode_direct')
                : mode === 'confirm'
                  ? t('agent_config.tool_mode_confirm')
                  : t('agent_config.openapi_method_disabled')
            return h(Badge, { variant: 'outline', class: 'shrink-0' }, () => `${method} · ${label}`)
          })
        )
      }
      const label = t(
        row.original.mode === 'direct'
          ? 'agent_config.tool_mode_direct'
          : 'agent_config.tool_mode_confirm'
      )
      return h(Badge, { variant: 'outline', class: 'shrink-0' }, () => label)
    },
  },
  {
    id: 'enabled',
    meta: { label: t('agent_config.enabled') },
    header: () => t('agent_config.enabled'),
    cell: ({ row }) => {
      const name = t(`agent_config.tool_names.${row.original.code}`)
      return h(Switch, {
        modelValue:
          row.original.enabled &&
          (row.original.code !== 'read_pdf_attachment' || Boolean(mineruSource.value)),
        disabled: !canUpdate.value || saving.value,
        title: t('agent_config.toggle_enabled', { name }),
        'aria-label': t('agent_config.toggle_enabled', { name }),
        'onUpdate:modelValue': (enabled: boolean) => setEnabled(row.original.code, enabled),
      })
    },
  },
])

async function load() {
  loading.value = true
  try {
    const result = await getAgentTools(auth.token)
    applyConfiguration(result)
  } catch (error) {
    toast.error(error instanceof Error ? error.message : t('agent_config.tools_load_failed'))
  } finally {
    loading.value = false
  }
}

function applyConfiguration(result: AgentToolConfiguration) {
  tools.value = result.tools.map((tool) => ({ ...tool }))
  openapi.value = {
    enabled: result.openapi.enabled,
    methodModes: { ...result.openapi.methodModes },
  }
  mineruSource.value = result.mineru.source
  mineruMaskedToken.value = result.mineru.maskedToken
  saved.value = serialize(tools.value, openapi.value)
}

function openMineru() {
  mineruDraftMode.value =
    tools.value.find((tool) => tool.code === 'read_pdf_attachment')?.mode ?? 'direct'
  mineruForm.resetForm()
  mineruOpen.value = true
}

async function saveMineru(value?: string) {
  if (saving.value) return
  const pdfTool = tools.value.find((tool) => tool.code === 'read_pdf_attachment')
  if (!pdfTool) return
  saving.value = true
  try {
    const configuredTools = tools.value.map((tool) =>
      tool.code === 'read_pdf_attachment'
        ? { ...tool, enabled: false, mode: mineruDraftMode.value }
        : tool
    )
    applyConfiguration(await updateAgentTools(auth.token, configuredTools, openapi.value))
    applyConfiguration(await updateMineruToken(auth.token, value, true))
    mineruForm.resetForm()
    mineruOpen.value = false
    toast.success(t('agent_config.tools_saved'))
  } catch (error) {
    toast.error(error instanceof Error ? error.message : t('agent_config.tools_save_failed'))
  } finally {
    saving.value = false
  }
}

watch(mineruOpen, (open) => {
  if (!open) mineruForm.resetForm()
})

function setEnabled(code: string, enabled: boolean) {
  if (saving.value) return
  if (code === 'openapi_operations') {
    setOpenApiEnabled(enabled)
    return
  }
  if (enabled) {
    if (code === 'read_pdf_attachment') openMineru()
    else openToolSettings(code)
    return
  }
  const tool = tools.value.find((item) => item.code === code)
  if (tool) {
    tool.enabled = enabled
    void save()
  }
}

function openToolSettings(code: string) {
  const tool = tools.value.find((item) => item.code === code)
  if (!tool) return
  toolSettingsCode.value = code
  toolDraftMode.value = tool.mode
  toolSettingsOpen.value = true
}

function setToolDraftMode(mode: unknown) {
  if (saving.value) return
  if (mode !== 'direct' && mode !== 'confirm') return
  toolDraftMode.value = mode
}

async function saveToolSettings() {
  if (!canUpdate.value || saving.value || !toolSettingsTool.value) return
  const tool = toolSettingsTool.value
  tool.enabled = true
  tool.mode = toolDraftMode.value
  if (await save()) toolSettingsOpen.value = false
}

function setOpenApiEnabled(enabled: boolean) {
  if (saving.value || !canUpdate.value) return
  if (enabled) {
    openOpenApiSettings(true)
    return
  }
  openapi.value.enabled = false
  void save()
}

function setOpenApiMethodMode(method: AgentOpenApiMethod, mode: unknown) {
  if (saving.value || !canUpdate.value) return
  if (mode === 'disabled' || mode === 'direct' || mode === 'confirm') {
    openApiDraftModes.value[method] = mode
  }
}

function openOpenApiSettings(enableAfterSave: boolean) {
  openApiDraftModes.value = { ...openapi.value.methodModes }
  openApiEnableOnSave.value = enableAfterSave
  openApiIsEnabling.value = enableAfterSave && !openapi.value.enabled
  openApiSettingsOpen.value = true
}

async function saveOpenApiSettings() {
  if (!canUpdate.value || saving.value) return
  openapi.value = {
    enabled: openApiEnableOnSave.value,
    methodModes: { ...openApiDraftModes.value },
  }
  if (await save()) openApiSettingsOpen.value = false
}

async function save(): Promise<boolean> {
  if (saving.value) return false
  const previous = saved.value
  const previousState = JSON.parse(previous) as {
    tools: AgentToolSetting[]
    openapi: AgentOpenApiToolConfiguration
  }
  saving.value = true
  try {
    const result = await updateAgentTools(auth.token, tools.value, openapi.value)
    applyConfiguration(result)
    toast.success(t('agent_config.tools_saved'))
    return true
  } catch (error) {
    if (saved.value === previous) {
      tools.value = previousState.tools
      openapi.value = previousState.openapi
    }
    toast.error(error instanceof Error ? error.message : t('agent_config.tools_save_failed'))
    return false
  } finally {
    saving.value = false
  }
}

onMounted(load)
</script>

<template>
  <Card class="flex min-h-0 flex-1 flex-col">
    <CardHeader class="flex shrink-0 flex-row items-start justify-between gap-4">
      <div class="min-w-0 space-y-1.5">
        <CardTitle class="flex items-center gap-2">{{ t('agent_config.tools_title') }}</CardTitle>
        <CardDescription>{{ t('agent_config.tools_description') }}</CardDescription>
      </div>
      <div class="flex shrink-0 gap-2">
        <Button
          variant="outline"
          size="icon"
          :disabled="loading || saving"
          :title="t('common.refresh')"
          @click="load"
        >
          <LoaderCircle v-if="saving" class="size-4 animate-spin" />
          <RefreshCw v-else class="size-4" />
        </Button>
      </div>
    </CardHeader>
    <CardContent class="flex min-h-0 min-w-0 flex-1 flex-col">
      <p v-if="loading" class="py-8 text-center text-sm text-muted-foreground">
        {{ t('common.loading') }}
      </p>
      <DataTable
        v-else
        :columns="columns"
        :data="tableTools"
        :show-view="false"
        :empty-message="t('agent_config.tools_empty')"
      />
    </CardContent>
  </Card>
  <Dialog v-model:open="toolSettingsOpen">
    <FormDialogContent
      :title="
        t('agent_config.tool_settings_title', {
          name: toolSettingsName,
        })
      "
      :description="t('agent_config.tool_settings_description')"
      class="sm:max-w-lg"
    >
      <div class="min-h-0 min-w-0 flex-initial overflow-y-auto px-6 py-4">
        <div class="space-y-2">
          <label for="agent-tool-mode" class="text-sm font-medium">
            {{ t('agent_config.tool_mode') }}
          </label>
          <Select
            :model-value="toolDraftMode"
            :disabled="!canUpdate || saving"
            :aria-label="
              t('agent_config.set_tool_mode', {
                name: toolSettingsName,
              })
            "
            @update:model-value="setToolDraftMode"
          >
            <SelectTrigger id="agent-tool-mode" class="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="direct">{{ t('agent_config.tool_mode_direct') }}</SelectItem>
              <SelectItem value="confirm">{{ t('agent_config.tool_mode_confirm') }}</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>
      <FormDialogFooter>
        <Button type="button" variant="ghost" :disabled="saving" @click="toolSettingsOpen = false">
          {{ t('common.cancel') }}
        </Button>
        <Button type="button" :disabled="saving" @click="saveToolSettings">
          {{ t('agent_config.tool_enable_save') }}
        </Button>
      </FormDialogFooter>
    </FormDialogContent>
  </Dialog>
  <Dialog v-model:open="openApiSettingsOpen">
    <FormDialogContent
      :title="t('agent_config.openapi_settings_title')"
      :description="t('agent_config.openapi_settings_description')"
      class="h-[31rem] sm:max-w-lg"
    >
      <div class="min-h-0 min-w-0 flex-1 space-y-3 overflow-y-auto px-6 py-4">
        <div v-for="method in openApiMethods" :key="method" class="space-y-2">
          <label :for="`openapi-mode-${method}`" class="text-sm font-medium">{{ method }}</label>
          <Select
            :model-value="openApiDraftModes[method]"
            :disabled="!canUpdate || saving"
            :aria-label="t('agent_config.openapi_method_mode', { method })"
            @update:model-value="(mode) => setOpenApiMethodMode(method, mode)"
          >
            <SelectTrigger :id="`openapi-mode-${method}`" class="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="disabled">{{
                t('agent_config.openapi_method_disabled')
              }}</SelectItem>
              <SelectItem value="direct">{{ t('agent_config.tool_mode_direct') }}</SelectItem>
              <SelectItem value="confirm">{{ t('agent_config.tool_mode_confirm') }}</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>
      <FormDialogFooter>
        <Button
          type="button"
          variant="ghost"
          :disabled="saving"
          @click="openApiSettingsOpen = false"
        >
          {{ t('common.cancel') }}
        </Button>
        <Button type="button" :disabled="saving" @click="saveOpenApiSettings">
          {{
            openApiIsEnabling
              ? t('agent_config.openapi_enable_save')
              : t('agent_config.openapi_save_changes')
          }}
        </Button>
      </FormDialogFooter>
    </FormDialogContent>
  </Dialog>
  <Dialog v-model:open="mineruOpen">
    <FormDialogContent
      :title="t('agent_config.mineru.configure')"
      :description="
        mineruSource ? t('agent_config.mineru.reuse') : t('agent_config.mineru.description')
      "
      class="h-[24rem] sm:max-w-md"
    >
      <form class="flex min-h-0 flex-1 flex-col overflow-hidden" novalidate @submit="submitMineru">
        <div class="min-h-0 min-w-0 flex-1 overflow-x-hidden overflow-y-auto px-6 py-4">
          <div class="mb-5 space-y-2">
            <label for="mineru-tool-mode" class="text-sm font-medium">
              {{ t('agent_config.tool_mode') }}
            </label>
            <Select
              :model-value="mineruDraftMode"
              :disabled="!canUpdate || saving"
              :aria-label="
                t('agent_config.set_tool_mode', {
                  name: t('agent_config.tool_names.read_pdf_attachment'),
                })
              "
              @update:model-value="
                (mode) => {
                  if (mode === 'direct' || mode === 'confirm') mineruDraftMode = mode
                }
              "
            >
              <SelectTrigger id="mineru-tool-mode" class="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="direct">{{ t('agent_config.tool_mode_direct') }}</SelectItem>
                <SelectItem value="confirm">{{ t('agent_config.tool_mode_confirm') }}</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <FormField v-slot="{ componentField }" name="token" :validate-on-blur="false">
            <FormItem>
              <FormLabel>{{ t('agent_config.mineru.token') }}</FormLabel>
              <FormControl>
                <Input
                  v-bind="componentField"
                  type="password"
                  autocomplete="new-password"
                  :placeholder="mineruMaskedToken ?? undefined"
                  :disabled="saving"
                />
              </FormControl>
              <FormDescription>
                <a
                  href="https://mineru.net/apiManage/token"
                  target="_blank"
                  rel="noopener noreferrer"
                  class="inline-flex items-center gap-1 text-primary underline underline-offset-4"
                >
                  {{ t('agent_config.mineru.manage_token') }}
                  <ExternalLink class="size-3" aria-hidden="true" />
                </a>
              </FormDescription>
              <FormMessage />
            </FormItem>
          </FormField>
        </div>
        <FormDialogFooter>
          <Button type="button" variant="ghost" :disabled="saving" @click="mineruOpen = false">
            {{ t('common.cancel') }}
          </Button>
          <Button type="submit" :disabled="saving">
            {{
              mineruForm.values.token?.trim() || !mineruSource
                ? t('agent_config.mineru.save_enable')
                : t('agent_config.mineru.enable')
            }}
          </Button>
        </FormDialogFooter>
      </form>
    </FormDialogContent>
  </Dialog>
</template>
