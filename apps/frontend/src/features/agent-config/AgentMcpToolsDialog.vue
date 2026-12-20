<script setup lang="ts">
import { useAuthStore } from '@api-starter-kit/api-client/stores/auth'
import DataTable from '@api-starter-kit/ui/common/DataTable.vue'
import DataTableFacetFilter from '@api-starter-kit/ui/common/DataTableFacetFilter.vue'
import DataTableTextFilter from '@api-starter-kit/ui/common/DataTableTextFilter.vue'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@api-starter-kit/ui/dialog'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@api-starter-kit/ui/select'
import type { ColumnDef } from '@tanstack/vue-table'
import { h } from 'vue'
import { toast } from 'vue-sonner'

import {
  type AgentMcpCapabilities,
  type AgentMcpServer,
  type AgentMcpTool,
  type AgentMcpToolExecutionMode,
  updateAgentMcpToolExecutionMode,
} from '@/features/agent-config/api'

const props = defineProps<{
  open: boolean
  server: AgentMcpServer | null
  tools: AgentMcpTool[]
  capabilities?: AgentMcpCapabilities
  error?: string
}>()
const emit = defineEmits<{
  'update:open': [value: boolean]
  'tool-execution-mode-updated': [toolName: string, mode: AgentMcpToolExecutionMode]
}>()
const { t } = useI18n()
const auth = useAuthStore()
const search = ref('')
const executionFilter = ref<string[]>([])
const localTools = ref([...props.tools])
const updatingToolNames = ref<string[]>([])
const executionOptions = computed(() => [
  { value: 'direct', label: t('agent_config.mcp_execution_direct') },
  { value: 'confirm', label: t('agent_config.mcp_execution_confirm') },
])
const filteredTools = computed(() => {
  const query = search.value.trim().toLocaleLowerCase()
  return localTools.value.filter((tool) => {
    const execution = tool.executionMode
    const matchesSearch =
      !query ||
      [tool.name, tool.title, tool.description].some((value) =>
        value?.toLocaleLowerCase().includes(query)
      )
    const matchesExecution =
      !executionFilter.value.length || executionFilter.value.includes(execution)
    return matchesSearch && matchesExecution
  })
})

watch(
  () => [props.open, props.server?.id] as const,
  () => {
    search.value = ''
    executionFilter.value = []
    localTools.value = [...props.tools]
  }
)

watch(
  () => props.tools,
  (tools) => {
    localTools.value = [...tools]
  }
)

async function saveExecutionMode(tool: AgentMcpTool, mode: AgentMcpToolExecutionMode) {
  if (!props.server || mode === tool.executionMode) return
  updatingToolNames.value = [...updatingToolNames.value, tool.name]
  try {
    await updateAgentMcpToolExecutionMode(auth.token, props.server.id, tool.name, mode)
    localTools.value = localTools.value.map((item) =>
      item.name === tool.name ? { ...item, executionMode: mode } : item
    )
    emit('tool-execution-mode-updated', tool.name, mode)
    toast.success(t('agent_config.mcp_tool_execution_mode_saved'))
  } catch (error) {
    toast.error(
      error instanceof Error ? error.message : t('agent_config.mcp_tool_execution_mode_save_failed')
    )
  } finally {
    updatingToolNames.value = updatingToolNames.value.filter((name) => name !== tool.name)
  }
}

const columns = computed<ColumnDef<AgentMcpTool>[]>(() => [
  {
    id: 'name',
    meta: { label: t('agent_config.mcp_tool_name') },
    header: () => t('agent_config.mcp_tool_name'),
    cell: ({ row }) => h('div', { class: 'break-all font-medium' }, row.original.name),
  },
  {
    id: 'description',
    meta: { label: t('agent_config.mcp_tool_description') },
    header: () => t('agent_config.mcp_tool_description'),
    cell: ({ row }) =>
      h(
        'p',
        {
          class: 'line-clamp-3 whitespace-pre-wrap break-words text-xs text-muted-foreground',
          title: row.original.description,
        },
        [row.original.title, row.original.description].filter(Boolean).join(' · ')
      ),
  },
  {
    id: 'execution',
    meta: { label: t('agent_config.mcp_execution') },
    header: () => t('agent_config.mcp_execution'),
    cell: ({ row }) => {
      const tool = row.original
      return h(
        Select,
        {
          modelValue: tool.executionMode,
          disabled: updatingToolNames.value.includes(tool.name),
          'onUpdate:modelValue': (value: unknown) => {
            if (value === 'direct' || value === 'confirm') {
              void saveExecutionMode(tool, value)
            }
          },
        },
        {
          default: () => [
            h(
              SelectTrigger,
              {
                class: 'h-8 w-36',
                'aria-label': t('agent_config.mcp_set_execution_mode', { name: tool.name }),
              },
              { default: () => h(SelectValue) }
            ),
            h(
              SelectContent,
              {},
              {
                default: () => [
                  h(SelectItem, { value: 'direct' }, () => t('agent_config.mcp_execution_direct')),
                  h(SelectItem, { value: 'confirm' }, () =>
                    t('agent_config.mcp_execution_confirm')
                  ),
                ],
              }
            ),
          ],
        }
      )
    },
  },
])
</script>

<template>
  <Dialog :open="open" @update:open="emit('update:open', $event)">
    <DialogContent class="flex max-h-[85vh] flex-col gap-0 overflow-hidden sm:max-w-5xl">
      <DialogHeader class="shrink-0 pb-4">
        <DialogTitle>{{ t('agent_config.mcp_tools') }} · {{ server?.name }}</DialogTitle>
        <DialogDescription>{{ t('agent_config.mcp_tools_description') }}</DialogDescription>
        <p v-if="capabilities" class="text-xs text-muted-foreground">
          {{ t('agent_config.mcp_protocol_capabilities') }}
          {{
            [
              capabilities.tools ? t('agent_config.mcp_tools') : null,
              capabilities.resources ? t('agent_config.mcp_resources') : null,
              capabilities.prompts ? t('agent_config.mcp_prompts') : null,
            ]
              .filter(Boolean)
              .join('、') || t('agent_config.mcp_no_capabilities')
          }}
        </p>
      </DialogHeader>
      <div class="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
        <p v-if="error" class="shrink-0 text-sm text-destructive">{{ error }}</p>
        <DataTable
          v-if="tools.length || !error"
          class="min-h-0 flex-1"
          :columns="columns"
          :data="filteredTools"
          :show-view="false"
          :empty-message="tools.length ? t('common.no_data') : t('agent_config.mcp_tools_empty')"
        >
          <template #filters>
            <DataTableTextFilter
              id="mcp-tool-search"
              v-model="search"
              :label="t('agent_config.mcp_tool_search')"
              :placeholder="t('agent_config.mcp_tool_search_placeholder')"
            />
            <DataTableFacetFilter
              v-model="executionFilter"
              :label="t('agent_config.mcp_execution')"
              :options="executionOptions"
            />
          </template>
        </DataTable>
      </div>
    </DialogContent>
  </Dialog>
</template>
