<script setup lang="ts">
import { usePermission } from '@api-starter-kit/api-client/permission'
import { useAuthStore } from '@api-starter-kit/api-client/stores/auth'
import { Badge, badgeToneClass } from '@api-starter-kit/ui/badge'
import { Button } from '@api-starter-kit/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@api-starter-kit/ui/card'
import ConfirmDialog from '@api-starter-kit/ui/common/ConfirmDialog.vue'
import DataTable from '@api-starter-kit/ui/common/DataTable.vue'
import { Switch } from '@api-starter-kit/ui/switch'
import { Eye, Pencil, Plus, RefreshCw, Trash2 } from '@lucide/vue'
import type { ColumnDef } from '@tanstack/vue-table'
import { h } from 'vue'
import { toast } from 'vue-sonner'

import { useRemoteList } from '@/composables/useRemoteList'
import AgentMcpDialog from '@/features/agent-config/AgentMcpDialog.vue'
import AgentMcpToolsDialog from '@/features/agent-config/AgentMcpToolsDialog.vue'
import {
  type AgentMcpCapabilities,
  type AgentMcpConfigurationDocument,
  type AgentMcpServer,
  type AgentMcpTool,
  type AgentMcpToolExecutionMode,
  discoverAgentMcpTools,
  getAgentMcpConfiguration,
  listAgentMcpServers,
  saveAgentMcpConfiguration,
  updateAgentMcpServer,
} from '@/features/agent-config/api'

type McpRuntimeStatus = 'checking' | 'healthy' | 'failed'
type McpRuntime = {
  status: McpRuntimeStatus
  toolCount: number
  tools: AgentMcpTool[]
  capabilities?: AgentMcpCapabilities
  error?: string
}

const { t } = useI18n()
const auth = useAuthStore()
const { can } = usePermission()
const items = ref<AgentMcpServer[]>([])
const runtime = ref<Record<string, McpRuntime>>({})
const page = ref(1)
const pageCount = ref(1)
const loading = ref(false)
const saving = ref(false)
const updatingEnabledId = ref<string | null>(null)
const configurationOpen = ref(false)
const toolsOpen = ref(false)
const currentConfiguration = ref<AgentMcpConfigurationDocument>({ mcpServers: {} })
const pendingConfiguration = ref<AgentMcpConfigurationDocument | null>(null)
const editingServerName = ref<string | null>(null)
const selectedServer = ref<AgentMcpServer | null>(null)
const selectedRuntime = computed(() =>
  selectedServer.value ? runtime.value[selectedServer.value.id] : undefined
)
const removeOpen = ref(false)
const pendingRemovalNames = ref<string[]>([])

watch(removeOpen, (open) => {
  if (!open && !saving.value) pendingConfiguration.value = null
})

async function checkServer(server: AgentMcpServer) {
  runtime.value[server.id] = { status: 'checking', toolCount: 0, tools: [] }
  try {
    const result = await discoverAgentMcpTools(auth.token, server.id)
    runtime.value[server.id] = {
      status: 'healthy',
      toolCount: result.tools.length,
      tools: result.tools,
      capabilities: result.capabilities,
    }
  } catch (error) {
    runtime.value[server.id] = {
      status: 'failed',
      toolCount: 0,
      tools: [],
      capabilities: { tools: false, resources: false, prompts: false },
      error: error instanceof Error ? error.message : t('agent_config.mcp_health_check_failed'),
    }
  }
}

const { runLoad: load } = useRemoteList(page, async (nextPage, isCurrent) => {
  loading.value = true
  try {
    const result = await listAgentMcpServers(auth.token, nextPage)
    if (!isCurrent()) return
    items.value = result.items
    page.value = result.meta.currentPage
    pageCount.value = result.meta.lastPage
    for (const server of items.value) {
      if (!isCurrent()) return
      if (server.enabled) await checkServer(server)
      else delete runtime.value[server.id]
    }
  } catch (error) {
    if (!isCurrent()) return
    toast.error(error instanceof Error ? error.message : t('agent_config.mcp_load_failed'))
  } finally {
    if (isCurrent()) loading.value = false
  }
})

async function openConfiguration(server: AgentMcpServer | null = null) {
  try {
    currentConfiguration.value = await getAgentMcpConfiguration(auth.token)
    editingServerName.value = server?.name ?? null
    configurationOpen.value = true
  } catch (error) {
    toast.error(error instanceof Error ? error.message : t('agent_config.mcp_load_failed'))
  }
}

function updateToolExecutionMode(toolName: string, mode: AgentMcpToolExecutionMode) {
  const serverId = selectedServer.value?.id
  const state = serverId ? runtime.value[serverId] : undefined
  if (!serverId || !state) return
  runtime.value[serverId] = {
    ...state,
    tools: state.tools.map((tool) =>
      tool.name === toolName ? { ...tool, executionMode: mode } : tool
    ),
  }
}

