import { mount } from '@vue/test-utils'
import type { EdgeProps } from '@vue-flow/core'
import { describe, expect, it, vi } from 'vitest'

vi.mock('@vue-flow/core', () => ({
  BaseEdge: { props: ['path'], template: '<path :d="path" data-route="return" />' },
  BezierEdge: { template: '<path data-route="forward" />' },
  useVueFlow: () => ({
    getNodes: {
      value: [{ computedPosition: { x: 0, y: 100 }, dimensions: { width: 320, height: 900 } }],
    },
    getEdges: { value: [] },
  }),
}))

import WorkflowEdge from '@/features/ai-workflows/components/WorkflowEdge.vue'

describe('Workflow edge routing', () => {
  it('routes return edges below every card and keeps forward edges unchanged', () => {
    const props = {
      id: 'repair',
      sourceX: 900,
      sourceY: 300,
      targetX: 400,
      targetY: 300,
    } as EdgeProps
    const backward = mount(WorkflowEdge, { props })
    expect(backward.get('path').attributes('d')).toContain('V 1060')
    expect(backward.get('path').attributes('data-route')).toBe('return')
    const forward = mount(WorkflowEdge, { props: { ...props, sourceX: 300, targetX: 420 } })
    expect(forward.get('path').attributes('data-route')).toBe('forward')
    const skip = mount(WorkflowEdge, { props: { ...props, sourceX: 300, targetX: 1400 } })
    expect(skip.get('path').attributes('d')).toContain('V 40')
  })
})
