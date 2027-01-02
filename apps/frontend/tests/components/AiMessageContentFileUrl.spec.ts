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

  it('blocks encoded, control-char, single-slash file URLs and disallowed protocols while keeping blob images', async () => {
    const blockedCases = [
      '[Encoded](%66%69%6c%65:///etc/passwd)',
      '[Entity](&#x66;ile:///etc/passwd)',
      '[Single](file:/etc/passwd)',
      '[Ctrl](fi\tle:///etc/passwd)',
      '[Named](file&colon;///etc/passwd)',
      'Bare file:/etc/passwd here',
      '[VSCode](vscode://file/etc/passwd)',
      '[MSDT](ms-msdt:/id)',
      '[BlobLink](blob:https://example.com/secret)',
      '![BlobImg](blob:https://example.com/secret)',
      '![SVG](data:image/svg+xml,<svg></svg>)',
    ]
    for (const content of blockedCases) {
      const wrapper = mount(AiMessageContent, {
        props: { content },
        global: { plugins: [i18n] },
      })
      await flushPromises()
      expect(wrapper.html()).not.toMatch(/href="[^"]*(?:file:|vscode:|ms-msdt:|data:|blob:)/i)
      expect(wrapper.html()).not.toMatch(/src="[^"]*(?:file:|data:image\/svg|blob:)/i)
      wrapper.unmount()
    }

    const blobWrapper = mount(AiMessageContent, {
      props: { content: '![Chart](attachment:image)', imageSource: 'blob:chart' },
      global: { plugins: [i18n] },
    })
    await flushPromises()
    expect(blobWrapper.get('img').attributes('src')).toBe('blob:chart')
    blobWrapper.unmount()

    const dataPngSource = 'data:image/png;base64,iVBORw0KGgo='
    const dataWrapper = mount(AiMessageContent, {
      props: { content: '![Chart](attachment:image)', imageSource: dataPngSource },
      global: { plugins: [i18n] },
    })
    await flushPromises()
    expect(dataWrapper.get('img').attributes('src')).toBe(dataPngSource)
    dataWrapper.unmount()

    const unsafeDataWrapper = mount(AiMessageContent, {
      props: {
        content: '![Chart](attachment:image)',
        imageSource: 'data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=',
      },
      global: { plugins: [i18n] },
    })
    await flushPromises()
    expect(unsafeDataWrapper.find('img').exists()).toBe(false)
    unsafeDataWrapper.unmount()
  })
})
