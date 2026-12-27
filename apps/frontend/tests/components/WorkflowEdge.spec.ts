import { mount } from '@vue/test-utils'
import type { EdgeProps } from '@vue-flow/core'
import { describe, expect, it, vi } from 'vitest'

const edges = vi.hoisted(() => ({
  value: [] as {
    id: string
    sourceNode: { computedPosition: { x: number }; dimensions: { width: number } }
    targetNode: { computedPosition: { x: number } }
  }[],
}))

vi.mock('@vue-flow/core', () => ({
  BaseEdge: { props: ['path'], template: '<path :d="path" data-route="return" />' },
  BezierEdge: { template: '<path data-route="forward" />' },
  useVueFlow: () => ({
    getNodes: {
      value: [{ computedPosition: { x: 0, y: 100 }, dimensions: { width: 320, height: 900 } }],
    },
    getEdges: edges,
  }),
}))

import WorkflowEdge from '@/features/ai-workflows/components/WorkflowEdge.vue'

describe('Workflow edge routing', () => {
  it('uses Bezier paths for all forward edges and routes returns outside the cards', () => {
    const props = {
      id: 'repair',
      sourceX: 900,
      sourceY: 300,
      targetX: 400,
      targetY: 300,
    } as EdgeProps
    const backward = mount(WorkflowEdge, { props })
    const path = backward.get('path').attributes('d')
    expect(path).toContain('650 1100')
    expect(path).not.toMatch(/[HVL]/)
    expect(path?.match(/C/g)).toHaveLength(4)
    expect(backward.get('path').attributes('data-route')).toBe('return')
    const forward = mount(WorkflowEdge, { props: { ...props, sourceX: 300, targetX: 420 } })
    expect(forward.get('path').attributes('data-route')).toBe('forward')
    const skip = mount(WorkflowEdge, { props: { ...props, sourceX: 300, targetX: 1400 } })
    expect(skip.get('path').attributes('data-route')).toBe('forward')
    const lower = mount(WorkflowEdge, {
      props: { ...props, sourceX: 300, targetX: 1400, sourceHandleId: 'false' },
    })
    expect(lower.get('path').attributes('data-route')).toBe('forward')
    const upper = mount(WorkflowEdge, { props: { ...props, targetX: 400, sourceHandleId: 'true' } })
    expect(upper.get('path').attributes('d')).toContain('650 1100')
  })

  it('separates overlapping arcs and reuses space for disjoint arcs', () => {
    edges.value = [
      {
        id: 'first',
        sourceNode: { computedPosition: { x: 0 }, dimensions: { width: 300 } },
        targetNode: { computedPosition: { x: 1400 } },
      },
    ]
    try {
      const props = {
        id: 'next',
        sourceX: 500,
        sourceY: 300,
        targetX: 1500,
        targetY: 300,
      } as EdgeProps
      const shared = mount(WorkflowEdge, { props })
      expect(shared.get('path').attributes('data-route')).toBe('forward')
      const separate = mount(WorkflowEdge, { props: { ...props, sourceX: 1600, targetX: 2200 } })
      expect(separate.get('path').attributes('data-route')).toBe('forward')
    } finally {
      edges.value = []
    }
  })
})
