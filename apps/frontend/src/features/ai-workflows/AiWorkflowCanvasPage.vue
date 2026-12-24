<script setup lang="ts">
import '@vue-flow/core/dist/style.css'
import '@vue-flow/core/dist/theme-default.css'
import '@vue-flow/minimap/dist/style.css'

import { usePermission } from '@api-starter-kit/api-client/permission'
import { useAuthStore } from '@api-starter-kit/api-client/stores/auth'
import { Button } from '@api-starter-kit/ui/button'
import PageShell from '@api-starter-kit/ui/common/PageShell.vue'
import {
  ArrowLeft,
  Braces,
  Flag,
  GitBranch,
  Loader2,
  ShieldCheck,
  Sparkles,
  Square,
  Wrench,
} from '@lucide/vue'
import { Background } from '@vue-flow/background'
import {
  type EdgeMouseEvent,
  MarkerType,
  type NodeMouseEvent,
  useVueFlow,
  VueFlow,
} from '@vue-flow/core'
import { MiniMap } from '@vue-flow/minimap'
import { computed, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from 'vue-router'
import { toast } from 'vue-sonner'

import WorkflowCanvasDialogs from '@/features/ai-workflows/components/WorkflowCanvasDialogs.vue'
import WorkflowCanvasDock from '@/features/ai-workflows/components/WorkflowCanvasDock.vue'
import WorkflowContextMenu, {
  type WorkflowContextMenuState,
  type WorkflowNodeMenuItem,
} from '@/features/ai-workflows/components/WorkflowContextMenu.vue'
import WorkflowEdge from '@/features/ai-workflows/components/WorkflowEdge.vue'
import WorkflowNodeCard, {
  type WorkflowNodeCardData,
} from '@/features/ai-workflows/components/WorkflowNodeCard.vue'
import WorkflowRunPanel from '@/features/ai-workflows/components/WorkflowRunPanel.vue'
import WorkflowVersionPanel from '@/features/ai-workflows/components/WorkflowVersionPanel.vue'
import { useWorkflowCanvasGraph } from '@/features/ai-workflows/composables/useWorkflowCanvasGraph'
import { useWorkflowExecution } from '@/features/ai-workflows/composables/useWorkflowExecution'
import {
  DEFAULT_EDGE_STYLE,
  type ExpandableNodeField,
} from '@/features/ai-workflows/composables/workflowGraphUtils'

import {
  type AiWorkflowItem,
  type AiWorkflowVersionItem,
  getAiWorkflow,
  listAiWorkflowRuns,
  listAiWorkflowVersions,
  listWorkflowTools,
  publishAiWorkflow,
  rollbackAiWorkflow,
  updateAiWorkflow,
  type WorkflowToolOption,
} from './api'

const { t } = useI18n()
const route = useRoute()
const router = useRouter()
const auth = useAuthStore()
const { can } = usePermission()
const vueFlow = useVueFlow()

const canvasRef = ref<HTMLElement | null>(null)
const importInputRef = ref<HTMLInputElement | null>(null)
const workflowId = computed(() => Number(route.params.id))
const workflow = ref<AiWorkflowItem | null>(null)
const availableTools = ref<WorkflowToolOption[]>([])
const versions = ref<AiWorkflowVersionItem[]>([])
const versionPanelOpen = ref(false)
const publishDialogOpen = ref(false)
const publishing = ref(false)
const rollingBack = ref(false)
const contextMenu = ref<WorkflowContextMenuState>({ open: false })
const expandedEditor = ref<{ nodeId: string; field: ExpandableNodeField } | null>(null)
const runDialogOpen = ref(false)
const leaveConfirmOpen = ref(false)

function closeContextMenu() {
  contextMenu.value = { open: false }
}

const graph = useWorkflowCanvasGraph({
  workflow,
  availableTools,
  isRunning: () => execution.running.value,
  canManage: () => can('ai-workflows:manage'),
  vueFlow,
  getNodeRunStatus: (nodeId) => execution.getNodeRunStatus(nodeId),
  onInspectTrace: (nodeId) => execution.handleInspectTrace(nodeId),
  onExpandField: (nodeId, field) => {
    expandedEditor.value = { nodeId, field }
  },
  onCloseContextMenu: closeContextMenu,
})

const execution = useWorkflowExecution({
  workflowId,
  workflow,
  nodes: graph.nodes,
  edges: graph.edges,
  onSaveBeforeRun: () => graph.handleSave(false),
  onCloseContextMenu: closeContextMenu,
})

const { nodes, edges, undoStack, redoStack, isDirty, saving } = graph
const {
  runs,
  activeRun,
  inspectedNodeId,
  inspectedTrace,
  pendingConfirmationPrompt,
  running,
  runningRunId,
  cancelling,
  runningNodeLabel,
  liveTrace,
  runPanelOpen,
} = execution

const expandedEditorNode = computed(() =>
  expandedEditor.value
    ? (nodes.value.find((n) => n.id === expandedEditor.value?.nodeId) ?? null)
    : null
)

const startInputSchema = computed(() => {
  const startNode = nodes.value.find((n) => n.data?.nodeType === 'start')
  return startNode?.data?.inputSchema ?? []
})

const nodeMenuItems = computed<WorkflowNodeMenuItem[]>(() => [
  { type: 'llm', label: t('ai_workflows.canvas.node_llm'), icon: Sparkles },
  { type: 'tool', label: t('ai_workflows.canvas.node_tool'), icon: Wrench },
  { type: 'transform', label: t('ai_workflows.canvas.node_transform'), icon: Braces },
  { type: 'loop', label: t('ai_workflows.canvas.node_loop'), icon: GitBranch },
  { type: 'fail', label: t('ai_workflows.canvas.node_fail'), icon: Flag },
  { type: 'condition', label: t('ai_workflows.canvas.node_condition'), icon: GitBranch },
  { type: 'confirm', label: t('ai_workflows.canvas.node_confirm'), icon: ShieldCheck },
  { type: 'end', label: t('ai_workflows.canvas.node_end'), icon: Flag },
])

function getRelativeCoords(event: MouseEvent) {
  const rect = canvasRef.value?.getBoundingClientRect()
  if (!rect) return { x: event.clientX, y: event.clientY }
  return {
    x: Math.min(Math.max(8, event.clientX - rect.left), rect.width - 210),
    y: Math.min(Math.max(8, event.clientY - rect.top), rect.height - 320),
  }
}

function handlePaneContextMenu(event: MouseEvent) {
  event.preventDefault()
  if (running.value) return
  const { x, y } = getRelativeCoords(event)
  const flowPosition = vueFlow.screenToFlowCoordinate({ x: event.clientX, y: event.clientY })
  contextMenu.value = { open: true, kind: 'pane', x, y, flowPosition }
}

function handleNodeContextMenu({ event, node }: NodeMouseEvent) {
  event.preventDefault()
  if (running.value) return
  const { x, y } = getRelativeCoords(event as MouseEvent)
  const nodeType = (node.data as WorkflowNodeCardData | undefined)?.nodeType ?? 'llm'
  if (nodeType === 'start' || !can('ai-workflows:manage')) {
    closeContextMenu()
    return
  }
  contextMenu.value = { open: true, kind: 'node', x, y, nodeId: node.id, nodeType }
}

function handleEdgeContextMenu({ event, edge }: EdgeMouseEvent) {
  event.preventDefault()
  if (running.value || !can('ai-workflows:manage')) return
  const { x, y } = getRelativeCoords(event as MouseEvent)
  contextMenu.value = { open: true, kind: 'edge', x, y, edgeId: edge.id }
}

async function loadData() {
  try {
    const [wf, runList, tools, versionList] = await Promise.all([
      getAiWorkflow(auth.token, workflowId.value),
      listAiWorkflowRuns(auth.token, workflowId.value),
      listWorkflowTools(auth.token).catch(() => [] as WorkflowToolOption[]),
      listAiWorkflowVersions(auth.token, workflowId.value).catch(
        () => [] as AiWorkflowVersionItem[]
      ),
    ])
    workflow.value = wf
    availableTools.value = tools
    versions.value = versionList
    execution.setRuns(runList)
    const activeRunningNodeId =
      execution.activeRun.value?.status === 'running'
        ? execution.activeRun.value.currentNodeId
        : null
    graph.loadGraphFromWorkflow(wf, activeRunningNodeId)
    if (route.query.run === '1' && can('ai-workflows:run')) {
      void router.replace({ name: 'ai-workflow-canvas', params: { id: wf.id } })
      openRunDialog()
    }
  } catch (error) {
    toast.error(error instanceof Error ? error.message : t('ai_workflows.load_failed'))
  }
}

async function handleToggleWorkflowStatus() {
  if (!workflow.value || !can('ai-workflows:manage')) return
  const nextStatus = workflow.value.status === 'enabled' ? 'disabled' : 'enabled'
  try {
    const updated = await updateAiWorkflow(auth.token, workflow.value.id, { status: nextStatus })
    workflow.value = updated
    toast.success(
      nextStatus === 'enabled'
        ? t('ai_workflows.toggled_enabled')
        : t('ai_workflows.toggled_disabled')
    )
  } catch (error) {
    toast.error(error instanceof Error ? error.message : t('ai_workflows.action_failed'))
  }
}

function openPublishDialog() {
  if (!graph.validateWorkflowGraph()) return
  publishDialogOpen.value = true
}

async function handleConfirmPublish(note: string) {
  if (!workflow.value) return
  publishing.value = true
  try {
    await graph.handleSave(false)
    const updated = await publishAiWorkflow(auth.token, workflow.value.id, note)
    workflow.value = updated
    versions.value = await listAiWorkflowVersions(auth.token, workflow.value.id)
    publishDialogOpen.value = false
    toast.success(
      t('ai_workflows.canvas.published_version_success', { version: updated.publishedVersion })
    )
  } catch (error) {
    toast.error(error instanceof Error ? error.message : t('ai_workflows.action_failed'))
  } finally {
    publishing.value = false
  }
}

async function handleRollback(version: number, publish: boolean) {
  if (!workflow.value) return
  rollingBack.value = true
  try {
    const updated = await rollbackAiWorkflow(auth.token, workflow.value.id, version, publish)
    workflow.value = updated
    graph.loadGraphFromWorkflow(updated, null)
    toast.success(
      publish
        ? t('ai_workflows.canvas.rollback_live_success', { version })
        : t('ai_workflows.canvas.rollback_draft_success', { version })
    )
  } catch (error) {
    toast.error(error instanceof Error ? error.message : t('ai_workflows.action_failed'))
  } finally {
    rollingBack.value = false
  }
}

function openRunDialog() {
  if (!validateForRun()) return
  runDialogOpen.value = true
}

function validateForRun() {
  return graph.validateWorkflowGraph()
}

async function handleExecuteRun(payload: {
  prompt: string
  extraJson: string
  customFields: Record<string, unknown>
}) {
  await execution.executeRunWithInput(payload, () => {
    runDialogOpen.value = false
  })
}

function triggerImportJson() {
  closeContextMenu()
  importInputRef.value?.click()
}

function handleBackToList() {
  if (isDirty.value) {
    leaveConfirmOpen.value = true
    return
  }
  void router.push({ name: 'ai-workflows' })
}

onMounted(loadData)
</script>

<template>
  <PageShell
    :title="workflow?.name ?? t('ai_workflows.canvas.fallback_title')"
    :description="
      workflow
        ? `${workflow.description || t('ai_workflows.canvas.fallback_description')} · 线上快照 v${workflow.publishedVersion ?? workflow.version}${workflow.hasUnpublishedChanges || isDirty ? '（草稿有未发布改动）' : ''}`
        : t('ai_workflows.canvas.fallback_description')
    "
  >
    <template #actions>
      <Button variant="outline" size="sm" @click="handleBackToList">
        <ArrowLeft class="mr-1.5 size-4" />
        {{ t('ai_workflows.canvas.back_to_list') }}
      </Button>
    </template>

    <!-- Full-bleed Infinite Canvas -->
    <div
      ref="canvasRef"
      class="relative h-[calc(100vh-12rem)] min-h-[560px] w-full overflow-hidden rounded-2xl border bg-muted/15"
      @click="closeContextMenu"
    >
      <VueFlow
        v-model:nodes="nodes"
        v-model:edges="edges"
        :min-zoom="0.15"
        :nodes-draggable="!running && can('ai-workflows:manage')"
        :nodes-connectable="!running && can('ai-workflows:manage')"
        :delete-key-code="null"
        :default-edge-options="{
          type: 'workflow',
          style: DEFAULT_EDGE_STYLE,
          markerEnd: MarkerType.ArrowClosed,
        }"
        fit-view-on-init
        @connect="graph.handleConnect"
        @node-drag-start="graph.handleNodeDragStart"
        @selection-drag-start="graph.handleNodeDragStart"
        @pane-click="closeContextMenu"
        @pane-context-menu="handlePaneContextMenu"
        @node-context-menu="handleNodeContextMenu"
        @edge-context-menu="handleEdgeContextMenu"
      >
        <template #edge-workflow="edgeProps">
          <WorkflowEdge v-bind="edgeProps" />
        </template>
        <template #node-workflowCard="nodeProps">
          <WorkflowNodeCard
            :id="nodeProps.id"
            :is-valid-connection="graph.isValidConnection"
            :data="{ ...nodeProps.data, locked: running || !can('ai-workflows:manage') }"
            :selected="nodeProps.selected"
          />
        </template>
        <Background :gap="22" :size="1.2" />
        <MiniMap position="bottom-right" pannable zoomable />
      </VueFlow>

      <WorkflowContextMenu
        :menu="contextMenu"
        :node-menu-items="nodeMenuItems"
        :can-manage="can('ai-workflows:manage')"
        @add-node="(type, label, pos) => graph.addNode(type, label, pos)"
        @auto-layout="graph.handleAutoLayout"
        @fit-view="
          () => {
            vueFlow.fitView({ padding: 0.22, duration: 250 })
            closeContextMenu()
          }
        "
        @export-json="graph.handleExportJson"
        @import-json="triggerImportJson"
        @duplicate-node="graph.handleDuplicateNode"
        @delete-node="graph.handleDeleteNode"
        @delete-edge="graph.handleDeleteEdge"
      />

      <WorkflowVersionPanel
        :open="versionPanelOpen"
        :versions="versions"
        :published-version="workflow?.publishedVersion ?? null"
        :can-manage="can('ai-workflows:manage')"
        :rolling-back="rollingBack"
        @close="versionPanelOpen = false"
        @rollback="handleRollback"
      />

      <!-- Live Running Status Banner (Top-Center) with Stop/Cancel -->
      <div
        v-if="running"
        class="absolute top-3 left-1/2 z-20 flex -translate-x-1/2 items-center gap-2 rounded-full border bg-card/95 py-1 pr-2 pl-3.5 text-xs font-medium shadow-md backdrop-blur"
      >
        <Loader2 class="size-3.5 animate-spin text-primary" />
        <span>{{
          runningNodeLabel
            ? t('ai_workflows.canvas.running_node', { label: runningNodeLabel })
            : t('ai_workflows.canvas.running_starting')
        }}</span>
        <Button
          v-if="runningRunId"
          type="button"
          size="sm"
          variant="destructive"
          class="ml-1 h-6 rounded-full px-2.5 text-[11px]"
          :disabled="cancelling"
          @click="execution.handleCancelRun"
        >
          <Square class="mr-1 size-3 fill-current" />
          {{
            cancelling ? t('ai_workflows.canvas.stopping_run') : t('ai_workflows.canvas.stop_run')
          }}
        </Button>
      </div>

      <WorkflowRunPanel
        v-model:open="runPanelOpen"
        :runs="runs"
        :active-run="activeRun"
        :running="running"
        :live-trace="liveTrace"
        :inspected-node-id="inspectedNodeId"
        :inspected-trace="inspectedTrace"
        :pending-confirmation-prompt="pendingConfirmationPrompt"
        @select-run="execution.selectRun"
        @select-node="(nodeId) => (inspectedNodeId = nodeId)"
        @resume="(approved, comment) => execution.handleResume(approved, comment)"
      />

      <WorkflowCanvasDock
        :workflow-status="workflow?.status ?? null"
        :node-menu-items="nodeMenuItems"
        :can-manage="can('ai-workflows:manage')"
        :can-run="can('ai-workflows:run')"
        :running="running"
        :saving="saving"
        :publishing="publishing"
        :is-dirty="isDirty"
        :has-unpublished-changes="Boolean(workflow?.hasUnpublishedChanges || isDirty)"
        :can-undo="undoStack.length > 0"
        :can-redo="redoStack.length > 0"
        :can-delete="
          vueFlow.getSelectedNodes.value.some((node) => node.data?.nodeType !== 'start') ||
          vueFlow.getSelectedEdges.value.length > 0
        "
        @add-node="(type, label) => graph.addNode(type, label)"
        @undo="graph.handleUndo"
        @redo="graph.handleRedo"
        @delete-selection="graph.handleDeleteSelection"
        @auto-layout="graph.handleAutoLayout"
        @zoom-out="vueFlow.zoomOut({ duration: 180 })"
        @zoom-in="vueFlow.zoomIn({ duration: 180 })"
        @fit-view="vueFlow.fitView({ padding: 0.22, duration: 250 })"
        @toggle-status="handleToggleWorkflowStatus"
        @save="graph.handleSave(false)"
        @publish="openPublishDialog"
        @toggle-versions="versionPanelOpen = !versionPanelOpen"
        @run="openRunDialog"
      />
    </div>

    <WorkflowCanvasDialogs
      v-model:run-dialog-open="runDialogOpen"
      v-model:publish-dialog-open="publishDialogOpen"
      v-model:leave-confirm-open="leaveConfirmOpen"
      :expanded-editor-node="expandedEditorNode"
      :expanded-editor-field="expandedEditor?.field ?? 'prompt'"
      :start-input-schema="startInputSchema"
      :publishing="publishing"
      :running="running"
      @close-field-editor="expandedEditor = null"
      @update-node-field="
        (nodeId, field, value) => graph.handleNodeFieldChange(nodeId, { [field]: value })
      "
      @execute-run="handleExecuteRun"
      @confirm-publish="handleConfirmPublish"
      @confirm-leave="
        () => {
          leaveConfirmOpen = false
          router.push({ name: 'ai-workflows' })
        }
      "
    />

    <!-- Hidden JSON Import Input -->
    <input
      ref="importInputRef"
      type="file"
      accept="application/json,.json"
      class="hidden"
      @change="graph.handleImportJsonFile"
    />
  </PageShell>
</template>
