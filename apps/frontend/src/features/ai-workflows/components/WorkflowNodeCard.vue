<script setup lang="ts">
import { Badge } from '@api-starter-kit/ui/badge'
import { Button } from '@api-starter-kit/ui/button'
import { Input } from '@api-starter-kit/ui/input'
import { Label } from '@api-starter-kit/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger } from '@api-starter-kit/ui/select'
import { Textarea } from '@api-starter-kit/ui/textarea'
import {
  AlertCircle,
  Braces,
  CheckCircle2,
  ChevronDown,
  Clock,
  Flag,
  GitBranch,
  Loader2,
  Maximize2,
  Play,
  Plus,
  ShieldCheck,
  Sparkles,
  Wrench,
  X,
  XCircle,
} from '@lucide/vue'
import { Handle, Position } from '@vue-flow/core'
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'

import type {
  WorkflowInputField,
  WorkflowNodeType,
  WorkflowToolOption,
} from '@/features/ai-workflows/api'
import type { ExpandableNodeField } from '@/features/ai-workflows/composables/workflowGraphUtils'

export interface WorkflowNodeCardData {
  nodeType: WorkflowNodeType
  label: string
  inputSchema?: WorkflowInputField[]
  prompt?: string
  systemPrompt?: string
  model?: string
  temperature?: string
  responseFormat?: 'text' | 'json'
  outputKey?: string
  toolName?: string
  argsTemplate?: string
  template?: string
  outputFormat?: 'text' | 'json'
  timeoutMs?: string
  retryCount?: string
  expression?: string
  output?: string
  error?: string | null
  locked?: boolean
  runStatus?: 'running' | 'completed' | 'suspended' | 'failed' | null
  availableTools?: WorkflowToolOption[]
  upstreamVariables?: string[]
  onChange?: (nodeId: string, patch: Partial<WorkflowNodeCardData>) => void
  onInspectTrace?: (nodeId: string) => void
  onExpandField?: (nodeId: string, field: ExpandableNodeField) => void
}

const props = defineProps<{
  id: string
  data: WorkflowNodeCardData
  selected?: boolean
}>()

const { t } = useI18n()
const toolJsonMode = ref(false)
const showAdvanced = ref(false)

const supportsErrorHandle = computed(() => ['llm', 'tool'].includes(props.data.nodeType))

const typeMeta = computed(() => {
  switch (props.data.nodeType) {
    case 'start':
      return { icon: Play, badge: t('ai_workflows.canvas.node_start') }
    case 'llm':
      return { icon: Sparkles, badge: t('ai_workflows.canvas.node_llm') }
    case 'tool':
      return { icon: Wrench, badge: t('ai_workflows.canvas.node_tool') }
    case 'transform':
      return { icon: Braces, badge: t('ai_workflows.canvas.node_transform') }
    case 'condition':
      return { icon: GitBranch, badge: t('ai_workflows.canvas.node_condition') }
    case 'confirm':
      return { icon: ShieldCheck, badge: t('ai_workflows.canvas.node_confirm') }
    default:
      return { icon: Flag, badge: t('ai_workflows.canvas.node_end') }
  }
})

const selectedToolMeta = computed(() =>
  props.data.availableTools?.find((tool) => tool.name === props.data.toolName)
)

type SchemaOption = {
  value: string | number
  label: string
}

type SchemaField = {
  key: string
  title: string
  type: string
  description: string
  required: boolean
  defaultValue?: unknown
  options?: SchemaOption[]
}

const toolSchemaFields = computed<SchemaField[]>(() => {
  const params = selectedToolMeta.value?.parameters as
    | {
        properties?: Record<
          string,
          {
            title?: string
            type?: string
            description?: string
            default?: unknown
            options?: SchemaOption[]
          }
        >
        required?: string[]
      }
    | undefined
  if (!params?.properties) return []
  const requiredSet = new Set(params.required ?? [])
  return Object.entries(params.properties).map(([key, prop]) => ({
    key,
    title: prop?.title ?? key,
    type: prop?.type ?? 'string',
    description: prop?.description ?? '',
    required: requiredSet.has(key),
    defaultValue: prop?.default,
    options: prop?.options,
  }))
})

const parsedToolArgs = computed<Record<string, unknown>>(() => {
  const raw = props.data.argsTemplate?.trim()
  if (!raw) return {}
  try {
    const obj = JSON.parse(raw) as Record<string, unknown>
    if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return {}
    return obj
  } catch {
    return {}
  }
})

const upstreamVars = computed(() => props.data.upstreamVariables ?? ['prompt'])
const startSchema = computed(() => props.data.inputSchema ?? [])

