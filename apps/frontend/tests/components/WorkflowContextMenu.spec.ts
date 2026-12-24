import { mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'

vi.mock('vue-i18n', () => ({ useI18n: () => ({ t: (key: string) => key }) }))

import WorkflowContextMenu from '@/features/ai-workflows/components/WorkflowContextMenu.vue'

describe('Workflow context menu', () => {
  it('does not open an empty menu for the start node or a read-only node', async () => {
    const wrapper = mount(WorkflowContextMenu, {
      props: {
        menu: { open: true, kind: 'node', x: 10, y: 10, nodeId: 'start', nodeType: 'start' },
        nodeMenuItems: [],
        canManage: true,
      },
    })
    expect(wrapper.find('div').exists()).toBe(false)
    await wrapper.setProps({
      menu: { open: true, kind: 'node', x: 10, y: 10, nodeId: 'tool', nodeType: 'tool' },
    })
    expect(wrapper.findAll('button')).toHaveLength(2)
    await wrapper.setProps({ canManage: false })
    expect(wrapper.find('div').exists()).toBe(false)
  })
})
