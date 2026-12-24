import type { Connection, Node } from '@vue-flow/core'
import { effectScope, nextTick, ref } from 'vue'
import { describe, expect, it, vi } from 'vitest'

vi.mock('@api-starter-kit/api-client/stores/auth', () => ({
  useAuthStore: () => ({ token: null }),
}))
vi.mock('vue-i18n', () => ({ useI18n: () => ({ t: (key: string) => key }) }))
vi.mock('@/features/ai-workflows/api', () => ({ updateAiWorkflow: vi.fn() }))

import type { WorkflowNodeCardData } from '@/features/ai-workflows/components/WorkflowNodeCard.vue'
import {
  useWorkflowCanvasGraph,
  type UseWorkflowCanvasGraphOptions,
} from '@/features/ai-workflows/composables/useWorkflowCanvasGraph'
import { isWorkflowConnectionValid } from '@/features/ai-workflows/composables/workflowGraphUtils'

function fixture() {
  const scope = effectScope()
  const canManage = ref(true)
  const running = ref(false)
  const flow = {
    addEdges: (edges: unknown[]) => {
      graph.edges.value = [...graph.edges.value, ...edges] as typeof graph.edges.value
    },
    fitView: vi.fn(),
    getNodes: ref([]),
    getSelectedNodes: ref([]),
    getSelectedEdges: ref([]),
    toObject: vi.fn(),
  } as unknown as UseWorkflowCanvasGraphOptions['vueFlow']
  const graph = scope.run(() =>
    useWorkflowCanvasGraph({
      workflow: ref(null),
      availableTools: ref([]),
      isRunning: () => running.value,
      canManage: () => canManage.value,
      vueFlow: flow,
      getNodeRunStatus: () => null,
      onInspectTrace: vi.fn(),
      onExpandField: vi.fn(),
      onCloseContextMenu: vi.fn(),
    })
  )!
  graph.nodes.value = [
    ['start', 'start'],
    ['model', 'llm'],
    ['query', 'tool'],
    ['end', 'end'],
    ['branch', 'condition'],
    ['failed', 'fail'],
  ].map(([id, type]) => ({
    id: id!,
    position: { x: 0, y: 0 },
    data: { nodeType: type, label: id },
  })) as Node<WorkflowNodeCardData>[]
  return { scope, graph, flow, canManage, running }
}

function connection(
  source: string,
  target: string,
  sourceHandle: string | null = null
): Connection {
  return { source, target, sourceHandle, targetHandle: null }
}

describe('Workflow editing', () => {
  it('connects normal/error/condition outputs and rejects duplicate ports and invalid endpoints', () => {
    const { scope, graph } = fixture()
    try {
      graph.handleConnect(connection('model', 'query', 'error'))
      expect(graph.edges.value[0]?.sourceHandle).toBe('error')
      graph.handleConnect(connection('model', 'end', 'error'))
      expect(graph.edges.value).toHaveLength(1)
      graph.handleConnect(connection('model', 'query'))
      expect(graph.edges.value).toHaveLength(2)
      expect(graph.undoStack.value).toHaveLength(2)
      expect(isWorkflowConnectionValid(connection('query', 'start'), graph.nodes.value, [])).toBe(
        false
      )
      expect(isWorkflowConnectionValid(connection('model', 'model'), graph.nodes.value, [])).toBe(
        false
      )
      expect(isWorkflowConnectionValid(connection('end', 'query'), graph.nodes.value, [])).toBe(
        false
      )
      expect(isWorkflowConnectionValid(connection('failed', 'query'), graph.nodes.value, [])).toBe(
        false
      )
      expect(isWorkflowConnectionValid(connection('branch', 'query'), graph.nodes.value, [])).toBe(
        false
      )
      expect(
        isWorkflowConnectionValid(connection('branch', 'query', 'true'), graph.nodes.value, [])
      ).toBe(true)
      graph.handleDeleteEdge(graph.edges.value[0]!.id)
      expect(graph.edges.value).toHaveLength(1)
      graph.handleUndo()
      expect(graph.edges.value).toHaveLength(2)
      expect(graph.edges.value[0]?.sourceHandle).toBe('error')
    } finally {
      scope.stop()
    }
  })

  it('restores node position after dragging and undoing', () => {
    const { scope, graph } = fixture()
    try {
      graph.handleNodeDragStart()
      graph.nodes.value[1]!.position = { x: 400, y: 200 }
      graph.handleUndo()
      expect(graph.nodes.value[1]!.position).toEqual({ x: 0, y: 0 })
      graph.handleRedo()
      expect(graph.nodes.value[1]!.position).toEqual({ x: 400, y: 200 })
    } finally {
      scope.stop()
    }
  })

  it('deletes selected nodes and attached edges in one undo step while protecting start', async () => {
    const { scope, graph, flow } = fixture()
    try {
      await nextTick()
      graph.edges.value = [
        { id: 'a', source: 'start', target: 'model' },
        { id: 'b', source: 'model', target: 'query', sourceHandle: 'error' },
        { id: 'c', source: 'query', target: 'end' },
      ]
      flow.getSelectedNodes.value = graph.nodes.value.slice(
        0,
        3
      ) as typeof flow.getSelectedNodes.value
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Delete', bubbles: true }))
      expect(graph.nodes.value.map((node) => node.id)).toEqual(['start', 'end', 'branch', 'failed'])
      expect(graph.edges.value).toHaveLength(0)
      expect(graph.undoStack.value).toHaveLength(1)
      graph.handleUndo()
      expect(graph.nodes.value).toHaveLength(6)
      expect(graph.edges.value).toHaveLength(3)
    } finally {
      scope.stop()
    }
  })

  it('blocks mutations for read-only and running canvases', () => {
    const { scope, graph, canManage, running } = fixture()
    try {
      for (const state of ['readonly', 'running']) {
        canManage.value = state !== 'readonly'
        running.value = state === 'running'
        graph.addNode('tool', 'new')
        graph.handleDeleteNode('query')
        graph.handleConnect(connection('model', 'query'))
        graph.handleNodeFieldChange('model', { prompt: 'changed' })
        graph.handleNodeDragStart()
        expect(graph.nodes.value).toHaveLength(6)
        expect(graph.edges.value).toHaveLength(0)
        expect(graph.nodes.value[1]?.data?.prompt).toBeUndefined()
        expect(graph.undoStack.value).toHaveLength(0)
      }
    } finally {
      scope.stop()
    }
  })
  it('tracks form validation without making an untouched canvas dirty', () => {
    const { scope, graph } = fixture()
    try {
      graph.handleNodeFieldChange('start', { formValid: false })
      expect(graph.isDirty.value).toBe(false)
      expect(graph.validateWorkflowGraph()).toBe(false)
      expect(graph.nodes.value[0]?.data?.error).toBe('ai_workflows.canvas.validation_node_form')
    } finally {
      scope.stop()
    }
  })
})