function updateField<K extends keyof WorkflowNodeCardData>(key: K, value: WorkflowNodeCardData[K]) {
  props.data.onChange?.(props.id, { [key]: value, error: null })
}

function addStartInputField() {
  const next: WorkflowInputField[] = [
    ...startSchema.value,
    {
      key: `param${startSchema.value.length + 1}`,
      label: '参数名',
      type: 'string',
      required: false,
    },
  ]
  updateField('inputSchema', next)
}

function updateStartInputField(index: number, patch: Partial<WorkflowInputField>) {
  const next = startSchema.value.map((item, idx) => (idx === index ? { ...item, ...patch } : item))
  updateField('inputSchema', next)
}

function removeStartInputField(index: number) {
  const next = startSchema.value.filter((_, idx) => idx !== index)
  updateField('inputSchema', next)
}

function handleSelectTool(toolName: string) {
  const tool = props.data.availableTools?.find((item) => item.name === toolName)
  const params = tool?.parameters as
    | { properties?: Record<string, { default?: unknown }> }
    | undefined
  const defaults: Record<string, unknown> = {}
  if (params?.properties) {
    for (const [key, prop] of Object.entries(params.properties)) {
      if (prop?.default !== undefined) defaults[key] = prop.default
    }
  }
  props.data.onChange?.(props.id, {
    toolName,
    argsTemplate: Object.keys(defaults).length ? JSON.stringify(defaults, null, 2) : '{}',
    error: null,
  })
}

function updateToolArg(field: SchemaField, rawValue: string) {
  const next: Record<string, unknown> = { ...parsedToolArgs.value }
  if (rawValue === '') {
    delete next[field.key]
  } else if (field.type === 'integer' || field.type === 'number') {
    const num = Number(rawValue)
    next[field.key] = Number.isNaN(num) ? rawValue : num
  } else if (field.type === 'boolean') {
    next[field.key] = rawValue === 'true'
  } else {
    next[field.key] = rawValue
  }
  updateField('argsTemplate', JSON.stringify(next, null, 2))
}

function appendToolArgVariable(field: SchemaField, variable: string) {
  const current =
    parsedToolArgs.value[field.key] !== undefined ? String(parsedToolArgs.value[field.key]) : ''
  const token = `{{${variable}}}`
  const nextValue = current ? `${current}${current.endsWith(' ') ? '' : ' '}${token}` : token
  updateToolArg(field, nextValue)
}

function toggleToolArrayOption(fieldKey: string, optionValue: string | number) {
  const next: Record<string, unknown> = { ...parsedToolArgs.value }
  const current = Array.isArray(next[fieldKey])
    ? [...(next[fieldKey] as Array<string | number>)]
    : []
  const idx = current.indexOf(optionValue)
  if (idx >= 0) current.splice(idx, 1)
  else current.push(optionValue)
  if (current.length === 0) delete next[fieldKey]
  else next[fieldKey] = current
  updateField('argsTemplate', JSON.stringify(next, null, 2))
}

function isOptionSelected(fieldKey: string, optionValue: string | number) {
  const current = parsedToolArgs.value[fieldKey]
  return Array.isArray(current) && current.includes(optionValue)
}

function appendVariable(field: 'prompt' | 'output' | 'template', variable: string) {
  const current = (props.data[field] as string | undefined) ?? ''
  const token = `{{${variable}}}`
  const next = current ? `${current}${current.endsWith(' ') ? '' : ' '}${token}` : token
  updateField(field, next)
}

function appendConditionVariable(variable: string) {
  const current = props.data.expression ?? ''
  const next = current ? `${current}${current.endsWith(' ') ? '' : ' '}${variable}` : variable
  updateField('expression', next)
}
</script>

