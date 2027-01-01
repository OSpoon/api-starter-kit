import { flushPromises, mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import { createI18n } from 'vue-i18n'

import AiMessageContent from '@api-starter-kit/ai-chat/components/AiMessageContent.vue'

const i18n = createI18n({ legacy: false, locale: 'zh-CN', messages: {} })

describe('AI message file:// URL sanitization', () => {
  it('unwraps file:// links, images, nested-bracket and reference links, and strips bare URLs', async () => {
    const cases = [
      ['[Report](file:///tmp/secret.pdf)', 'Report'],
      ['![Chart](file:///tmp/chart.png)', 'Chart'],
      ['[Report [Q1]][doc]\n\n[doc]: file:///tmp/secret.pdf', 'Report [Q1]'],
      ['See file:///tmp/secret.pdf here', 'See  here'],
    ] as const
    for (const [content, expectedText] of cases) {
      const wrapper = mount(AiMessageContent, {
        props: { content },
        global: { plugins: [i18n] },
      })
      await flushPromises()
      expect(wrapper.find('a').exists()).toBe(false)
      expect(wrapper.find('img').exists()).toBe(false)
      expect(wrapper.html()).not.toContain('file://')
      expect(wrapper.text()).toContain(expectedText)
      wrapper.unmount()
    }
  })

  it('preserves file:// examples inside fenced code blocks and inline code', async () => {
    const examples = [
      '```sh\nopen file:///tmp/example.txt\n```',
      'Example: `file:///tmp/example.txt`',
    ]
    for (const content of examples) {
      const wrapper = mount(AiMessageContent, {
        props: { content },
        global: { plugins: [i18n] },
      })
      await flushPromises()
      expect(wrapper.text()).toContain('file:///tmp/example.txt')
      wrapper.unmount()
    }
  })
})
