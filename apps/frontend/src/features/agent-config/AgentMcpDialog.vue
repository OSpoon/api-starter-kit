<script setup lang="ts">
import { Eye, EyeOff, Plus, Trash2 } from '@lucide/vue'
import { toTypedSchema } from '@vee-validate/zod'
import { useFieldArray, useForm } from 'vee-validate'
import { toast } from 'vue-sonner'
import { z } from 'zod'

import FormDialogContent from '@/components/common/FormDialogContent.vue'
import FormDialogFooter from '@/components/common/FormDialogFooter.vue'
import { Button } from '@/components/ui/button'
import { Dialog } from '@/components/ui/dialog'
import { FormControl, FormField, FormItem, FormLabel, FormMessage } from '@/components/ui/form'
import { Input } from '@/components/ui/input'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import type { AgentMcpConfigurationDocument } from '@/features/agent-config/api'
import { firstFormError } from '@/lib/form-validation'

type Transport = 'stdio' | 'http'
type KeyValue = { name: string; value: string }
type McpFormValues = {
  quickInput: string
  type: Transport
  name: string
  command: string
  url: string
  args: { value: string }[]
  env: KeyValue[]
  headers: KeyValue[]
}

const props = defineProps<{
  open: boolean
  configuration: AgentMcpConfigurationDocument
  serverName: string | null
  environmentConfigured: boolean
  headersConfigured: boolean
  saving: boolean
}>()
const emit = defineEmits<{
  'update:open': [value: boolean]
  save: [configuration: AgentMcpConfigurationDocument]
}>()
const { t } = useI18n()
const visibleSecrets = ref(new Set<string>())
const clearEnvironment = ref(false)
const clearHeaders = ref(false)
const serverExtras = ref<Record<string, unknown>>({})

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function keyValueRows(value: unknown): KeyValue[] {
  return isRecord(value)
    ? Object.entries(value).map(([name, secret]) => ({
        name,
        value: typeof secret === 'string' ? secret : '',
      }))
    : []
}

function createSchema() {
  return z
    .object({
      quickInput: z.string(),
      type: z.enum(['stdio', 'http']),
      name: z
        .string()
        .trim()
        .min(1, t('agent_config.mcp_validation_name'))
        .refine((value) => !/[\\/\0]/.test(value), t('agent_config.mcp_validation_name')),
      command: z.string().trim(),
      url: z.string().trim(),
      args: z.array(z.object({ value: z.string() })),
      env: z.array(z.object({ name: z.string(), value: z.string() })),
      headers: z.array(z.object({ name: z.string(), value: z.string() })),
    })
    .superRefine((values, context) => {
      if (values.name in props.configuration.mcpServers && values.name !== props.serverName) {
        context.addIssue({
          code: 'custom',
          path: ['name'],
          message: t('agent_config.mcp_name_conflict'),
        })
      }
      if (
        props.serverName &&
        values.name !== props.serverName &&
        (props.environmentConfigured || props.headersConfigured)
      ) {
        context.addIssue({
          code: 'custom',
          path: ['name'],
          message: t('agent_config.mcp_name_change_with_secrets'),
        })
      }

      if (values.type === 'stdio') {
        if (!/^(?:\/.+|[A-Za-z0-9][A-Za-z0-9._+-]*)$/.test(values.command)) {
          context.addIssue({
            code: 'custom',
            path: ['command'],
            message: t('agent_config.mcp_validation_command'),
          })
        }
        const seen = new Set<string>()
        values.env.forEach(({ name, value }, index) => {
          const key = name.trim()
          if (!key && !value) return
          if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(key)) {
            context.addIssue({
              code: 'custom',
              path: ['env', index, 'name'],
              message: t('agent_config.mcp_validation_environment_name'),
            })
          } else if (seen.has(key)) {
            context.addIssue({
              code: 'custom',
              path: ['env', index, 'name'],
              message: t('agent_config.mcp_validation_duplicate_key'),
            })
          }
          if (value.includes('\0')) {
            context.addIssue({
              code: 'custom',
              path: ['env', index, 'value'],
              message: t('agent_config.mcp_validation_value'),
            })
          }
          seen.add(key)
        })
        values.args.forEach(({ value }, index) => {
          if (value.includes('\0')) {
            context.addIssue({
              code: 'custom',
              path: ['args', index, 'value'],
              message: t('agent_config.mcp_validation_value'),
            })
          }
        })
      } else {
        let validUrl = false
        try {
          const parsed = new URL(values.url)
          validUrl =
            ['http:', 'https:'].includes(parsed.protocol) &&
            Boolean(parsed.hostname) &&
            !parsed.username &&
            !parsed.password &&
            !parsed.hash &&
            !values.url.includes('#')
        } catch {
          validUrl = false
        }
        if (!validUrl) {
          context.addIssue({
            code: 'custom',
            path: ['url'],
            message: t('agent_config.mcp_validation_url'),
          })
        }
        const seen = new Set<string>()
        values.headers.forEach(({ name, value }, index) => {
          const key = name.trim()
          if (!key && !value) return
          if (!/^[!#$%&'*+.^_`|~0-9A-Za-z-]+$/.test(key)) {
            context.addIssue({
              code: 'custom',
              path: ['headers', index, 'name'],
              message: t('agent_config.mcp_validation_header_name'),
            })
          } else if (seen.has(key.toLowerCase())) {
            context.addIssue({
              code: 'custom',
              path: ['headers', index, 'name'],
              message: t('agent_config.mcp_validation_duplicate_key'),
            })
          }
          if (/[\r\n\0]/.test(value)) {
            context.addIssue({
              code: 'custom',
              path: ['headers', index, 'value'],
              message: t('agent_config.mcp_validation_value'),
            })
          }
          seen.add(key.toLowerCase())
        })
      }
    })
}