<template>
  <div
    class="relative w-[308px] rounded-xl border bg-card text-card-foreground shadow-xs transition-all"
    :class="
      data.error
        ? 'border-destructive ring-2 ring-destructive/20'
        : data.runStatus === 'running'
          ? 'border-blue-500 ring-4 ring-blue-500/25 shadow-lg'
          : data.runStatus === 'suspended'
            ? 'border-amber-500 ring-2 ring-amber-500/25 shadow-sm'
            : selected
              ? 'border-foreground/45 ring-2 ring-ring/20 shadow-sm'
              : 'border-border hover:border-foreground/25'
    "
  >
    <Handle
      v-if="data.nodeType !== 'start'"
      type="target"
      :position="Position.Left"
      class="!-left-1.5 !size-2.5 !border-2 !border-background !bg-muted-foreground transition-transform hover:!scale-125"
    />

    <!-- Header -->
    <div class="flex items-center gap-2.5 px-3 py-2.5">
      <div
        class="flex size-7 shrink-0 items-center justify-center rounded-lg border border-border/70 bg-muted/60 text-foreground"
      >
        <component :is="typeMeta.icon" class="size-3.5" />
      </div>
      <div class="min-w-0 flex-1">
        <input
          :value="data.label"
          :disabled="Boolean(data.locked)"
          :aria-label="t('ai_workflows.canvas.node_name')"
          class="nodrag nopan w-full truncate bg-transparent text-xs font-semibold text-foreground outline-none focus:underline disabled:cursor-not-allowed disabled:opacity-70"
          @input="updateField('label', ($event.target as HTMLInputElement).value)"
        />
        <div class="mt-0.5 flex items-center gap-1.5">
          <Badge variant="secondary" class="h-4 px-1.5 text-[10px] font-normal">
            {{ typeMeta.badge }}
          </Badge>
          <span
            v-if="data.runStatus === 'running'"
            class="inline-flex items-center gap-1 rounded-full bg-blue-500/15 px-1.5 py-0.5 text-[10px] font-medium text-blue-600"
          >
            <Loader2 class="size-3 animate-spin" />
            运行中
          </span>
          <button
            v-else-if="data.runStatus"
            type="button"
            class="nodrag nopan inline-flex items-center rounded-full p-0.5 transition-transform hover:scale-110"
            :title="t('ai_workflows.canvas.node_trace')"
            :aria-label="t('ai_workflows.canvas.node_trace')"
            @click.stop="data.onInspectTrace?.(id)"
          >
            <CheckCircle2 v-if="data.runStatus === 'completed'" class="size-3.5 text-emerald-600" />
            <Clock
              v-else-if="data.runStatus === 'suspended'"
              class="size-3.5 animate-pulse text-amber-600"
            />
            <XCircle v-else-if="data.runStatus === 'failed'" class="size-3.5 text-destructive" />
          </button>
        </div>
      </div>
    </div>

    <!-- Body -->
    <div
      class="nodrag nopan space-y-2.5 border-t border-border/70 px-3 py-2.5"
      :class="data.locked ? 'pointer-events-none opacity-75' : ''"
    >
      <!-- Start Node Input Schema -->
      <template v-if="data.nodeType === 'start'">
        <div class="flex items-center justify-between">
          <span class="text-[11px] font-medium text-muted-foreground">
            {{ t('ai_workflows.canvas.start_schema_title') }}
          </span>
          <button
            type="button"
            class="inline-flex items-center gap-0.5 text-[11px] text-primary hover:underline"
            @click="addStartInputField"
          >
            <Plus class="size-3" />
            {{ t('ai_workflows.canvas.start_schema_add') }}
          </button>
        </div>
        <div v-if="startSchema.length === 0" class="text-[11px] text-muted-foreground">
          {{ t('ai_workflows.canvas.start_schema_empty') }}
        </div>
        <div v-else class="space-y-1.5">
          <div
            v-for="(field, idx) in startSchema"
            :key="idx"
            class="space-y-1 rounded-md border bg-muted/20 p-1.5"
          >
            <div class="flex items-center gap-1">
              <Input
                :model-value="field.key"
                class="h-6 flex-1 font-mono text-[11px]"
                placeholder="key"
                @update:model-value="updateStartInputField(idx, { key: String($event) })"
              />
              <Input
                :model-value="field.label"
                class="h-6 w-20 text-[11px]"
                :placeholder="t('ai_workflows.canvas.start_schema_label')"
                @update:model-value="updateStartInputField(idx, { label: String($event) })"
              />
              <select
                :value="field.type"
                class="h-6 rounded border bg-background px-1 text-[10px]"
                @change="
                  updateStartInputField(idx, {
                    type: ($event.target as HTMLSelectElement).value as WorkflowInputField['type'],
                  })
                "
              >
                <option value="string">文本</option>
                <option value="number">数字</option>
                <option value="boolean">布尔</option>
                <option value="json">JSON</option>
              </select>
              <button
                type="button"
                class="p-0.5 text-muted-foreground hover:text-destructive"
                :aria-label="t('ai_workflows.canvas.start_schema_remove')"
                @click="removeStartInputField(idx)"
              >
                <X class="size-3" />
              </button>
            </div>
            <div class="flex items-center gap-1.5">
              <Input
                :model-value="field.defaultValue ?? ''"
                class="h-6 flex-1 font-mono text-[10px]"
                :placeholder="t('ai_workflows.canvas.start_schema_default')"
                @update:model-value="updateStartInputField(idx, { defaultValue: String($event) })"
              />
              <label
                class="inline-flex shrink-0 cursor-pointer items-center gap-1 text-[10px] text-muted-foreground"
              >
                <input
                  type="checkbox"
                  :checked="Boolean(field.required)"
                  class="size-3 accent-primary"
                  @change="
                    updateStartInputField(idx, {
                      required: ($event.target as HTMLInputElement).checked,
                    })
                  "
                />
                <span>{{ t('ai_workflows.canvas.start_schema_required') }}</span>
              </label>
            </div>
          </div>
        </div>
      </template>

      <!-- LLM Node -->
      <template v-else-if="data.nodeType === 'llm'">
        <div class="space-y-1">
          <div class="flex items-center justify-between">
            <Label :for="`prompt-${id}`" class="text-xs text-muted-foreground">
              {{ t('ai_workflows.canvas.node_prompt') }}
            </Label>
            <Button
              type="button"
              size="icon"
              variant="ghost"
              class="size-5 text-muted-foreground hover:text-foreground"
              :title="t('ai_workflows.canvas.expand_editor')"
              :aria-label="t('ai_workflows.canvas.expand_editor')"
              @click.stop="data.onExpandField?.(id, 'prompt')"
            >
              <Maximize2 class="size-3" />
            </Button>
          </div>
          <Textarea
            :id="`prompt-${id}`"
            :model-value="data.prompt ?? ''"
            rows="3"
            class="resize-none text-xs leading-relaxed"
            :placeholder="t('ai_workflows.canvas.node_prompt_placeholder')"
            @update:model-value="updateField('prompt', String($event))"
          />
          <div class="flex flex-wrap items-center gap-1 pt-0.5">
            <span class="text-[10px] text-muted-foreground">
              {{ t('ai_workflows.canvas.insert_variable') }}:
            </span>
            <button
              v-for="v in upstreamVars"
              :key="v"
              type="button"
              class="rounded bg-muted px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground transition-colors hover:bg-accent hover:text-accent-foreground"
              @click="appendVariable('prompt', v)"
            >
              {{ `\{\{${v}\}\}` }}
            </button>
          </div>
        </div>
        <div class="space-y-1">
          <Label :for="`output-key-${id}`" class="text-xs text-muted-foreground">
            {{ t('ai_workflows.canvas.node_output_key') }}
          </Label>
          <Input
            :id="`output-key-${id}`"
            :model-value="data.outputKey ?? ''"
            class="h-8 font-mono text-xs"
            :placeholder="t('ai_workflows.canvas.node_output_key_placeholder')"
            @update:model-value="updateField('outputKey', String($event))"
          />
        </div>
        <button
          type="button"
          class="flex w-full items-center justify-between text-[11px] text-muted-foreground hover:text-foreground"
          @click="showAdvanced = !showAdvanced"
        >
          <span>{{ t('ai_workflows.canvas.llm_advanced_toggle') }}</span>
          <ChevronDown
            class="size-3.5 transition-transform"
            :class="showAdvanced ? 'rotate-180' : ''"
          />
        </button>
        <div v-if="showAdvanced" class="space-y-2 rounded-lg border bg-muted/20 p-2">
          <div class="space-y-1">
            <Label :for="`model-${id}`" class="text-[11px] text-muted-foreground">
              {{ t('ai_workflows.canvas.llm_model') }}
            </Label>
            <Input
              :id="`model-${id}`"
              :model-value="data.model ?? ''"
              class="h-7 font-mono text-xs"
              :placeholder="t('ai_workflows.canvas.llm_model_placeholder')"
              @update:model-value="updateField('model', String($event))"
            />
          </div>
          <div class="space-y-1">
            <Label :for="`sys-${id}`" class="text-[11px] text-muted-foreground"
              >System Prompt</Label
            >
            <Textarea
              :id="`sys-${id}`"
              :model-value="data.systemPrompt ?? ''"
              rows="2"
              class="resize-none text-xs"
              placeholder="可选：设定角色与输出规范"
              @update:model-value="updateField('systemPrompt', String($event))"
            />
          </div>
          <div class="grid grid-cols-2 gap-1.5">
            <div class="space-y-1">
              <Label :for="`temp-${id}`" class="text-[11px] text-muted-foreground"
                >Temperature</Label
              >
              <Input
                :id="`temp-${id}`"
                type="number"
                step="0.1"
                min="0"
                max="2"
                :model-value="data.temperature ?? ''"
                class="h-7 font-mono text-xs"
                placeholder="默认"
                @update:model-value="updateField('temperature', String($event))"
              />
            </div>
            <div class="space-y-1">
              <Label :for="`fmt-${id}`" class="text-[11px] text-muted-foreground">
                {{ t('ai_workflows.canvas.llm_response_format') }}
              </Label>
              <select
                :id="`fmt-${id}`"
                :value="data.responseFormat ?? 'text'"
                class="h-7 w-full rounded-md border bg-background px-2 text-xs"
                @change="
                  updateField(
                    'responseFormat',
                    ($event.target as HTMLSelectElement).value as 'text' | 'json'
                  )
                "
              >
                <option value="text">{{ t('ai_workflows.canvas.llm_format_text') }}</option>
                <option value="json">{{ t('ai_workflows.canvas.llm_format_json') }}</option>
              </select>
            </div>
          </div>
          <div class="grid grid-cols-2 gap-1.5">
            <div class="space-y-1">
              <Label :for="`timeout-${id}`" class="text-[11px] text-muted-foreground">
                {{ t('ai_workflows.canvas.timeout_ms') }}
              </Label>
              <Input
                :id="`timeout-${id}`"
                type="number"
                :model-value="data.timeoutMs ?? ''"
                class="h-7 font-mono text-xs"
                placeholder="120000"
                @update:model-value="updateField('timeoutMs', String($event))"
              />
            </div>
            <div class="space-y-1">
              <Label :for="`retry-${id}`" class="text-[11px] text-muted-foreground">
                {{ t('ai_workflows.canvas.retry_count') }}
              </Label>
              <Input
                :id="`retry-${id}`"
                type="number"
                min="0"
                max="3"
                :model-value="data.retryCount ?? ''"
                class="h-7 font-mono text-xs"
                placeholder="0"
                @update:model-value="updateField('retryCount', String($event))"
              />
            </div>
          </div>
        </div>
      </template>

      <!-- Tool Node -->
      <template v-else-if="data.nodeType === 'tool'">
        <div class="space-y-1">
          <Label :for="`tool-${id}`" class="text-xs text-muted-foreground">
            {{ t('ai_workflows.canvas.node_tool_name') }}
          </Label>
          <Select
            v-if="data.availableTools?.length"
            :model-value="data.toolName ?? ''"
            @update:model-value="handleSelectTool(String($event))"
          >
            <SelectTrigger :id="`tool-${id}`" class="h-8 w-full text-xs">
              <span class="truncate">
                {{
                  selectedToolMeta?.label || data.toolName || t('ai_workflows.canvas.select_tool')
                }}
              </span>
            </SelectTrigger>
            <SelectContent class="w-[296px] max-w-[320px]">
              <SelectItem
                v-for="tool in data.availableTools"
                :key="tool.name"
                :value="tool.name"
                class="py-1.5 pr-8"
              >
                <div class="flex max-w-[232px] flex-col gap-0.5 overflow-hidden">
                  <span class="truncate text-xs font-medium">{{ tool.label || tool.name }}</span>
                  <span class="truncate font-mono text-[10px] text-muted-foreground">
                    {{ tool.name }}
                  </span>
                </div>
              </SelectItem>
            </SelectContent>
          </Select>
          <Input
            v-else
            :id="`tool-${id}`"
            :model-value="data.toolName ?? ''"
            class="h-8 font-mono text-xs"
            :placeholder="t('ai_workflows.canvas.node_tool_placeholder')"
            @update:model-value="updateField('toolName', String($event))"
          />
          <p
            v-if="selectedToolMeta?.description"
            class="line-clamp-2 text-[11px] text-muted-foreground"
          >
            {{ selectedToolMeta.description }}
          </p>
        </div>

        <div class="space-y-1.5">
          <div class="flex items-center justify-between">
            <Label :for="`tool-args-${id}`" class="text-xs text-muted-foreground">
              {{ t('ai_workflows.canvas.node_tool_args') }}
            </Label>
            <div class="flex items-center gap-1">
              <button
                v-if="toolSchemaFields.length > 0"
                type="button"
                class="text-[10px] text-muted-foreground underline-offset-2 hover:text-foreground hover:underline"
                @click="toolJsonMode = !toolJsonMode"
              >
                {{
                  toolJsonMode
                    ? t('ai_workflows.canvas.tool_form_mode')
                    : t('ai_workflows.canvas.tool_json_mode')
                }}
              </button>
              <Button
                v-if="toolJsonMode || toolSchemaFields.length === 0"
                type="button"
                size="icon"
                variant="ghost"
                class="size-5 text-muted-foreground hover:text-foreground"
                :title="t('ai_workflows.canvas.expand_editor')"
                :aria-label="t('ai_workflows.canvas.expand_editor')"
                @click.stop="data.onExpandField?.(id, 'argsTemplate')"
              >
                <Maximize2 class="size-3" />
              </Button>
            </div>
          </div>

          <div v-if="!toolJsonMode && toolSchemaFields.length > 0" class="space-y-2.5">
            <div v-for="field in toolSchemaFields" :key="field.key" class="space-y-1">
              <Label
                :for="`tool-arg-${id}-${field.key}`"
                class="text-[11px] font-medium text-foreground"
              >
                {{ field.title }}
                <span v-if="field.required" class="text-destructive">*</span>
              </Label>

              <div
                v-if="field.options"
                class="flex flex-wrap gap-1 rounded-md border bg-muted/20 p-1.5"
              >
                <button
                  v-for="opt in field.options"
                  :key="opt.value"
                  type="button"
                  class="max-w-full truncate rounded-md border px-2 py-0.5 text-[11px] transition-colors"
                  :class="
                    isOptionSelected(field.key, opt.value)
                      ? 'border-foreground bg-foreground text-background'
                      : 'border-border bg-background text-foreground hover:bg-muted'
                  "
                  @click="toggleToolArrayOption(field.key, opt.value)"
                >
                  {{ opt.label }}
                </button>
                <span
                  v-if="field.options.length === 0"
                  class="px-1 text-[11px] text-muted-foreground"
                >
                  暂无可选知识文档
                </span>
              </div>

              <Input
                v-else-if="field.type === 'integer' || field.type === 'number'"
                :id="`tool-arg-${id}-${field.key}`"
                type="number"
                :model-value="
                  parsedToolArgs[field.key] !== undefined ? String(parsedToolArgs[field.key]) : ''
                "
                class="h-7 font-mono text-xs"
                :placeholder="field.description || '例如 5'"
                @update:model-value="updateToolArg(field, String($event))"
              />

              <Select
                v-else-if="field.type === 'boolean'"
                :model-value="
                  parsedToolArgs[field.key] === true
                    ? 'true'
                    : parsedToolArgs[field.key] === false
                      ? 'false'
                      : ''
                "
                @update:model-value="updateToolArg(field, String($event))"
              >
                <SelectTrigger :id="`tool-arg-${id}-${field.key}`" class="h-7 text-xs">
                  <span>{{
                    parsedToolArgs[field.key] === true
                      ? 'true'
                      : parsedToolArgs[field.key] === false
                        ? 'false'
                        : '-'
                  }}</span>
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="true">true</SelectItem>
                  <SelectItem value="false">false</SelectItem>
                </SelectContent>
              </Select>

              <template v-else>
                <Input
                  :id="`tool-arg-${id}-${field.key}`"
                  :model-value="
                    parsedToolArgs[field.key] !== undefined ? String(parsedToolArgs[field.key]) : ''
                  "
                  class="h-7 text-xs"
                  :placeholder="field.description || '输入文本或点击下方变量'"
                  @update:model-value="updateToolArg(field, String($event))"
                />
                <div class="flex flex-wrap items-center gap-1">
                  <button
                    v-for="v in upstreamVars"
                    :key="v"
                    type="button"
                    class="rounded bg-muted px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground transition-colors hover:bg-accent hover:text-accent-foreground"
                    @click="appendToolArgVariable(field, v)"
                  >
                    {{ `\{\{${v}\}\}` }}
                  </button>
                </div>
              </template>
            </div>
          </div>

          <Textarea
            v-else
            :id="`tool-args-${id}`"
            :model-value="data.argsTemplate ?? ''"
            rows="2"
            class="resize-none font-mono text-xs"
            :placeholder="t('ai_workflows.canvas.node_tool_args_placeholder')"
            @update:model-value="updateField('argsTemplate', String($event))"
          />
        </div>

        <div class="grid grid-cols-3 gap-1.5">
          <div class="space-y-1">
            <Label :for="`tool-out-${id}`" class="text-[11px] text-muted-foreground">
              {{ t('ai_workflows.canvas.node_output_key_short') }}
            </Label>
            <Input
              :id="`tool-out-${id}`"
              :model-value="data.outputKey ?? ''"
              class="h-7 font-mono text-xs"
              placeholder="可选"
              @update:model-value="updateField('outputKey', String($event))"
            />
          </div>
          <div class="space-y-1">
            <Label :for="`tool-timeout-${id}`" class="text-[11px] text-muted-foreground">
              {{ t('ai_workflows.canvas.timeout_ms') }}
            </Label>
            <Input
              :id="`tool-timeout-${id}`"
              type="number"
              min="1000"
              max="300000"
              :model-value="data.timeoutMs ?? ''"
              class="h-7 font-mono text-xs"
              placeholder="60000"
              @update:model-value="updateField('timeoutMs', String($event))"
            />
          </div>
          <div class="space-y-1">
            <Label :for="`tool-retry-${id}`" class="text-[11px] text-muted-foreground">
              {{ t('ai_workflows.canvas.retry_count') }}
            </Label>
            <Input
              :id="`tool-retry-${id}`"
              type="number"
              min="0"
              max="3"
              :model-value="data.retryCount ?? ''"
              class="h-7 font-mono text-xs"
              placeholder="0"
              @update:model-value="updateField('retryCount', String($event))"
            />
          </div>
        </div>
      </template>

      <!-- Transform Node -->
      <div v-else-if="data.nodeType === 'transform'" class="space-y-2">
        <div class="grid grid-cols-2 gap-1.5">
          <div class="space-y-1">
            <Label :for="`transform-format-${id}`" class="text-[11px] text-muted-foreground">
              {{ t('ai_workflows.canvas.node_transform_format') }}
            </Label>
            <Select
              :model-value="data.outputFormat ?? 'text'"
              @update:model-value="updateField('outputFormat', $event === 'json' ? 'json' : 'text')"
            >
              <SelectTrigger :id="`transform-format-${id}`" class="h-7 text-xs">
                <span>{{ (data.outputFormat ?? 'text') === 'json' ? 'JSON' : 'Text' }}</span>
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="text">Text</SelectItem>
                <SelectItem value="json">JSON</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div class="space-y-1">
            <Label :for="`transform-out-${id}`" class="text-[11px] text-muted-foreground">
              {{ t('ai_workflows.canvas.node_output_key') }}
            </Label>
            <Input
              :id="`transform-out-${id}`"
              :model-value="data.outputKey ?? ''"
              class="h-7 font-mono text-xs"
              placeholder="mapped"
              @update:model-value="updateField('outputKey', String($event))"
            />
          </div>
        </div>

        <div class="space-y-1">
          <div class="flex items-center justify-between">
            <Label :for="`transform-tpl-${id}`" class="text-xs text-muted-foreground">
              {{ t('ai_workflows.canvas.node_transform_template') }}
            </Label>
            <Button
              type="button"
              size="icon"
              variant="ghost"
              class="size-5 text-muted-foreground hover:text-foreground"
              :title="t('ai_workflows.canvas.expand_editor')"
              :aria-label="t('ai_workflows.canvas.expand_editor')"
              @click.stop="data.onExpandField?.(id, 'template')"
            >
              <Maximize2 class="size-3" />
            </Button>
          </div>
          <Textarea
            :id="`transform-tpl-${id}`"
            :model-value="data.template ?? ''"
            rows="3"
            class="resize-none font-mono text-xs leading-relaxed"
            :placeholder="t('ai_workflows.canvas.node_transform_placeholder')"
            @update:model-value="updateField('template', String($event))"
          />
          <div class="flex flex-wrap items-center gap-1 pt-0.5">
            <button
              v-for="v in upstreamVars"
              :key="v"
              type="button"
              class="rounded bg-muted px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground transition-colors hover:bg-accent hover:text-accent-foreground"
              @click="appendVariable('template', v)"
            >
              {{ `\{\{${v}\}\}` }}
            </button>
          </div>
        </div>
      </div>

      <!-- Condition Node -->
      <div v-else-if="data.nodeType === 'condition'" class="space-y-2 pr-10">
        <div class="space-y-1">
          <Label :for="`expr-${id}`" class="text-xs text-muted-foreground">
            {{ t('ai_workflows.canvas.node_expression') }}
          </Label>
          <Input
            :id="`expr-${id}`"
            :model-value="data.expression ?? ''"
            class="h-8 font-mono text-xs"
            :placeholder="t('ai_workflows.canvas.node_expression_placeholder')"
            @update:model-value="updateField('expression', String($event))"
          />
          <div class="flex flex-wrap items-center gap-1 pt-0.5">
            <button
              v-for="v in upstreamVars"
              :key="v"
              type="button"
              class="rounded bg-muted px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground transition-colors hover:bg-accent hover:text-accent-foreground"
              @click="appendConditionVariable(v)"
            >
              {{ v }}
            </button>
          </div>
          <p class="font-mono text-[10px] text-muted-foreground">
            {{ t('ai_workflows.canvas.condition_operators_hint') }} == != &gt; &gt;= &lt; &lt;=
            contains &amp;&amp; ||
          </p>
        </div>
      </div>

      <!-- Confirm Node -->
      <div v-else-if="data.nodeType === 'confirm'" class="space-y-1">
        <Label :for="`confirm-${id}`" class="text-xs text-muted-foreground">
          {{ t('ai_workflows.canvas.node_confirm_prompt') }}
        </Label>
        <Textarea
          :id="`confirm-${id}`"
          :model-value="data.prompt ?? ''"
          rows="2"
          class="resize-none text-xs leading-relaxed"
          :placeholder="t('ai_workflows.canvas.node_confirm_placeholder')"
          @update:model-value="updateField('prompt', String($event))"
        />
        <div class="flex flex-wrap items-center gap-1 pt-0.5">
          <button
            v-for="v in upstreamVars"
            :key="v"
            type="button"
            class="rounded bg-muted px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground transition-colors hover:bg-accent hover:text-accent-foreground"
            @click="appendVariable('prompt', v)"
          >
            {{ `\{\{${v}\}\}` }}
          </button>
        </div>
      </div>

      <!-- End Node -->
      <div v-else-if="data.nodeType === 'end'" class="space-y-1">
        <div class="flex items-center justify-between">
          <Label :for="`end-${id}`" class="text-xs text-muted-foreground">
            {{ t('ai_workflows.canvas.node_output_template') }}
          </Label>
          <Button
            type="button"
            size="icon"
            variant="ghost"
            class="size-5 text-muted-foreground hover:text-foreground"
            :title="t('ai_workflows.canvas.expand_editor')"
            :aria-label="t('ai_workflows.canvas.expand_editor')"
            @click.stop="data.onExpandField?.(id, 'output')"
          >
            <Maximize2 class="size-3" />
          </Button>
        </div>
        <Textarea
          :id="`end-${id}`"
          :model-value="data.output ?? '{{lastOutput}}'"
          rows="2"
          class="resize-none font-mono text-xs leading-relaxed"
          :placeholder="t('ai_workflows.canvas.node_output_placeholder')"
          @update:model-value="updateField('output', String($event))"
        />
        <div class="flex flex-wrap items-center gap-1 pt-0.5">
          <button
            v-for="v in upstreamVars"
            :key="v"
            type="button"
            class="rounded bg-muted px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground transition-colors hover:bg-accent hover:text-accent-foreground"
            @click="appendVariable('output', v)"
          >
            {{ `\{\{${v}\}\}` }}
          </button>
        </div>
      </div>

      <!-- Inline Validation Error -->
      <div
        v-if="data.error"
        class="flex items-start gap-1.5 rounded-md bg-destructive/10 px-2 py-1.5 text-[11px] text-destructive"
      >
        <AlertCircle class="mt-0.5 size-3.5 shrink-0" />
        <span>{{ data.error }}</span>
      </div>
    </div>

    <!-- Condition Dual Handles (True / False) -->
    <template v-if="data.nodeType === 'condition'">
      <span
        class="pointer-events-none absolute top-[54%] right-3 -translate-y-1/2 text-[10px] font-medium text-emerald-600"
      >
        {{ t('ai_workflows.canvas.branch_true') }}
      </span>
      <Handle
        id="true"
        type="source"
        :position="Position.Right"
        :style="{ top: '54%' }"
        class="!-right-1.5 !size-2.5 !border-2 !border-background !bg-emerald-600 transition-transform hover:!scale-125"
      />
      <span
        class="pointer-events-none absolute top-[80%] right-3 -translate-y-1/2 text-[10px] font-medium text-rose-600"
      >
        {{ t('ai_workflows.canvas.branch_false') }}
      </span>
      <Handle
        id="false"
        type="source"
        :position="Position.Right"
        :style="{ top: '80%' }"
        class="!-right-1.5 !size-2.5 !border-2 !border-background !bg-rose-600 transition-transform hover:!scale-125"
      />
    </template>

    <!-- Executable nodes with optional Error fallback handle -->
    <template v-else-if="supportsErrorHandle">
      <Handle
        type="source"
        :position="Position.Right"
        :style="{ top: '45%' }"
        class="!-right-1.5 !size-2.5 !border-2 !border-background !bg-foreground transition-transform hover:!scale-125"
      />
      <Handle
        id="error"
        type="source"
        :position="Position.Right"
        :style="{ top: '86%' }"
        :title="t('ai_workflows.canvas.error_branch_handle')"
        class="!-right-1.5 !size-2 !border-2 !border-background !bg-destructive/80 transition-transform hover:!scale-125"
      />
    </template>

    <Handle
      v-else-if="data.nodeType !== 'end'"
      type="source"
      :position="Position.Right"
      class="!-right-1.5 !size-2.5 !border-2 !border-background !bg-foreground transition-transform hover:!scale-125"
    />
  </div>
</template>
