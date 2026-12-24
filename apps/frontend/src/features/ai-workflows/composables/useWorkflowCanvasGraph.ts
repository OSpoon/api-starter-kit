import { useAuthStore } from '@api-starter-kit/api-client/stores/auth'
import { type Connection, type Edge, MarkerType, type Node, type useVueFlow } from '@vue-flow/core'
import { useEventListener } from '@vueuse/core'
import { type Ref, ref, shallowRef } from 'vue'
import { useI18n } from 'vue-i18n'
import { toast } from 'vue-sonner'

import type { WorkflowNodeCardData } from '@/features/ai-workflows/components/WorkflowNodeCard.vue'

import {
  type AiWorkflowItem,
  updateAiWorkflow,
  type WorkflowEdge,
  type WorkflowNode,
  type WorkflowNodeType,
  type WorkflowToolOption,
} from '../api'
import {
  buildExportPayload,
  computeAutoLayoutPositions,
  DEFAULT_EDGE_STYLE,
  type ExpandableNodeField,
  findNonOverlappingPosition,
  isWorkflowConnectionValid,
  mapWorkflowEdgesToFlow,
  mapWorkflowNodesToFlow,
  refreshUpstreamVariables,
  serializeFlowObjectForSave,
} from './workflowGraphUtils'

type GraphSnapshot = {
  nodes: Array<{ id: string; position: { x: number; y: number }; data: WorkflowNodeCardData }>
  edges: Edge[]
}

type VueFlowBindings = Pick<
  ReturnType<typeof useVueFlow>,
  'addEdges' | 'fitView' | 'getNodes' | 'getSelectedEdges' | 'getSelectedNodes' | 'toObject'
>

export type UseWorkflowCanvasGraphOptions = {
  workflow: Ref<AiWorkflowItem | null>
  availableTools: Ref<WorkflowToolOption[]>
  isRunning: () => boolean
  canManage: () => boolean
  vueFlow: VueFlowBindings
  getNodeRunStatus: (nodeId: string) => WorkflowNodeCardData['runStatus']
  onInspectTrace: (nodeId: string) => void
  onExpandField: (nodeId: string, field: ExpandableNodeField) => void
  onCloseContextMenu: () => void
}

function isEditableElement(target: EventTarget | null) {
  if (!(target instanceof HTMLElement)) return false
  const tag = target.tagName
  return tag === 'INPUT' || tag === 'TEXTAREA' || target.isContentEditable
}

