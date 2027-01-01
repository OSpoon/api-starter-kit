import { flushPromises, mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import { createI18n } from 'vue-i18n'

import AiMessageContent from '@api-starter-kit/ai-chat/components/AiMessageContent.vue'
import {
  hasAiChatAttachmentImage,
  resolveAiChatImageMarkdown,
} from '@api-starter-kit/ai-chat/markdown'

const i18n = createI18n({ legacy: false, locale: 'zh-CN', messages: {} })

describe('AI chat inline chart', () => {
  it('resolves only the message attachment reference for display and Markdown export', async () => {
    const content = 'Sales rose.\n\n![Sales](attachment:image)\n\nSource: Q1.'
    expect(await resolveAiChatImageMarkdown(content, 'data:image/png;base64,abc')).toBe(
      'Sales rose.\n\n![Sales](data:image/png;base64,abc)\n\nSource: Q1.'
    )
    expect(await resolveAiChatImageMarkdown(content)).not.toContain('attachment:image')
    const external = '![Other](https://example.com/chart.png)'
    expect(await resolveAiChatImageMarkdown(external, 'blob:chart')).toBe(external)
  })

  it('renders the authenticated image inside Markdown when it becomes available', async () => {
    const wrapper = mount(AiMessageContent, {
      props: { content: 'Sales rose.\n\n![Sales](attachment:image)\n\nSource: Q1.' },
      global: { plugins: [i18n] },
    })
    await flushPromises()
    expect(wrapper.find('img').exists()).toBe(false)
    await wrapper.setProps({ imageSource: 'blob:chart' })
    await flushPromises()
    expect(wrapper.get('img').attributes('src')).toBe('blob:chart')
    expect(wrapper.get('img').attributes('alt')).toBe('Sales')
    expect(wrapper.text()).toContain('Sales rose.')
    expect(wrapper.text()).toContain('Source: Q1.')
    expect(wrapper.findAll('img')).toHaveLength(1)
    wrapper.unmount()
  })

  it('resolves titled, angle-bracket, nested-bracket, and reference-style attachment images', async () => {
    const cases = [
      ['![Sales](attachment:image "Q1")', 'Sales'],
      ['![Sales](<attachment:image>)', 'Sales'],
      ['![销售额 [万元]](attachment:image)', '销售额 [万元]'],
      ['![Sales][chart]\n\n[chart]: attachment:image "Q1"', 'Sales'],
    ] as const
    for (const [content, alt] of cases) {
      expect(await hasAiChatAttachmentImage(content)).toBe(true)
      expect(await resolveAiChatImageMarkdown(content, 'data:image/png;base64,abc')).not.toContain(
        'attachment:image'
      )
      const wrapper = mount(AiMessageContent, {
        props: { content, imageSource: 'blob:chart' },
        global: { plugins: [i18n] },
      })
      await flushPromises()
      expect(wrapper.get('img').attributes('src')).toBe('blob:chart')
      expect(wrapper.get('img').attributes('alt')).toBe(alt)
      wrapper.unmount()
    }
  })

  it('ignores code blocks, inline code, and escaped image syntax', async () => {
    const nonImages = [
      '```md\n![Chart](attachment:image)\n```',
      'Example: `![Chart](attachment:image)`',
      '\\![Chart](attachment:image)',
    ]
    for (const content of nonImages) {
      expect(await hasAiChatAttachmentImage(content)).toBe(false)
      expect(await resolveAiChatImageMarkdown(content, 'data:image/png;base64,abc')).toBe(content)
      const wrapper = mount(AiMessageContent, {
        props: { content, imageSource: 'blob:chart' },
        global: { plugins: [i18n] },
      })
      await flushPromises()
      expect(wrapper.find('img').exists()).toBe(false)
      wrapper.unmount()
    }
  })
})