function saveConfiguration(next: AgentMcpConfigurationDocument) {
  const nextIds = new Set(
    Object.values(next.mcpServers)
      .map((server) => server.id)
      .filter((id): id is string => typeof id === 'string')
  )
  const removedNames = Object.entries(currentConfiguration.value.mcpServers)
    .filter(
      ([name, server]) =>
        !(name in next.mcpServers) && (typeof server.id !== 'string' || !nextIds.has(server.id))
    )
    .map(([name]) => name)
  if (removedNames.length) {
    pendingRemovalNames.value = removedNames
    pendingConfiguration.value = next
    removeOpen.value = true
    return
  }
  void persistConfiguration(next)
}

async function removeServer(name: string) {
  if (saving.value) return
  saving.value = true
  try {
    currentConfiguration.value = await getAgentMcpConfiguration(auth.token)
    if (!(name in currentConfiguration.value.mcpServers)) {
      await load()
      return
    }
    const next = { ...currentConfiguration.value.mcpServers }
    delete next[name]
    saveConfiguration({ mcpServers: next })
  } catch (error) {
    toast.error(error instanceof Error ? error.message : t('agent_config.mcp_load_failed'))
  } finally {
    saving.value = false
  }
}

async function persistConfiguration(configuration: AgentMcpConfigurationDocument) {
  saving.value = true
  try {
    const { items } = await saveAgentMcpConfiguration(auth.token, configuration)
    const idsByName = new Map(items.map(({ name, id }) => [name, id]))
    currentConfiguration.value = {
      mcpServers: Object.fromEntries(
        Object.entries(configuration.mcpServers).map(([name, server]) => {
          const saved = { ...server }
          const id = idsByName.get(name)
          if (id) saved.id = id
          delete saved.env
          delete saved.headers
          if (saved.oauth && typeof saved.oauth === 'object' && !Array.isArray(saved.oauth)) {
            const oauth = { ...(saved.oauth as Record<string, unknown>) }
            delete oauth.clientSecret
            saved.oauth = oauth
          }
          return [name, saved]
        })
      ),
    }
    pendingConfiguration.value = null
    removeOpen.value = false
    configurationOpen.value = false
    await load(1)
    toast.success(t('agent_config.mcp_saved'))
  } catch (error) {
    toast.error(error instanceof Error ? error.message : t('agent_config.mcp_save_failed'))
  } finally {
    saving.value = false
  }
}

async function confirmConfigurationRemoval() {
  if (pendingConfiguration.value) await persistConfiguration(pendingConfiguration.value)
}

async function toggleServer(server: AgentMcpServer, enabled: boolean) {
  updatingEnabledId.value = server.id
  try {
    const updated = await updateAgentMcpServer(auth.token, server.id, enabled)
    updateServer(updated)
    if (updated.enabled) await checkServer(updated)
    else delete runtime.value[updated.id]
    toast.success(t('agent_config.enabled_updated'))
  } catch (error) {
    toast.error(error instanceof Error ? error.message : t('agent_config.mcp_save_failed'))
  } finally {
    updatingEnabledId.value = null
  }
}

function updateServer(server: AgentMcpServer) {
  items.value = items.value.map((item) => (item.id === server.id ? server : item))
  if (selectedServer.value?.id === server.id) selectedServer.value = server
}

function openTools(server: AgentMcpServer) {
  selectedServer.value = server
  toolsOpen.value = true
  void checkServer(server)
}

async function refreshStatus() {
  await load()
}

