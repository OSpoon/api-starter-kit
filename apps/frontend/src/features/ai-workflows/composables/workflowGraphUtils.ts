import { type Connection, type Edge, MarkerType, type Node } from '@vue-flow/core'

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

// Match WorkflowNodeCard widths before Vue Flow has measured the cards.
export function workflowCardWidth(type?: WorkflowNode['type']) {
  return type === 'start' || type === 'condition' ? 520 : 308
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

export function isWorkflowConnectionValid(
  connection: Connection,
  nodeList: Node<WorkflowNodeCardData>[],
  edgeList: Edge[]
): boolean {
  const source = nodeList.find((node) => node.id === connection.source)
  const target = nodeList.find((node) => node.id === connection.target)
  if (!source || !target || source.id === target.id || target.data?.nodeType === 'start')
    return false
  const type = source.data?.nodeType
  if (type === 'end' || type === 'fail') return false
  const handle = connection.sourceHandle ?? null
  const handles =
    type === 'condition' || type === 'loop'
      ? ['true', 'false']
      : type === 'llm' || type === 'tool'
        ? [null, 'error']
        : [null]
  return (
    handles.includes(handle) &&
    !edgeList.some(
      (edge) => edge.source === connection.source && (edge.sourceHandle ?? null) === handle
    )
  )
}

export function computeAutoLayoutPositions(
  nodeList: (Node<WorkflowNodeCardData> & { dimensions?: { width: number; height: number } })[],
  edgeList: Edge[]
): Map<string, { x: number; y: number }> {
  const nodeById = new Map(nodeList.map((node) => [node.id, node]))
  const outgoing = new Map<string, Edge[]>()
  const incoming = new Map<string, Edge[]>()
  for (const edge of edgeList) {
    if (!nodeById.has(edge.source) || !nodeById.has(edge.target)) continue
    outgoing.set(edge.source, [...(outgoing.get(edge.source) ?? []), edge])
    incoming.set(edge.target, [...(incoming.get(edge.target) ?? []), edge])
  }

  const visited = new Set<string>()
  const visiting = new Set<string>()
  const forward = new Map<string, Edge[]>()
  const order: string[] = []
  function visit(id: string) {
    if (visited.has(id)) return
    visited.add(id)
    visiting.add(id)
    for (const edge of outgoing.get(id) ?? []) {
      // Return edges do not advance the main flow's columns.
      if (visiting.has(edge.target)) continue
      forward.set(id, [...(forward.get(id) ?? []), edge])
      visit(edge.target)
    }
    visiting.delete(id)
    order.push(id)
  }
  const roots = nodeList.filter((node) => node.data?.nodeType === 'start' || !incoming.has(node.id))
  for (const node of [...roots, ...nodeList]) visit(node.id)

  const columns = new Map<string, number>()
  for (const id of order.reverse()) {
    const column = columns.get(id) ?? 0
    columns.set(id, column)
    for (const edge of forward.get(id) ?? []) {
      columns.set(edge.target, Math.max(columns.get(edge.target) ?? 0, column + 1))
    }
  }
  const byColumn = new Map<number, typeof nodeList>()
  for (const node of nodeList) {
    const column = columns.get(node.id) ?? 0
    byColumn.set(column, [...(byColumn.get(column) ?? []), node])
  }

  const positions = new Map<string, { x: number; y: number }>()
  let x = 80
  for (const [, nodes] of [...byColumn.entries()].sort(([a], [b]) => a - b)) {
    const branchOrder = (node: (typeof nodes)[number]) => {
      if (node.data?.nodeType === 'fail') return 2
      const handle = incoming.get(node.id)?.[0]?.sourceHandle
      return handle === 'false' || handle === 'error' ? 1 : 0
    }
    nodes.sort((a, b) => branchOrder(a) - branchOrder(b))
    let y = 220
    let width = 320
    for (const node of nodes) {
      positions.set(node.id, { x, y })
      y += (node.dimensions?.height || 600) + 120
      width = Math.max(width, node.dimensions?.width || workflowCardWidth(node.data?.nodeType))
    }
    x += width + 120
  }
  return positions
}

export function formatWorkflowJson(value: string): string {
  try {
    return JSON.stringify(JSON.parse(value), null, 2)
  } catch {
    return value
  }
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
    type: 'workflow',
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
    data: { condition: e.condition, originalLabel: e.label ?? null },
  }))
}