const form = useForm<McpFormValues>({
  validationSchema: computed(() => toTypedSchema(createSchema())),
  initialValues: {
    quickInput: '',
    type: 'stdio',
    name: '',
    command: '',
    url: '',
    args: [],
    env: [],
    headers: [{ name: '', value: '' }],
  },
})
const args = useFieldArray<{ value: string }>('args')
const environment = useFieldArray<KeyValue>('env')
const headers = useFieldArray<KeyValue>('headers')
const argumentFields = computed(() => args.fields.value)
const environmentFields = computed(() => environment.fields.value)
const headerFields = computed(() => headers.fields.value)
const secretKind = computed(() => (form.values.type === 'stdio' ? 'env' : 'headers'))
const transportLocked = computed(() => {
  if (!props.serverName) return false
  const current = props.configuration.mcpServers[props.serverName]
  const isHttp = Boolean(
    current && (current.type === 'http' || current.type === 'streamable-http' || 'url' in current)
  )
  return isHttp ? props.headersConfigured : props.environmentConfigured
})
const nameLocked = computed(() =>
  Boolean(props.serverName && (props.environmentConfigured || props.headersConfigured))
)

function configValues(configuration: AgentMcpConfigurationDocument, name: string | null) {
  const current = name ? configuration.mcpServers[name] : undefined
  const isHttp = Boolean(
    current && (current.type === 'http' || current.type === 'streamable-http' || 'url' in current)
  )
  const record = (current ?? {}) as Record<string, unknown>
  const currentArgs = Array.isArray(record.args)
    ? record.args.filter((value): value is string => typeof value === 'string')
    : []
  const currentEnvironment = record.env ?? record.environment
  const currentHeaders = record.headers
  return {
    quickInput: '',
    type: isHttp ? ('http' as const) : ('stdio' as const),
    name: name ?? '',
    command: typeof record.command === 'string' ? record.command : '',
    url: typeof record.url === 'string' ? record.url : '',
    args: currentArgs.map((value) => ({ value })),
    env: keyValueRows(currentEnvironment),
    headers: [...keyValueRows(currentHeaders), { name: '', value: '' }],
  }
}

watch(
  () => [props.open, props.configuration, props.serverName] as const,
  ([open, configuration, serverName]) => {
    if (!open) {
      form.resetForm({ values: configValues({ mcpServers: {} }, null) })
      visibleSecrets.value = new Set()
      clearEnvironment.value = false
      clearHeaders.value = false
      serverExtras.value = {}
      return
    }
    form.resetForm({ values: configValues(configuration, serverName) })
    visibleSecrets.value = new Set()
    clearEnvironment.value = false
    clearHeaders.value = false
    serverExtras.value = {}
  }
)

