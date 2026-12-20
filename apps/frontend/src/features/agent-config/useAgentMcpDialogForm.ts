import { firstFormError } from '@api-starter-kit/ui/lib/form-validation'
import { toTypedSchema } from '@vee-validate/zod'
import { useFieldArray, useForm } from 'vee-validate'
import { computed, ref } from 'vue'
import { toast } from 'vue-sonner'
import { z } from 'zod'

import type { AgentMcpConfigurationDocument } from '@/features/agent-config/api'
import {
  configValues,
  isRecord,
  type KeyValue,
  keyValueRows,
  parseServerInput,
} from '@/features/agent-config/mcpDialogFormConfig'

export type AgentMcpDialogProps = {
  open: boolean
  configuration: AgentMcpConfigurationDocument
  serverName: string | null
  environmentConfigured: boolean
  headersConfigured: boolean
  saving: boolean
}

export type AgentMcpDialogEmit = {
  (event: 'update:open', value: boolean): void
  (event: 'save', configuration: AgentMcpConfigurationDocument): void
}

export function useAgentMcpDialogForm(props: AgentMcpDialogProps, emit: AgentMcpDialogEmit) {
  type Transport = 'stdio' | 'http'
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

  const { t } = useI18n()
  const visibleSecrets = ref(new Set<string>())
  const clearEnvironment = ref(false)
  const clearHeaders = ref(false)
  const serverExtras = ref<Record<string, unknown>>({})
  const removedEnvironmentKeys = ref<string[]>([])
  const removedHeaderNames = ref<string[]>([])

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

  function savedSecretNames(field: 'environmentKeys' | 'headerNames') {
    const current = props.serverName ? props.configuration.mcpServers[props.serverName] : undefined
    const names = current?.[field]
    return Array.isArray(names)
      ? names.filter((name): name is string => typeof name === 'string')
      : []
  }

  const savedEnvironmentNames = computed(() => savedSecretNames('environmentKeys'))
  const savedHeaderNames = computed(() => savedSecretNames('headerNames'))

  watch(
    () => [props.open, props.configuration, props.serverName] as const,
    ([open, configuration, serverName]) => {
      if (!open) {
        form.resetForm({ values: configValues({ mcpServers: {} }, null) })
        visibleSecrets.value = new Set()
        clearEnvironment.value = false
        clearHeaders.value = false
        serverExtras.value = {}
        removedEnvironmentKeys.value = []
        removedHeaderNames.value = []
        return
      }
      form.resetForm({ values: configValues(configuration, serverName) })
      visibleSecrets.value = new Set()
      clearEnvironment.value = false
      clearHeaders.value = false
      serverExtras.value = {}
      removedEnvironmentKeys.value = []
      removedHeaderNames.value = []
    }
  )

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
    serverExtras.value = { ...config }
    for (const key of [
      'id',
      'type',
      'name',
      'command',
      'args',
      'url',
      'env',
      'environment',
      'environmentKeys',
      'headers',
      'headerNames',
    ]) {
      delete serverExtras.value[key]
    }
    form.setFieldValue('type', isHttp ? 'http' : 'stdio')
    const name = parsed.name ?? (typeof config.name === 'string' ? config.name : undefined)
    if (name) form.setFieldValue('name', name)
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
    if ('env' in config || 'environment' in config) {
      form.setFieldValue('env', keyValueRows(nextEnvironment))
      clearEnvironment.value =
        isRecord(nextEnvironment) && Object.keys(nextEnvironment).length === 0
    }
    if ('headers' in config) {
      form.setFieldValue('headers', [...keyValueRows(config.headers), { name: '', value: '' }])
      clearHeaders.value = isRecord(config.headers) && Object.keys(config.headers).length === 0
    }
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
    } else {
      clearHeaders.value = !clearHeaders.value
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

  function removeEnvironment(index: number) {
    const name = form.values.env[index]?.name.trim()
    if (name && savedEnvironmentNames.value.includes(name)) {
      removedEnvironmentKeys.value = [...new Set([...removedEnvironmentKeys.value, name])]
    }
    environment.remove(index)
  }

  function removeHeader(index: number) {
    const name = form.values.headers[index]?.name.trim()
    if (name && savedHeaderNames.value.includes(name)) {
      removedHeaderNames.value = [...new Set([...removedHeaderNames.value, name])]
    }
    headers.remove(index)
  }

  function secretRecord(rows: KeyValue[], savedNames: string[]) {
    return Object.fromEntries(
      rows
        .filter((row) => row.name.trim() && (!savedNames.includes(row.name.trim()) || row.value))
        .map((row) => [row.name.trim(), row.value])
    )
  }

  function keysToRemove(removed: string[], rows: KeyValue[]) {
    const currentNames = new Set(rows.map(({ name }) => name.trim()).filter(Boolean))
    return removed.filter((name) => !currentNames.has(name))
  }

  function submitInvalid({ errors }: { errors: Record<string, string | undefined> }) {
    toast.error(firstFormError(errors, t('common.form_check_errors')))
  }

  const submit = form.handleSubmit((values) => {
    const entries = { ...props.configuration.mcpServers }
    if (props.serverName) delete entries[props.serverName]
    const old = props.serverName ? props.configuration.mcpServers[props.serverName] : undefined
    const entry: Record<string, unknown> = { ...(old ?? {}), ...serverExtras.value }
    delete entry.environmentKeys
    delete entry.headerNames

    if (values.type === 'stdio') {
      for (const key of ['url', 'headers', 'openGetStream', 'reconnect']) delete entry[key]
      entry.type = 'stdio'
      entry.command = values.command.trim()
      entry.args = values.args.map(({ value }) => value).filter((value) => value.trim())
      const secretValues = secretRecord(values.env, savedEnvironmentNames.value)
      if (clearEnvironment.value) {
        entry.env = {}
        delete entry.removeEnvironmentKeys
      } else {
        if (Object.keys(secretValues).length) entry.env = secretValues
        else delete entry.env
        const removals = keysToRemove(removedEnvironmentKeys.value, values.env)
        if (removals.length) entry.removeEnvironmentKeys = removals
        else delete entry.removeEnvironmentKeys
      }
      delete entry.removeHeaderNames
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
        'removeEnvironmentKeys',
      ]) {
        delete entry[key]
      }
      entry.type = 'http'
      entry.url = values.url.trim()
      const secretValues = secretRecord(values.headers, savedHeaderNames.value)
      if (clearHeaders.value) {
        entry.headers = {}
        delete entry.removeHeaderNames
      } else {
        if (Object.keys(secretValues).length) entry.headers = secretValues
        else delete entry.headers
        const removals = keysToRemove(removedHeaderNames.value, values.headers)
        if (removals.length) entry.removeHeaderNames = removals
        else delete entry.removeHeaderNames
      }
    }

    entries[values.name.trim()] = entry as AgentMcpConfigurationDocument['mcpServers'][string]
    emit('save', { mcpServers: entries })
  }, submitInvalid)

  return {
    visibleSecrets,
    clearEnvironment,
    clearHeaders,
    form,
    args,
    argumentFields,
    environmentFields,
    headerFields,
    savedEnvironmentNames,
    savedHeaderNames,
    applyServerInput,
    handlePaste,
    toggleSecret,
    toggleClearSecrets,
    addEnvironment,
    addHeader,
    removeEnvironment,
    removeHeader,
    submit,
  }
}
