<script setup lang="ts">
import { Badge, badgeToneClass } from '@api-starter-kit/ui/badge'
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
import type { ColumnDef } from '@tanstack/vue-table'
import { h } from 'vue'

import {
  type AgentMcpCapabilities,
  type AgentMcpServer,
  type AgentMcpTool,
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
}>()
const { t } = useI18n()
const search = ref('')
const executionFilter = ref<string[]>([])
const executionOptions = computed(() => [
  { value: 'direct', label: t('agent_config.mcp_execution_direct') },
  { value: 'confirm', label: t('agent_config.mcp_execution_confirm') },
])
const filteredTools = computed(() => {
  const query = search.value.trim().toLocaleLowerCase()
  return props.tools.filter((tool) => {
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
  }
)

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
      const direct = tool.executionMode === 'direct'
      return h(
        Badge,
        {
          variant: 'outline',
          class: badgeToneClass(direct ? 'success' : 'warning'),
        },
        () =>
          direct ? t('agent_config.mcp_execution_direct') : t('agent_config.mcp_execution_confirm')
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
