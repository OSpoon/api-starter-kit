import { type Edge, MarkerType, type Node } from '@vue-flow/core'

import type { WorkflowNodeCardData } from '@/features/ai-workflows/components/WorkflowNodeCard.vue'

import type {
  AiWorkflowItem,
  WorkflowEdge,
  WorkflowInputField,
  WorkflowNode,
  WorkflowToolOption,
} from '../api'

export const DEFAULT_EDGE_STYLE = {
  stroke: 'var(--muted-foreground)',
  strokeWidth: 1.75,
}

export type ExpandableNodeField = 'prompt' | 'template' | 'output' | 'argsTemplate'

export type NodeCardCallbacks = {
  onChange: (nodeId: string, patch: Partial<WorkflowNodeCardData>) => void
  onInspectTrace: (nodeId: string) => void
  onExpandField: (nodeId: string, field: ExpandableNodeField) => void
}

/**
 * Strictly compute upstream variables reachable via incoming edges for a specific node.
 * A node NEVER sees its own outputKey or downstream variables.
 */
export function computeUpstreamVariables(
  targetNodeId: string,
  nodeList: Node<WorkflowNodeCardData>[],
  edgeList: Edge[]
): string[] {
  const nodeById = new Map(nodeList.map((n) => [n.id, n]))
  const parents = new Map<string, Array<{ source: string; sourceHandle?: string | null }>>()
  for (const e of edgeList) {
    parents.set(e.target, [
      ...(parents.get(e.target) ?? []),
      { source: e.source, sourceHandle: e.sourceHandle },
    ])
  }

  const visited = new Set<string>()
  const queue = [...(parents.get(targetNodeId) ?? [])]
  let hasUpstreamProducer = false
  let hasErrorEdge = false
  let hasUpstreamConfirm = false
  const vars: string[] = ['prompt']

  while (queue.length > 0) {
    const entry = queue.shift()!
    if (entry.sourceHandle === 'error') {
      hasErrorEdge = true
    }
    const currId = entry.source
    if (visited.has(currId) || currId === targetNodeId) continue
    visited.add(currId)

    const node = nodeById.get(currId)
    if (node?.data) {
      if (node.data.nodeType === 'start' && Array.isArray(node.data.inputSchema)) {
        for (const field of node.data.inputSchema) {
          const key = field.key?.trim()
          if (key && !vars.includes(key)) vars.push(key)
        }
      }
      if (
        node.data.nodeType === 'llm' ||
        node.data.nodeType === 'tool' ||
        node.data.nodeType === 'transform'
      ) {
        hasUpstreamProducer = true
      }
      if (node.data.nodeType === 'confirm') {
        hasUpstreamConfirm = true
      }
      const key = node.data.outputKey?.trim()
      if (key && !vars.includes(key)) {
        vars.push(key)
      }
    }

    for (const p of parents.get(currId) ?? []) {
      if (!visited.has(p.source)) queue.push(p)
    }
  }

  if (hasUpstreamConfirm && !vars.includes('confirmComment')) {
    vars.push('confirmComment')
  }
  if (hasErrorEdge && !vars.includes('lastError')) {
    vars.unshift('lastError')
  }
  if (hasUpstreamProducer) {
    vars.unshift('lastOutput')
  }
  return vars
}

export function refreshUpstreamVariables(
  nodeList: Node<WorkflowNodeCardData>[],
  edgeList: Edge[]
): Node<WorkflowNodeCardData>[] {
  return nodeList.map((node) => ({
    ...node,
    data: node.data
      ? {
          ...node.data,
          upstreamVariables: computeUpstreamVariables(node.id, nodeList, edgeList),
        }
      : node.data,
  }))
}