const columns = computed<ColumnDef<AgentMcpServer>[]>(() => [
  {
    accessorKey: 'name',
    meta: { label: t('agent_config.mcp_name') },
    header: () => t('agent_config.mcp_name'),
    cell: ({ row }) =>
      h(
        'div',
        { class: 'max-w-48 truncate font-medium', title: row.original.name },
        row.original.name
      ),
  },
  {
    id: 'target',
    meta: { label: t('agent_config.mcp_target') },
    header: () => t('agent_config.mcp_target'),
    cell: ({ row }) => {
      const target =
        row.original.type === 'http'
          ? (row.original.url ?? '')
          : [row.original.command ?? '', ...row.original.args].join(' ')
      return h(
        'div',
        { class: 'max-w-72 truncate font-mono text-xs text-muted-foreground', title: target },
        target
      )
    },
  },
  {
    id: 'health',
    meta: { label: t('agent_config.mcp_health') },
    header: () => t('agent_config.mcp_health'),
    cell: ({ row }) => {
      const state = runtime.value[row.original.id]
      const status = state?.status ?? 'unchecked'
      const label =
        status === 'healthy'
          ? 'mcp_health_healthy'
          : status === 'failed'
            ? 'mcp_health_failed'
            : status === 'checking'
              ? 'mcp_health_checking'
              : 'mcp_health_unchecked'
      return h(
        Badge,
        {
          variant: 'outline',
          title: state?.error,
          class: badgeToneClass(
            status === 'healthy'
              ? 'success'
              : status === 'failed'
                ? 'danger'
                : status === 'checking'
                  ? 'info'
                  : 'muted'
          ),
        },
        () => t(`agent_config.${label}`)
      )
    },
  },
  {
    id: 'tools',
    meta: { label: t('agent_config.mcp_tools') },
    header: () => t('agent_config.mcp_tools'),
    cell: ({ row }) =>
      runtime.value[row.original.id]?.status === 'healthy'
        ? runtime.value[row.original.id]!.toolCount
        : '—',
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
          saving.value ||
          updatingEnabledId.value !== null,
        'onUpdate:modelValue': (enabled: boolean) => void toggleServer(row.original, enabled),
      }),
  },
  {
    id: 'actions',
    enableHiding: false,
    meta: { label: t('common.actions') },
    header: () => h('div', { class: 'text-right' }, t('common.actions')),
    cell: ({ row }) =>
      h('div', { class: 'flex items-center justify-end gap-2' }, [
        h(
          Button,
          {
            variant: 'ghost',
            size: 'icon',
            title: t('agent_config.mcp_view_tools'),
            'aria-label': t('agent_config.mcp_view_tools'),
            disabled: !can('agent-config:update') || loading.value || saving.value,
            onClick: () => openTools(row.original),
          },
          () => h(Eye, { class: 'size-4' })
        ),
        h(
          Button,
          {
            variant: 'ghost',
            size: 'icon',
            title: t('agent_config.mcp_edit_server'),
            'aria-label': t('agent_config.mcp_edit_server'),
            disabled: !can('agent-config:update') || loading.value || saving.value,
            onClick: () => void openConfiguration(row.original),
          },
          () => h(Pencil, { class: 'size-4' })
        ),
        h(
          Button,
          {
            variant: 'ghost',
            size: 'icon',
            title: t('agent_config.mcp_remove_server'),
            'aria-label': t('agent_config.mcp_remove_server'),
            disabled: !can('agent-config:update') || loading.value || saving.value,
            onClick: () => removeServer(row.original.name),
          },
          () => h(Trash2, { class: 'size-4 text-destructive' })
        ),
      ]),
  },
])

const removalDescription = computed(() =>
  t('agent_config.mcp_remove_servers_description', { names: pendingRemovalNames.value.join('、') })
)
</script>

<template>
  <Card class="flex min-h-0 flex-1 flex-col">
    <CardHeader class="flex flex-row items-start justify-between gap-4">
      <div class="min-w-0 space-y-1.5">
        <CardTitle>{{ t('agent_config.mcp_title') }}</CardTitle>
        <CardDescription>{{ t('agent_config.mcp_description') }}</CardDescription>
      </div>
      <div class="flex flex-wrap justify-end gap-2">
        <Button
          variant="outline"
          size="sm"
          :disabled="loading || !can('agent-config:update')"
          :aria-label="t('agent_config.mcp_refresh_status')"
          :title="t('agent_config.mcp_refresh_status')"
          @click="refreshStatus"
        >
          <RefreshCw class="size-4" :class="{ 'animate-spin': loading }" />
        </Button>
        <Button
          size="sm"
          :disabled="!can('agent-config:update') || saving"
          @click="openConfiguration"
        >
          <Plus class="size-4" />{{ t('agent_config.mcp_add_server') }}
        </Button>
      </div>
    </CardHeader>
    <CardContent class="flex min-h-0 flex-1 flex-col">
      <DataTable
        :columns="columns"
        :data="items"
        :show-search="false"
        :show-view="false"
        :empty-message="loading ? t('common.loading') : t('agent_config.mcp_empty')"
        :server-pagination="{ page, pageCount }"
        @page-change="load"
      />
    </CardContent>
  </Card>
  <AgentMcpDialog
    v-model:open="configurationOpen"
    :configuration="currentConfiguration"
    :server-name="editingServerName"
    :environment-configured="
      items.find((item) => item.name === editingServerName)?.environmentConfigured ?? false
    "
    :headers-configured="
      items.find((item) => item.name === editingServerName)?.headersConfigured ?? false
    "
    :saving="saving"
    @save="saveConfiguration"
  />
  <AgentMcpToolsDialog
    v-model:open="toolsOpen"
    :server="selectedServer"
    :tools="selectedRuntime?.tools ?? []"
    :capabilities="selectedRuntime?.capabilities"
    :error="selectedRuntime?.error"
    @tool-execution-mode-updated="updateToolExecutionMode"
  />
  <ConfirmDialog
    v-model:open="removeOpen"
    :title="t('agent_config.mcp_remove_servers_title')"
    :description="removalDescription"
    :loading="saving"
    @confirm="confirmConfigurationRemoval"
  />
</template>
