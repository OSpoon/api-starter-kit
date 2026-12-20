import { mount } from '@vue/test-utils'
import { afterEach, describe, expect, it } from 'vitest'
import { defineComponent, h, nextTick } from 'vue'
import { createI18n } from 'vue-i18n'

import ErrorBoundary from '@/components/common/ErrorBoundary.vue'
import {
  type ClientErrorReport,
  setClientErrorReporter,
} from '@api-starter-kit/api-client/error-monitoring'

const i18n = createI18n({
  legacy: false,
  locale: 'en',
  messages: {
    en: {
      error_boundary: {
        title: 'Something went wrong',
        message: 'Please refresh the page.',
        reload: 'Reload',
        go_home: 'Go Home',
      },
    },
  },
})

const BrokenChild = defineComponent({
  setup() {
    throw new Error('render-boom')
  },
  render() {
    return h('div')
  },
})

describe('ErrorBoundary', () => {
  afterEach(() => {
    setClientErrorReporter(null)
  })

  it('renders slot content when no error occurs', () => {
    const wrapper = mount(ErrorBoundary, {
      global: { plugins: [i18n] },
      slots: { default: '<p class="healthy">OK</p>' },
    })

    expect(wrapper.find('.healthy').text()).toBe('OK')
    expect(wrapper.find('.error-boundary').exists()).toBe(false)
  })

  it('captures child errors, reports them, and renders fallback actions', async () => {
    const reports: ClientErrorReport[] = []
    setClientErrorReporter((report) => reports.push(report))

    const wrapper = mount(ErrorBoundary, {
      global: { plugins: [i18n] },
      slots: { default: () => h(BrokenChild) },
    })
    await nextTick()

    expect(wrapper.find('.error-boundary-title').text()).toBe('Something went wrong')
    expect(wrapper.text()).toContain('Reload')
    expect(wrapper.text()).toContain('Go Home')
    expect(reports).toHaveLength(1)
    expect(reports[0]?.source).toBe('error-boundary')
    expect(reports[0]?.message).toBe('render-boom')
  })
})