export function findNonOverlappingPosition(
  nodeList: Node<WorkflowNodeCardData>[],
  preferred: { x: number; y: number }
) {
  let candidate = { ...preferred }
  for (let attempt = 0; attempt < 20; attempt += 1) {
    const collides = nodeList.some(
      (n) =>
        Math.abs(n.position.x - candidate.x) < 340 && Math.abs(n.position.y - candidate.y) < 180
    )
    if (!collides) return candidate
    candidate = { x: candidate.x, y: candidate.y + 240 }
  }
  return candidate
}

export function computeAutoLayoutPositions(
  nodeList: Node<WorkflowNodeCardData>[],
  edgeList: Edge[]
): Map<string, { x: number; y: number }> {
  const COL_GAP = 420
  const ROW_GAP = 260
  const BASE_X = 80
  const BASE_Y = 220

  const nodeById = new Map(nodeList.map((n) => [n.id, n]))
  const outgoing = new Map<string, Edge[]>()
  const incoming = new Map<string, Edge[]>()
  for (const edge of edgeList) {
    if (!nodeById.has(edge.source) || !nodeById.has(edge.target)) continue
    outgoing.set(edge.source, [...(outgoing.get(edge.source) ?? []), edge])
    incoming.set(edge.target, [...(incoming.get(edge.target) ?? []), edge])
  }

  const colOf = new Map<string, number>()
  const roots = nodeList.filter(
    (n) => n.data?.nodeType === 'start' || (incoming.get(n.id)?.length ?? 0) === 0
  )
  const queue: string[] = roots.map((r) => r.id)
  for (const id of queue) colOf.set(id, 0)

  let guard = 0
  while (queue.length > 0 && guard < nodeList.length * 10) {
    guard += 1
    const curr = queue.shift()!
    const currCol = colOf.get(curr) ?? 0
    for (const edge of outgoing.get(curr) ?? []) {
      const nextCol = currCol + 1
      if ((colOf.get(edge.target) ?? -1) < nextCol) {
        colOf.set(edge.target, nextCol)
        queue.push(edge.target)
      }
    }
  }

  let maxCol = Math.max(0, ...colOf.values())
  for (const n of nodeList) {
    if (!colOf.has(n.id)) {
      maxCol += 1
      colOf.set(n.id, maxCol)
    }
  }

  const skippedCols = new Set<number>()
  for (const edge of edgeList) {
    const sCol = colOf.get(edge.source)
    const tCol = colOf.get(edge.target)
    if (sCol !== undefined && tCol !== undefined && tCol - sCol > 1) {
      for (let c = sCol + 1; c < tCol; c += 1) {
        skippedCols.add(c)
      }
    }
  }

  const byCol = new Map<number, Node<WorkflowNodeCardData>[]>()
  for (const n of nodeList) {
    const c = colOf.get(n.id) ?? 0
    byCol.set(c, [...(byCol.get(c) ?? []), n])
  }

  const nextPos = new Map<string, { x: number; y: number }>()
  for (const [col, colNodes] of byCol.entries()) {
    colNodes.sort((a, b) => {
      const aHandle = incoming.get(a.id)?.[0]?.sourceHandle
      const bHandle = incoming.get(b.id)?.[0]?.sourceHandle
      const score = (h?: string | null) =>
        h === 'true' ? -1 : h === 'false' || h === 'error' ? 1 : 0
      return score(aHandle) - score(bHandle)
    })

    const count = colNodes.length
    colNodes.forEach((node, rowIdx) => {
      let y = BASE_Y + (rowIdx - (count - 1) / 2) * ROW_GAP
      if (count === 1 && skippedCols.has(col)) {
        const incHandle = incoming.get(node.id)?.[0]?.sourceHandle
        y = incHandle === 'false' || incHandle === 'error' ? BASE_Y + 150 : BASE_Y - 150
      }
      nextPos.set(node.id, { x: BASE_X + col * COL_GAP, y })
    })
  }

  return nextPos
}