export function useWorkflowCanvasGraph(options: UseWorkflowCanvasGraphOptions) {
  const { t } = useI18n()
  const auth = useAuthStore()

  const nodes = shallowRef<Node<WorkflowNodeCardData>[]>([])
  const edges = shallowRef<Edge[]>([])
  const undoStack = shallowRef<GraphSnapshot[]>([])
  const redoStack = shallowRef<GraphSnapshot[]>([])
  const isDirty = ref(false)
  const saving = ref(false)

  function canEdit() {
    return options.canManage() && !options.isRunning()
  }

  function isValidConnection(connection: Connection) {
    return canEdit() && isWorkflowConnectionValid(connection, nodes.value, edges.value)
  }

  const callbacks = {
    onChange: handleNodeFieldChange,
    onInspectTrace: options.onInspectTrace,
    onExpandField: options.onExpandField,
  }

  function captureSnapshot(): GraphSnapshot {
    return {
      nodes: nodes.value.map((n) => ({
        id: n.id,
        position: { ...n.position },
        data: { ...(n.data as WorkflowNodeCardData) },
      })),
      edges: edges.value.map((e) => ({ ...e })),
    }
  }

  function pushHistory() {
    undoStack.value = [...undoStack.value.slice(-29), captureSnapshot()]
    redoStack.value = []
    isDirty.value = true
  }

  function restoreSnapshot(snapshot: GraphSnapshot) {
    const restoredEdges = snapshot.edges.map((e) => ({ ...e }))
    const restoredNodes: Node<WorkflowNodeCardData>[] = snapshot.nodes.map((n) => ({
      id: n.id,
      type: 'workflowCard',
      label: n.data.label,
      position: { ...n.position },
      data: {
        ...n.data,
        availableTools: options.availableTools.value,
        ...callbacks,
      },
    }))
    edges.value = restoredEdges
    nodes.value = refreshUpstreamVariables(restoredNodes, restoredEdges)
    isDirty.value = true
  }

  function handleUndo() {
    if (!canEdit()) return
    const prev = undoStack.value.pop()
    if (!prev) return
    redoStack.value.push(captureSnapshot())
    restoreSnapshot(prev)
  }

  function handleRedo() {
    if (!canEdit()) return
    const next = redoStack.value.pop()
    if (!next) return
    undoStack.value.push(captureSnapshot())
    restoreSnapshot(next)
  }

  function loadGraphFromWorkflow(wf: AiWorkflowItem, activeRunningNodeId?: string | null) {
    const hasOverlap = wf.graph.nodes.some((a, i) =>
      wf.graph.nodes.some(
        (b, j) =>
          i < j &&
          Math.abs((a.position?.x ?? 0) - (b.position?.x ?? 0)) < 320 &&
          Math.abs((a.position?.y ?? 0) - (b.position?.y ?? 0)) < 180
      )
    )

    const loadedEdges = mapWorkflowEdgesToFlow(wf.graph.edges, {
      branchTrueLabel: t('ai_workflows.canvas.branch_true'),
      branchFalseLabel: t('ai_workflows.canvas.branch_false'),
      activeRunningNodeId,
    })

    const loadedNodes = mapWorkflowNodesToFlow(wf.graph.nodes, {
      hasOverlap,
      availableTools: options.availableTools.value,
      getRunStatus: options.getNodeRunStatus,
      callbacks,
    })

    edges.value = loadedEdges
    nodes.value = refreshUpstreamVariables(loadedNodes, loadedEdges)
    isDirty.value = false
  }

  function handleNodeFieldChange(nodeId: string, patch: Partial<WorkflowNodeCardData>) {
    if (!canEdit()) return
    if (
      Object.keys(patch).every((key) => key === 'formValid') &&
      (nodes.value.find((node) => node.id === nodeId)?.data?.formValid ?? true) === patch.formValid
    )
      return
    const updated = nodes.value.map((node) => {
      if (node.id !== nodeId || !node.data) return node
      return {
        ...node,
        label: patch.label ?? node.label,
        data: {
          ...node.data,
          ...patch,
        },
      }
    })
    nodes.value = refreshUpstreamVariables(updated, edges.value)
    if (Object.keys(patch).some((key) => key !== 'formValid')) isDirty.value = true
  }

  function handleConnect(connection: Connection) {
    if (!isValidConnection(connection)) return
    pushHistory()
    const label =
      connection.sourceHandle === 'true'
        ? t('ai_workflows.canvas.branch_true')
        : connection.sourceHandle === 'false'
          ? t('ai_workflows.canvas.branch_false')
          : connection.sourceHandle === 'error'
            ? '异常'
            : undefined
    options.vueFlow.addEdges([
      {
        ...connection,
        id: `e-${connection.source}-${connection.sourceHandle ?? 'out'}-${connection.target}-${Date.now()}`,
        type: 'workflow',
        style:
          connection.sourceHandle === 'error'
            ? { stroke: 'var(--destructive)', strokeWidth: 1.75, strokeDasharray: '4 4' }
            : DEFAULT_EDGE_STYLE,
        markerEnd: MarkerType.ArrowClosed,
        label,
      },
    ])
    setTimeout(() => {
      nodes.value = refreshUpstreamVariables(nodes.value, edges.value)
    }, 0)
  }

  function addNode(type: WorkflowNodeType, label: string, position?: { x: number; y: number }) {
    if (!canEdit()) return
    pushHistory()
    const id = `${type}-${Date.now()}`
    let nextPosition: { x: number; y: number }
    if (position) {
      nextPosition = position
    } else if (nodes.value.length > 0) {
      const rightmost = nodes.value.reduce((best, curr) =>
        curr.position.x > best.position.x ? curr : best
      )
      nextPosition = findNonOverlappingPosition(nodes.value, {
        x: rightmost.position.x + 420,
        y: rightmost.position.y,
      })
    } else {
      nextPosition = { x: 80, y: 220 }
    }

    const nextNodes: Node<WorkflowNodeCardData>[] = [
      ...nodes.value,
      {
        id,
        type: 'workflowCard',
        label,
        position: nextPosition,
        data: {
          nodeType: type,
          label,
          inputSchema: [],
          prompt: '',
          systemPrompt: '',
          model: '',
          temperature: '',
          responseFormat: 'text',
          outputSchema: '',
          outputSource: 'text',
          maxIterations: '3',
          message: '{{lastError}}',
          outputKey: '',
          toolName: '',
          argsTemplate: '',
          template: '',
          outputFormat: 'text',
          timeoutMs: '',
          retryCount: '',
          expression: '',
          output: '{{lastOutput}}',
          error: null,
          runStatus: null,
          availableTools: options.availableTools.value,
          ...callbacks,
        },
      },
    ]
    nodes.value = refreshUpstreamVariables(nextNodes, edges.value)
    options.onCloseContextMenu()
    if (!position) {
      setTimeout(() => options.vueFlow.fitView({ padding: 0.22, duration: 250 }), 30)
    }
  }

  function handleDuplicateNode(nodeId: string) {
    if (!canEdit()) return
    const target = nodes.value.find((n) => n.id === nodeId)
    if (!target?.data || target.data.nodeType === 'start') return
    pushHistory()
    const newId = `${target.data.nodeType}-${Date.now()}`
    const position = findNonOverlappingPosition(nodes.value, {
      x: target.position.x,
      y: target.position.y + 240,
    })
    const nextNodes = [
      ...nodes.value,
      {
        ...target,
        id: newId,
        position,
        data: {
          ...target.data,
          error: null,
          runStatus: null,
          availableTools: options.availableTools.value,
          ...callbacks,
        },
      },
    ]
    nodes.value = refreshUpstreamVariables(nextNodes, edges.value)
    options.onCloseContextMenu()
  }

  function handleDeleteNode(nodeId: string) {
    if (!canEdit()) return
    const target = nodes.value.find((n) => n.id === nodeId)
    if (target?.data?.nodeType === 'start') return
    pushHistory()
    const nextNodes = nodes.value.filter((node) => node.id !== nodeId)
    const nextEdges = edges.value.filter((edge) => edge.source !== nodeId && edge.target !== nodeId)
    edges.value = nextEdges
    nodes.value = refreshUpstreamVariables(nextNodes, nextEdges)
    options.onCloseContextMenu()
  }

  function handleDeleteEdge(edgeId: string) {
    if (!canEdit()) return
    pushHistory()
    const nextEdges = edges.value.filter((edge) => edge.id !== edgeId)
    edges.value = nextEdges
    nodes.value = refreshUpstreamVariables(nodes.value, nextEdges)
    options.onCloseContextMenu()
  }

  function handleDeleteSelection() {
    if (!canEdit()) return
    const nodeIds = new Set(
      options.vueFlow.getSelectedNodes.value
        .filter((node) => node.data?.nodeType !== 'start')
        .map((node) => node.id)
    )
    const edgeIds = new Set(options.vueFlow.getSelectedEdges.value.map((edge) => edge.id))
    if (!nodeIds.size && !edgeIds.size) return
    pushHistory()
    const nextEdges = edges.value.filter(
      (edge) => !edgeIds.has(edge.id) && !nodeIds.has(edge.source) && !nodeIds.has(edge.target)
    )
    edges.value = nextEdges
    nodes.value = refreshUpstreamVariables(
      nodes.value.filter((node) => !nodeIds.has(node.id)),
      nextEdges
    )
    options.onCloseContextMenu()
  }

  function handleNodeDragStart() {
    if (canEdit()) pushHistory()
  }

  function handleAutoLayout() {
    if (!canEdit()) return
    pushHistory()
    const nextPos = computeAutoLayoutPositions(options.vueFlow.getNodes.value, edges.value)
    nodes.value = nodes.value.map((node) => ({
      ...node,
      position: nextPos.get(node.id) ?? node.position,
    }))
    options.onCloseContextMenu()
    setTimeout(() => options.vueFlow.fitView({ padding: 0.2, duration: 280 }), 30)
  }

  function validateWorkflowGraph(): boolean {
    const currentNodes = nodes.value
    const currentEdges = edges.value
    const hasStart = currentNodes.some((n) => n.data?.nodeType === 'start')
    if (!hasStart) {
      toast.error(t('ai_workflows.canvas.validation_missing_start'))
      return false
    }
    const hasEnd = currentNodes.some((n) => n.data?.nodeType === 'end')
    if (!hasEnd) {
      toast.error(t('ai_workflows.canvas.validation_missing_end'))
      return false
    }

    const incomingTargets = new Set(currentEdges.map((e) => e.target))
    const errors = new Map<string, string>()

    for (const node of currentNodes) {
      const data = node.data
      if (!data) continue
      if (data.formValid === false) {
        errors.set(node.id, t('ai_workflows.canvas.validation_node_form'))
        continue
      }
      if (data.nodeType !== 'start' && !incomingTargets.has(node.id)) {
        errors.set(node.id, t('ai_workflows.canvas.validation_orphan_node'))
        continue
      }
      if (data.nodeType === 'llm' && data.outputSchema?.trim()) {
        try {
          const schema: unknown = JSON.parse(data.outputSchema)
          if (!schema || typeof schema !== 'object' || Array.isArray(schema)) throw new Error()
        } catch {
          errors.set(node.id, t('ai_workflows.canvas.validation_output_schema'))
        }
      }
      if (data.nodeType === 'llm' && !data.prompt?.trim()) {
        errors.set(node.id, t('ai_workflows.canvas.validation_prompt_required'))
      } else if (data.nodeType === 'tool') {
        if (!data.toolName?.trim()) {
          errors.set(node.id, t('ai_workflows.canvas.validation_tool_required'))
        } else if (data.argsTemplate?.trim()) {
          try {
            JSON.parse(data.argsTemplate)
          } catch {
            errors.set(node.id, t('ai_workflows.canvas.validation_tool_args_json'))
          }
        }
      } else if (data.nodeType === 'transform') {
        if (!data.template?.trim()) {
          errors.set(node.id, t('ai_workflows.canvas.validation_transform_required'))
        } else if (data.outputFormat === 'json') {
          try {
            JSON.parse(data.template)
          } catch {
            errors.set(node.id, t('ai_workflows.canvas.validation_transform_json'))
          }
        }
      } else if (data.nodeType === 'loop') {
        const limit = Number(data.maxIterations ?? 3)
        if (!Number.isSafeInteger(limit) || limit < 1 || limit > 10) {
          errors.set(node.id, t('ai_workflows.canvas.validation_loop_limit'))
        }
      } else if (data.nodeType === 'condition' && !data.expression?.trim()) {
        errors.set(node.id, t('ai_workflows.canvas.validation_expression_required'))
      } else if (data.nodeType === 'confirm' && !data.prompt?.trim()) {
        errors.set(node.id, t('ai_workflows.canvas.validation_confirm_required'))
      }
    }

    nodes.value = currentNodes.map((node) => ({
      ...node,
      data: node.data
        ? {
            ...node.data,
            error: errors.get(node.id) ?? null,
          }
        : node.data,
    }))

    if (errors.size > 0) {
      const [firstNodeId, firstMessage] = [...errors.entries()][0] ?? []
      if (firstMessage) toast.error(firstMessage)
      if (firstNodeId) {
        options.vueFlow.fitView({ nodes: [firstNodeId], padding: 0.45, duration: 280 })
      }
      return false
    }
    return true
  }

  async function handleSave(skipValidation = false) {
    if (!canEdit()) return
    if (!options.workflow.value) return
    if (!skipValidation && !validateWorkflowGraph()) return
    saving.value = true
    try {
      const flowObj = options.vueFlow.toObject()
      const updated = await updateAiWorkflow(auth.token, options.workflow.value.id, {
        status: options.workflow.value.status,
        graph: serializeFlowObjectForSave(flowObj),
      })
      options.workflow.value = updated
      isDirty.value = false
      toast.success(t('ai_workflows.saved_success'))
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t('ai_workflows.action_failed'))
    } finally {
      saving.value = false
    }
  }

  function handleExportJson() {
    const payload = buildExportPayload(options.workflow.value, options.vueFlow.toObject())
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = `${payload.code}.workflow.json`
    link.click()
    URL.revokeObjectURL(url)
    options.onCloseContextMenu()
    toast.success(t('ai_workflows.canvas.exported_success'))
  }

  async function handleImportJsonFile(event: Event) {
    if (!canEdit()) return
    const input = event.target as HTMLInputElement
    const file = input.files?.[0]
    input.value = ''
    if (!file) return
    try {
      const text = await file.text()
      const parsed = JSON.parse(text) as {
        graph?: { nodes?: WorkflowNode[]; edges?: WorkflowEdge[] }
      }
      const importedNodes = parsed.graph?.nodes
      const importedEdges = parsed.graph?.edges
      if (!Array.isArray(importedNodes) || !Array.isArray(importedEdges)) {
        throw new Error('invalid')
      }
      pushHistory()
      const nextEdges = mapWorkflowEdgesToFlow(importedEdges, {
        branchTrueLabel: t('ai_workflows.canvas.branch_true'),
        branchFalseLabel: t('ai_workflows.canvas.branch_false'),
      })
      const nextNodes = mapWorkflowNodesToFlow(importedNodes, {
        availableTools: options.availableTools.value,
        getRunStatus: () => null,
        callbacks,
      })
      edges.value = nextEdges
      nodes.value = refreshUpstreamVariables(nextNodes, nextEdges)
      isDirty.value = true
      setTimeout(() => options.vueFlow.fitView({ padding: 0.2, duration: 250 }), 30)
      toast.success(t('ai_workflows.canvas.imported_success'))
    } catch {
      toast.error(t('ai_workflows.canvas.import_invalid'))
    }
  }

  useEventListener(window, 'keydown', (event: KeyboardEvent) => {
    if (options.isRunning()) return
    if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 's') {
      event.preventDefault()
      if (options.canManage() && !saving.value) {
        void handleSave(false)
      }
      return
    }

    if (isEditableElement(event.target)) return

    if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'z') {
      event.preventDefault()
      if (event.shiftKey) handleRedo()
      else handleUndo()
      return
    }

    if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'd') {
      const selectedNode = options.vueFlow.getSelectedNodes.value[0]
      if (selectedNode && options.canManage()) {
        event.preventDefault()
        handleDuplicateNode(selectedNode.id)
      }
      return
    }

    if (event.key === 'Delete' || event.key === 'Backspace') {
      if (!canEdit()) return
      event.preventDefault()
      handleDeleteSelection()
    }
  })

  return {
    nodes,
    edges,
    undoStack,
    redoStack,
    isDirty,
    saving,
    loadGraphFromWorkflow,
    handleNodeFieldChange,
    handleConnect,
    isValidConnection,
    handleDeleteSelection,
    handleNodeDragStart,
    addNode,
    handleDuplicateNode,
    handleDeleteNode,
    handleDeleteEdge,
    handleAutoLayout,
    handleUndo,
    handleRedo,
    validateWorkflowGraph,
    handleSave,
    handleExportJson,
    handleImportJsonFile,
  }
}
