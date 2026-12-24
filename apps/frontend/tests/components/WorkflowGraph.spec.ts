import { describe, expect, it } from 'vitest'

import type { WorkflowNode } from '@/features/ai-workflows/api'
import {
  computeAutoLayoutPositions,
  formatWorkflowJson,
  mapWorkflowNodesToFlow,
  mapWorkflowEdgesToFlow,
  serializeFlowObjectForSave,
} from '@/features/ai-workflows/composables/workflowGraphUtils'

describe('Workflow graph', () => {
  it('preserves structured tool, schema, loop and failure configuration across canvas saves', () => {
    const nodes: WorkflowNode[] = [
      {
        id: 'model',
        type: 'llm',
        position: { x: 0, y: 0 },
        data: {
          prompt: 'Generate JSON',
          responseFormat: 'json',
          outputSchema: { type: 'object', required: ['sql'] },
        },
      },
      {
        id: 'query',
        type: 'tool',
        position: { x: 420, y: 0 },
        data: {
          toolName: 'execute_nl2sql_query',
          outputSource: 'details',
          argsTemplate: '{}',
          outputKey: 'queryResult',
        },
      },
      {
        id: 'retry',
        type: 'loop',
        position: { x: 840, y: 0 },
        data: { maxIterations: 3, outputKey: 'attempts' },
      },
      {
        id: 'failed',
        type: 'fail',
        position: { x: 1260, y: 0 },
        data: { message: 'Failed: {{lastError}}' },
      },
    ]
    const flow = mapWorkflowNodesToFlow(nodes, {
      availableTools: [],
      getRunStatus: () => null,
      callbacks: { onChange: () => {}, onInspectTrace: () => {}, onExpandField: () => {} },
    })
    const saved = serializeFlowObjectForSave({
      nodes: flow,
      edges: [],
      viewport: { x: 0, y: 0, zoom: 1 },
    })
    expect(saved.nodes[0]?.data.outputSchema).toEqual(nodes[0]?.data.outputSchema)
    expect(saved.nodes[1]?.data).toMatchObject({
      outputSource: 'details',
      outputKey: 'queryResult',
    })
    expect(saved.nodes[2]?.data).toEqual({ maxIterations: 3, outputKey: 'attempts' })
    expect(saved.nodes[3]?.data).toEqual({ message: 'Failed: {{lastError}}' })
  })

  it('keeps a repair cycle within finite layout columns', () => {
    const nodes = [
      { id: 'start', position: { x: 0, y: 0 }, data: { nodeType: 'start' } },
      { id: 'retry', position: { x: 0, y: 0 }, data: { nodeType: 'loop' } },
      { id: 'query', position: { x: 0, y: 0 }, data: { nodeType: 'tool' } },
    ] as Parameters<typeof computeAutoLayoutPositions>[0]
    const positions = computeAutoLayoutPositions(nodes, [
      { id: 'a', source: 'start', target: 'retry' },
      { id: 'b', source: 'retry', target: 'query' },
      { id: 'c', source: 'query', target: 'retry' },
    ])
    expect(positions.size).toBe(3)
    expect(Math.max(...[...positions.values()].map((position) => position.x))).toBeLessThan(1000)
  })
  it('lays out merges after both branches and separates tall cards using measured dimensions', () => {
    const nodes = [
      { id: 'start', data: { nodeType: 'start' }, dimensions: { width: 320, height: 100 } },
      { id: 'choice', data: { nodeType: 'condition' }, dimensions: { width: 320, height: 200 } },
      { id: 'select', data: { nodeType: 'llm' }, dimensions: { width: 500, height: 900 } },
      { id: 'fail', data: { nodeType: 'fail' }, dimensions: { width: 320, height: 180 } },
      { id: 'merge', data: { nodeType: 'tool' }, dimensions: { width: 320, height: 400 } },
    ].map((node) => ({ ...node, position: { x: 0, y: 0 } })) as Parameters<
      typeof computeAutoLayoutPositions
    >[0]
    const positions = computeAutoLayoutPositions(nodes, [
      { id: 'a', source: 'start', target: 'choice' },
      { id: 'b', source: 'choice', sourceHandle: 'true', target: 'merge' },
      { id: 'c', source: 'choice', sourceHandle: 'false', target: 'select' },
      { id: 'd', source: 'choice', sourceHandle: 'error', target: 'fail' },
      { id: 'e', source: 'select', target: 'merge' },
    ])
    expect(positions.get('merge')!.x).toBeGreaterThanOrEqual(positions.get('select')!.x + 500 + 120)
    expect(positions.get('fail')!.y).toBeGreaterThanOrEqual(positions.get('select')!.y + 900 + 120)
  })

  it('formats JSON templates without interpreting variables or rewriting incomplete edits', () => {
    const compact = '{"id":"{{source.id}}","nested":{"rows":"{{result.rows}}"}}'
    const formatted = formatWorkflowJson(compact)
    expect(formatted).toContain('\n  "id": "{{source.id}}"')
    expect(JSON.parse(formatted)).toEqual(JSON.parse(compact))
    expect(formatWorkflowJson('{"id":')).toBe('{"id":')
  })
  it('does not persist generated branch labels during a layout-only save', () => {
    const edges = mapWorkflowEdgesToFlow(
      [
        { id: 'branch', source: 'a', target: 'b', sourceHandle: 'true' },
        { id: 'custom', source: 'a', target: 'c', label: 'Custom branch' },
      ],
      { branchTrueLabel: '满足', branchFalseLabel: '不满足' }
    )
    expect(edges[0]?.label).toBe('满足')
    const saved = serializeFlowObjectForSave({
      nodes: [],
      edges,
      viewport: { x: 0, y: 0, zoom: 1 },
    })
    expect(saved.edges[0]?.label).toBeUndefined()
    expect(saved.edges[1]?.label).toBe('Custom branch')
  })
})