export function mapWorkflowEdgesToFlow(
  workflowEdges: WorkflowEdge[],
  options: {
    branchTrueLabel: string
    branchFalseLabel: string
    activeRunningNodeId?: string | null
  }
): Edge[] {
  return workflowEdges.map((e) => ({
    id: e.id,
    source: e.source,
    target: e.target,
    sourceHandle: e.sourceHandle ?? undefined,
    targetHandle: e.targetHandle ?? undefined,
    type: 'default',
    style:
      e.sourceHandle === 'error'
        ? { stroke: 'var(--destructive)', strokeWidth: 1.75, strokeDasharray: '4 4' }
        : DEFAULT_EDGE_STYLE,
    animated: Boolean(options.activeRunningNodeId && options.activeRunningNodeId === e.target),
    markerEnd: MarkerType.ArrowClosed,
    label:
      e.label ??
      (e.sourceHandle === 'true'
        ? options.branchTrueLabel
        : e.sourceHandle === 'false'
          ? options.branchFalseLabel
          : e.sourceHandle === 'error'
            ? '异常'
            : undefined),
    data: { condition: e.condition },
  }))
}

export function mapWorkflowNodesToFlow(
  workflowNodes: WorkflowNode[],
  options: {
    hasOverlap?: boolean
    availableTools: WorkflowToolOption[]
    getRunStatus: (nodeId: string) => WorkflowNodeCardData['runStatus']
    callbacks: NodeCardCallbacks
  }
): Node<WorkflowNodeCardData>[] {
  return workflowNodes.map((n, index) => ({
    id: n.id,
    type: 'workflowCard',
    label: n.label || n.type,
    position: options.hasOverlap || !n.position ? { x: 80 + index * 420, y: 220 } : n.position,
    data: {
      nodeType: n.type,
      label: n.label || n.type,
      inputSchema: Array.isArray(n.data?.inputSchema)
        ? (n.data.inputSchema as WorkflowInputField[])
        : [],
      prompt: typeof n.data?.prompt === 'string' ? n.data.prompt : '',
      systemPrompt: typeof n.data?.systemPrompt === 'string' ? n.data.systemPrompt : '',
      model: typeof n.data?.model === 'string' ? n.data.model : '',
      temperature:
        typeof n.data?.temperature === 'number' || typeof n.data?.temperature === 'string'
          ? String(n.data.temperature)
          : '',
      responseFormat: n.data?.responseFormat === 'json' ? 'json' : 'text',
      outputKey: typeof n.data?.outputKey === 'string' ? n.data.outputKey : '',
      toolName: typeof n.data?.toolName === 'string' ? n.data.toolName : '',
      argsTemplate: typeof n.data?.argsTemplate === 'string' ? n.data.argsTemplate : '',
      template: typeof n.data?.template === 'string' ? n.data.template : '',
      outputFormat: n.data?.outputFormat === 'json' ? 'json' : 'text',
      timeoutMs:
        typeof n.data?.timeoutMs === 'number' || typeof n.data?.timeoutMs === 'string'
          ? String(n.data.timeoutMs)
          : '',
      retryCount:
        typeof n.data?.retryCount === 'number' || typeof n.data?.retryCount === 'string'
          ? String(n.data.retryCount)
          : '',
      expression: typeof n.data?.expression === 'string' ? n.data.expression : '',
      output: typeof n.data?.output === 'string' ? n.data.output : '{{lastOutput}}',
      error: null,
      runStatus: options.getRunStatus(n.id),
      availableTools: options.availableTools,
      onChange: options.callbacks.onChange,
      onInspectTrace: options.callbacks.onInspectTrace,
      onExpandField: options.callbacks.onExpandField,
    },
  }))
}