export function mapWorkflowNodesToFlow(
  workflowNodes: WorkflowNode[],
  options: {
    edges?: Edge[]
    availableTools: WorkflowToolOption[]
    getRunStatus: (nodeId: string) => WorkflowNodeCardData['runStatus']
    callbacks: NodeCardCallbacks
  }
): Node<WorkflowNodeCardData>[] {
  const nodes: Node<WorkflowNodeCardData>[] = workflowNodes.map((n) => ({
    id: n.id,
    type: 'workflowCard',
    label: n.label || n.type,
    position: n.position ?? { x: 80, y: 220 },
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
      outputSchema: n.data?.outputSchema
        ? typeof n.data.outputSchema === 'string'
          ? n.data.outputSchema
          : JSON.stringify(n.data.outputSchema, null, 2)
        : '',
      outputSource: n.data?.outputSource === 'details' ? 'details' : 'text',
      maxIterations: String(n.data?.maxIterations ?? 3),
      message: typeof n.data?.message === 'string' ? n.data.message : '',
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

  // Widen overlapping columns without flattening branches or modifying saved coordinates.
  const ordered = [...nodes].sort((a, b) => a.position.x - b.position.x)
  let shift = 0
  for (const [index, node] of ordered.entries()) {
    const { x, y } = node.position
    for (let i = 0; i < index; i++) {
      const previous = ordered[i]!
      // The original 420px grid also needs room for handles on offset branches.
      const gap = x + shift - previous.position.x
      if (gap !== 420 && Math.abs(previous.position.y - y) >= 180) continue
      const right = previous.position.x + workflowCardWidth(previous.data?.nodeType)
      if (right <= x + shift) continue
      if (gap === 0) {
        const positions = computeAutoLayoutPositions(nodes, options.edges ?? [])
        return nodes.map((item) => ({ ...item, position: positions.get(item.id) ?? item.position }))
      }
      shift = right + 120 - x
    }
    node.position = { x: x + shift, y }
  }
  return nodes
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
    if (cardData?.outputSchema?.trim()) {
      try {
        nodeData.outputSchema = JSON.parse(cardData.outputSchema)
      } catch {
        nodeData.outputSchema = cardData.outputSchema
      }
    }
    if (cardData?.outputKey?.trim()) nodeData.outputKey = cardData.outputKey.trim()
  } else if (nodeType === 'tool') {
    nodeData.toolName = cardData?.toolName ?? ''
    if (cardData?.outputSource === 'details') nodeData.outputSource = 'details'
    if (cardData?.argsTemplate?.trim()) nodeData.argsTemplate = cardData.argsTemplate.trim()
    if (cardData?.outputKey?.trim()) nodeData.outputKey = cardData.outputKey.trim()
  } else if (nodeType === 'transform') {
    nodeData.template = cardData?.template ?? ''
    if (cardData?.outputFormat === 'json') nodeData.outputFormat = 'json'
    if (cardData?.outputKey?.trim()) nodeData.outputKey = cardData.outputKey.trim()
  } else if (nodeType === 'loop') {
    nodeData.maxIterations = Number(cardData?.maxIterations ?? 3)
    if (cardData?.outputKey?.trim()) nodeData.outputKey = cardData.outputKey.trim()
  } else if (nodeType === 'fail') {
    nodeData.message = cardData?.message ?? '{{lastError}}'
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
      label:
        e.data?.originalLabel === null
          ? undefined
          : typeof e.label === 'string'
            ? e.label
            : undefined,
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
        label:
          e.data?.originalLabel === null
            ? undefined
            : typeof e.label === 'string'
              ? e.label
              : undefined,
      })),
    },
  }
}