function parseServerInput(
  input: string
): { name?: string; configuration: Record<string, unknown>; error?: 'multiple' } | null {
  const value = input.trim()
  if (!value) return null
  if (/^https?:\/\//i.test(value)) return { configuration: { type: 'http', url: value } }

  if (value.startsWith('{')) {
    let parsed: unknown
    try {
      parsed = JSON.parse(value)
    } catch {
      return null
    }
    if (!isRecord(parsed)) return null
    if (isRecord(parsed.mcpServers)) {
      const entries = Object.entries(parsed.mcpServers)
      if (entries.length !== 1 || !isRecord(entries[0]?.[1])) {
        return { configuration: {}, error: 'multiple' }
      }
      return { name: entries[0]![0], configuration: entries[0]![1] }
    }
    if ('command' in parsed || 'url' in parsed) return { configuration: parsed }
    const entries = Object.entries(parsed)
    if (entries.length === 1 && isRecord(entries[0]?.[1])) {
      return { name: entries[0]![0], configuration: entries[0]![1] }
    }
    return null
  }

  // shortcut: pasted commands split on whitespace; use argument rows for values containing spaces.
  const [command, ...commandArgs] = value.split(/\s+/)
  return command ? { configuration: { type: 'stdio', command, args: commandArgs } } : null
}

function applyServerInput(value = form.values.quickInput) {
  const parsed = parseServerInput(value)
  if (parsed?.error === 'multiple') {
    toast.error(t('agent_config.mcp_quick_input_single_server'))
    return
  }
  if (!parsed) {
    if (value.trim().startsWith('{')) toast.error(t('agent_config.mcp_quick_input_invalid'))
    return
  }
  const config = parsed.configuration
  const isHttp = config.type === 'http' || config.type === 'streamable-http' || 'url' in config
  if (transportLocked.value && isHttp !== (form.values.type === 'http')) {
    toast.error(t('agent_config.mcp_transport_locked_hint'))
    return
  }
  serverExtras.value = { ...config }
  for (const key of ['type', 'name', 'command', 'args', 'url', 'env', 'environment', 'headers']) {
    delete serverExtras.value[key]
  }
  form.setFieldValue('type', isHttp ? 'http' : 'stdio')
  const name = parsed.name ?? (typeof config.name === 'string' ? config.name : undefined)
  if (name && !nameLocked.value) form.setFieldValue('name', name)
  form.setFieldValue('command', typeof config.command === 'string' ? config.command : '')
  form.setFieldValue('url', typeof config.url === 'string' ? config.url : '')
  form.setFieldValue(
    'args',
    Array.isArray(config.args)
      ? config.args
          .filter((item): item is string => typeof item === 'string')
          .map((item) => ({ value: item }))
      : []
  )
  const nextEnvironment = config.env ?? config.environment
  form.setFieldValue('env', keyValueRows(nextEnvironment))
  form.setFieldValue('headers', [...keyValueRows(config.headers), { name: '', value: '' }])
  clearEnvironment.value = isRecord(nextEnvironment) && Object.keys(nextEnvironment).length === 0
  clearHeaders.value = isRecord(config.headers) && Object.keys(config.headers).length === 0
  form.setFieldValue('quickInput', '')
}

function handlePaste(event: ClipboardEvent) {
  const value = event.clipboardData?.getData('text')
  if (!value) return
  event.preventDefault()
  form.setFieldValue('quickInput', value)
  applyServerInput(value)
}

function toggleSecret(key: string) {
  const next = new Set(visibleSecrets.value)
  if (next.has(key)) next.delete(key)
  else next.add(key)
  visibleSecrets.value = next
}

function toggleClearSecrets() {
  if (secretKind.value === 'env') {
    clearEnvironment.value = !clearEnvironment.value
    if (clearEnvironment.value) form.setFieldValue('env', [])
  } else {
    clearHeaders.value = !clearHeaders.value
    if (clearHeaders.value) form.setFieldValue('headers', [{ name: '', value: '' }])
  }
}

function addEnvironment() {
  environment.push({ name: '', value: '' })
  clearEnvironment.value = false
}

function addHeader() {
  headers.push({ name: '', value: '' })
  clearHeaders.value = false
}

function secretRecord(rows: KeyValue[]) {
  return Object.fromEntries(
    rows.filter((row) => row.name.trim()).map((row) => [row.name.trim(), row.value])
  )
}

function submitInvalid({ errors }: { errors: Record<string, string | undefined> }) {
  toast.error(firstFormError(errors, t('common.form_check_errors')))
}

const submit = form.handleSubmit((values) => {
  const entries = { ...props.configuration.mcpServers }
  if (props.serverName) delete entries[props.serverName]
  const old = props.serverName ? props.configuration.mcpServers[props.serverName] : undefined
  const entry: Record<string, unknown> = { ...(old ?? {}), ...serverExtras.value }

  if (values.type === 'stdio') {
    for (const key of ['url', 'headers', 'openGetStream', 'reconnect']) delete entry[key]
    entry.type = 'stdio'
    entry.command = values.command.trim()
    entry.args = values.args.map(({ value }) => value).filter((value) => value.trim())
    const secretValues = secretRecord(values.env)
    if (clearEnvironment.value) entry.env = {}
    else if (Object.keys(secretValues).length) entry.env = secretValues
    else if (props.environmentConfigured && old?.type === 'stdio') delete entry.env
    else if (!props.serverName) delete entry.env
  } else {
    for (const key of [
      'command',
      'args',
      'cwd',
      'env',
      'environment',
      'inheritEnv',
      'stderr',
      'maxStderrBytes',
      'closeTimeoutMs',
    ]) {
      delete entry[key]
    }
    entry.type = 'http'
    entry.url = values.url.trim()
    const secretValues = secretRecord(values.headers)
    if (clearHeaders.value) entry.headers = {}
    else if (Object.keys(secretValues).length) entry.headers = secretValues
    else if (props.headersConfigured && (old?.type === 'http' || old?.type === 'streamable-http')) {
      delete entry.headers
    } else if (!props.serverName) delete entry.headers
  }

  entries[values.name.trim()] = entry as AgentMcpConfigurationDocument['mcpServers'][string]
  emit('save', { mcpServers: entries })
}, submitInvalid)
</script>

<template>
  <Dialog :open="open" @update:open="emit('update:open', $event)">
    <FormDialogContent
      :title="t(serverName ? 'agent_config.mcp_edit_server' : 'agent_config.mcp_add_server')"
      class="max-h-[85vh] sm:max-w-xl"
    >
      <form
        class="flex min-h-0 flex-1 flex-col overflow-hidden"
        novalidate
        @submit.prevent="submit"
      >
        <div class="min-h-0 min-w-0 flex-1 overflow-x-hidden overflow-y-auto">
          <fieldset :disabled="saving" class="m-0 min-w-0 space-y-5 border-0 px-6 py-4">
            <FormField v-slot="{ componentField }" name="quickInput" :validate-on-blur="false">
              <FormItem>
                <FormLabel>{{ t('agent_config.mcp_quick_input') }}</FormLabel>
                <FormControl>
                  <Input
                    v-bind="componentField"
                    autocomplete="off"
                    :placeholder="t('agent_config.mcp_quick_input_placeholder')"
                    @paste="handlePaste"
                    @blur="applyServerInput()"
                  />
                </FormControl>
                <p class="text-sm text-muted-foreground">
                  {{ t('agent_config.mcp_quick_input_hint') }}
                </p>
                <FormMessage />
              </FormItem>
            </FormField>

            <div class="space-y-4">
              <FormField v-slot="{ componentField }" name="type" :validate-on-blur="false">
                <FormItem>
                  <FormLabel>{{ t('agent_config.mcp_server_type') }}</FormLabel>
                  <Select v-bind="componentField" :disabled="transportLocked">
                    <FormControl>
                      <SelectTrigger class="w-full">
                        <SelectValue />
                      </SelectTrigger>
                    </FormControl>
                    <SelectContent>
                      <SelectItem value="stdio">{{ t('agent_config.mcp_type_stdio') }}</SelectItem>
                      <SelectItem value="http">{{ t('agent_config.mcp_type_http') }}</SelectItem>
                    </SelectContent>
                  </Select>
                  <p v-if="transportLocked" class="text-xs text-muted-foreground">
                    {{ t('agent_config.mcp_transport_locked_hint') }}
                  </p>
                  <FormMessage />
                </FormItem>
              </FormField>

              <FormField v-slot="{ componentField }" name="name" :validate-on-blur="false">
                <FormItem>
                  <FormLabel>{{ t('agent_config.mcp_name') }}</FormLabel>
                  <FormControl>
                    <Input v-bind="componentField" autocomplete="off" :disabled="nameLocked" />
                  </FormControl>
                  <FormMessage />
                  <p
                    v-if="serverName && (environmentConfigured || headersConfigured)"
                    class="text-xs text-muted-foreground"
                  >
                    {{ t('agent_config.mcp_name_change_with_secrets_hint') }}
                  </p>
                </FormItem>
              </FormField>

              <template v-if="form.values.type === 'stdio'">
                <FormField v-slot="{ componentField }" name="command" :validate-on-blur="false">
                  <FormItem>
                    <FormLabel>{{ t('agent_config.mcp_executable') }}</FormLabel>
                    <FormControl>
                      <Input v-bind="componentField" autocomplete="off" placeholder="npx" />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                </FormField>

                <section class="space-y-2" :aria-label="t('agent_config.mcp_arguments')">
                  <h3 class="text-sm font-medium">{{ t('agent_config.mcp_arguments') }}</h3>
                  <div
                    v-for="(field, index) in argumentFields"
                    :key="field.key"
                    class="flex items-end gap-2"
                  >
                    <FormField
                      v-slot="{ componentField }"
                      :name="`args[${index}].value`"
                      :validate-on-blur="false"
                    >
                      <FormItem class="min-w-0 flex-1">
                        <FormControl>
                          <Input
                            v-bind="componentField"
                            :placeholder="
                              t('agent_config.mcp_argument_label', { index: index + 1 })
                            "
                            :aria-label="t('agent_config.mcp_argument_label', { index: index + 1 })"
                          />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    </FormField>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      class="h-9"
                      :aria-label="t('agent_config.mcp_remove_argument', { index: index + 1 })"
                      @click="args.remove(index)"
                    >
                      <Trash2 class="size-4" />{{ t('agent_config.mcp_remove_row') }}
                    </Button>
                  </div>
                  <Button type="button" variant="ghost" size="sm" @click="args.push({ value: '' })">
                    <Plus class="size-4" />{{ t('agent_config.mcp_add_argument') }}
                  </Button>
                </section>

                <section class="space-y-2" :aria-label="t('agent_config.mcp_environment')">
                  <div class="flex flex-wrap items-center justify-between gap-2">
                    <h3 class="text-sm font-medium">{{ t('agent_config.mcp_environment') }}</h3>
                    <Button
                      v-if="environmentConfigured && serverName && form.values.type === 'stdio'"
                      type="button"
                      variant="ghost"
                      size="sm"
                      @click="toggleClearSecrets"
                    >
                      {{
                        clearEnvironment
                          ? t('common.cancel')
                          : t('agent_config.mcp_clear_saved_values')
                      }}
                    </Button>
                  </div>
                  <p
                    v-if="environmentConfigured && serverName"
                    class="text-xs text-muted-foreground"
                  >
                    {{ t('agent_config.mcp_saved_secret_hint') }}
                    <span v-if="clearEnvironment">{{
                      t('agent_config.mcp_secret_will_clear')
                    }}</span>
                  </p>
                  <div
                    v-for="(field, index) in environmentFields"
                    :key="field.key"
                    class="grid grid-cols-1 items-end gap-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto_auto]"
                  >
                    <FormField
                      v-slot="{ componentField }"
                      :name="`env[${index}].name`"
                      :validate-on-blur="false"
                    >
                      <FormItem class="min-w-0">
                        <FormControl>
                          <Input
                            v-bind="componentField"
                            autocomplete="off"
                            :placeholder="t('agent_config.mcp_key_label')"
                            :aria-label="`${t('agent_config.mcp_key_label')} ${index + 1}`"
                          />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    </FormField>
                    <FormField
                      v-slot="{ componentField }"
                      :name="`env[${index}].value`"
                      :validate-on-blur="false"
                    >
                      <FormItem class="min-w-0">
                        <FormControl>
                          <Input
                            v-bind="componentField"
                            :type="visibleSecrets.has(String(field.key)) ? 'text' : 'password'"
                            autocomplete="new-password"
                            :placeholder="t('agent_config.mcp_value_label')"
                            :aria-label="`${t('agent_config.mcp_value_label')} ${index + 1}`"
                          />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    </FormField>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      :aria-label="
                        visibleSecrets.has(String(field.key))
                          ? t('agent_config.mcp_hide_value')
                          : t('agent_config.mcp_show_value')
                      "
                      :title="
                        visibleSecrets.has(String(field.key))
                          ? t('agent_config.mcp_hide_value')
                          : t('agent_config.mcp_show_value')
                      "
                      @click="toggleSecret(String(field.key))"
                    >
                      <EyeOff v-if="visibleSecrets.has(String(field.key))" class="size-4" />
                      <Eye v-else class="size-4" />
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      class="h-9"
                      :aria-label="t('agent_config.mcp_remove_environment', { index: index + 1 })"
                      @click="environment.remove(index)"
                    >
                      <Trash2 class="size-4" />{{ t('agent_config.mcp_remove_row') }}
                    </Button>
                  </div>
                  <Button type="button" variant="ghost" size="sm" @click="addEnvironment">
                    <Plus class="size-4" />{{ t('agent_config.mcp_add_environment') }}
                  </Button>
                </section>
              </template>

              <template v-else>
                <FormField v-slot="{ componentField }" name="url" :validate-on-blur="false">
                  <FormItem>
                    <FormLabel>{{ t('agent_config.mcp_server_url') }}</FormLabel>
                    <FormControl>
                      <Input
                        v-bind="componentField"
                        autocomplete="url"
                        placeholder="https://example.com/mcp"
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                </FormField>
                <p class="text-xs text-muted-foreground">
                  {{ t('agent_config.mcp_shared_configuration_hint') }}
                </p>

                <section class="space-y-2" :aria-label="t('agent_config.mcp_headers')">
                  <div class="flex flex-wrap items-center justify-between gap-2">
                    <h3 class="text-sm font-medium">{{ t('agent_config.mcp_headers') }}</h3>
                    <Button
                      v-if="headersConfigured && serverName && form.values.type === 'http'"
                      type="button"
                      variant="ghost"
                      size="sm"
                      @click="toggleClearSecrets"
                    >
                      {{
                        clearHeaders ? t('common.cancel') : t('agent_config.mcp_clear_saved_values')
                      }}
                    </Button>
                  </div>
                  <p v-if="headersConfigured && serverName" class="text-xs text-muted-foreground">
                    {{ t('agent_config.mcp_saved_secret_hint') }}
                    <span v-if="clearHeaders">{{ t('agent_config.mcp_secret_will_clear') }}</span>
                  </p>
                  <div
                    v-for="(field, index) in headerFields"
                    :key="field.key"
                    class="grid grid-cols-1 items-end gap-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto_auto]"
                  >
                    <FormField
                      v-slot="{ componentField }"
                      :name="`headers[${index}].name`"
                      :validate-on-blur="false"
                    >
                      <FormItem class="min-w-0">
                        <FormControl>
                          <Input
                            v-bind="componentField"
                            autocomplete="off"
                            :placeholder="t('agent_config.mcp_key_label')"
                            :aria-label="`${t('agent_config.mcp_key_label')} ${index + 1}`"
                          />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    </FormField>
                    <FormField
                      v-slot="{ componentField }"
                      :name="`headers[${index}].value`"
                      :validate-on-blur="false"
                    >
                      <FormItem class="min-w-0">
                        <FormControl>
                          <Input
                            v-bind="componentField"
                            :type="visibleSecrets.has(String(field.key)) ? 'text' : 'password'"
                            autocomplete="new-password"
                            :placeholder="t('agent_config.mcp_value_label')"
                            :aria-label="`${t('agent_config.mcp_value_label')} ${index + 1}`"
                          />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    </FormField>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      :aria-label="
                        visibleSecrets.has(String(field.key))
                          ? t('agent_config.mcp_hide_value')
                          : t('agent_config.mcp_show_value')
                      "
                      :title="
                        visibleSecrets.has(String(field.key))
                          ? t('agent_config.mcp_hide_value')
                          : t('agent_config.mcp_show_value')
                      "
                      @click="toggleSecret(String(field.key))"
                    >
                      <EyeOff v-if="visibleSecrets.has(String(field.key))" class="size-4" />
                      <Eye v-else class="size-4" />
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      class="h-9"
                      :aria-label="t('agent_config.mcp_remove_header', { index: index + 1 })"
                      @click="headers.remove(index)"
                    >
                      <Trash2 class="size-4" />{{ t('agent_config.mcp_remove_row') }}
                    </Button>
                  </div>
                  <Button type="button" variant="ghost" size="sm" @click="addHeader">
                    <Plus class="size-4" />{{ t('agent_config.mcp_add_header') }}
                  </Button>
                </section>
              </template>
            </div>
          </fieldset>
        </div>

        <FormDialogFooter>
          <Button
            type="button"
            variant="ghost"
            :disabled="saving"
            @click="emit('update:open', false)"
          >
            {{ t('common.cancel') }}
          </Button>
          <Button type="submit" :disabled="saving">
            {{ saving ? t('common.saving') : serverName ? t('common.save') : t('common.add') }}
          </Button>
        </FormDialogFooter>
      </form>
    </FormDialogContent>
  </Dialog>
</template>