function serializeNodeCardData(
  cardData: WorkflowNodeCardData | undefined
): Record<string, unknown> {
  const nodeType = cardData?.nodeType ?? 'llm'
  const nodeData: Record<string, unknown> = {}

  if (nodeType === 'start') {
    if (Array.isArray(cardData?.inputSchema) && cardData.inputSchema.length > 0) {
      nodeData.inputSchema = cardData.inputSchema.filter((f) => f.key.trim())
    }
  } else if (nodeType === 'llm') {
    nodeData.prompt = cardData?.prompt ?? ''
    if (cardData?.systemPrompt?.trim()) nodeData.systemPrompt = cardData.systemPrompt.trim()
    if (cardData?.model?.trim()) nodeData.model = cardData.model.trim()
    if (cardData?.temperature !== undefined && cardData.temperature !== '') {
      const temp = Number(cardData.temperature)
      if (!Number.isNaN(temp)) nodeData.temperature = temp
    }
    if (cardData?.responseFormat === 'json') nodeData.responseFormat = 'json'
    if (cardData?.outputKey?.trim()) nodeData.outputKey = cardData.outputKey.trim()
  } else if (nodeType === 'tool') {
    nodeData.toolName = cardData?.toolName ?? ''
    if (cardData?.argsTemplate?.trim()) nodeData.argsTemplate = cardData.argsTemplate.trim()
    if (cardData?.outputKey?.trim()) nodeData.outputKey = cardData.outputKey.trim()
  } else if (nodeType === 'transform') {
    nodeData.template = cardData?.template ?? ''
    if (cardData?.outputFormat === 'json') nodeData.outputFormat = 'json'
    if (cardData?.outputKey?.trim()) nodeData.outputKey = cardData.outputKey.trim()
  } else if (nodeType === 'condition') {
    nodeData.expression = cardData?.expression ?? ''
  } else if (nodeType === 'confirm') {
    nodeData.prompt = cardData?.prompt ?? ''
  } else if (nodeType === 'end') {
    nodeData.output = cardData?.output ?? '{{lastOutput}}'
  }

  if (nodeType === 'llm' || nodeType === 'tool') {
    if (cardData?.timeoutMs && !Number.isNaN(Number(cardData.timeoutMs))) {
      nodeData.timeoutMs = Number(cardData.timeoutMs)
    }
    if (cardData?.retryCount && !Number.isNaN(Number(cardData.retryCount))) {
      nodeData.retryCount = Number(cardData.retryCount)
    }
  }

  return nodeData
}

export function serializeFlowObjectForSave(flowObj: {
  nodes: Node[]
  edges: Edge[]
  viewport: { x: number; y: number; zoom: number }
}) {
  return {
    nodes: flowObj.nodes.map((n) => {
      const cardData = n.data as WorkflowNodeCardData | undefined
      return {
        id: n.id,
        type: cardData?.nodeType ?? 'llm',
        label: cardData?.label || (typeof n.label === 'string' ? n.label : n.id),
        position: n.position,
        data: serializeNodeCardData(cardData),
      }
    }),
    edges: flowObj.edges.map((e) => ({
      id: e.id,
      source: e.source,
      target: e.target,
      sourceHandle: e.sourceHandle ?? null,
      targetHandle: e.targetHandle ?? null,
      label: typeof e.label === 'string' ? e.label : undefined,
      condition: typeof e.data?.condition === 'string' ? e.data.condition : undefined,
    })),
    viewport: flowObj.viewport,
  }
}

export function buildExportPayload(
  workflow: AiWorkflowItem | null,
  flowObj: { nodes: Node[]; edges: Edge[] }
) {
  return {
    code: workflow?.code ?? 'workflow',
    name: workflow?.name ?? 'workflow',
    graph: {
      nodes: flowObj.nodes.map((n) => {
        const cardData = n.data as WorkflowNodeCardData | undefined
        return {
          id: n.id,
          type: cardData?.nodeType ?? 'llm',
          label: cardData?.label ?? n.id,
          position: n.position,
          data: serializeNodeCardData(cardData),
        }
      }),
      edges: flowObj.edges.map((e) => ({
        id: e.id,
        source: e.source,
        target: e.target,
        sourceHandle: e.sourceHandle ?? null,
        targetHandle: e.targetHandle ?? null,
        label: typeof e.label === 'string' ? e.label : undefined,
      })),
    },
  }
}
