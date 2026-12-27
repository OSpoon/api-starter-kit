import { mount } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h, nextTick } from 'vue'
import { createI18n } from 'vue-i18n'

import { sendClientDiagnostic } from '@api-starter-kit/api-client/api'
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
    vi.unstubAllGlobals()
    setClientErrorReporter(null)
  })

  it('only sends bounded diagnostic fields for authenticated clients', () => {
    const request = vi.fn().mockResolvedValue({})
    vi.stubGlobal('fetch', request)
    const report: ClientErrorReport = {
      source: 'vue',
      name: 'TypeError',
      message: 'private',
      pathname: '/private',
      stack: 'at private:42:12',
      timestamp: 'today',
    }
    sendClientDiagnostic(report, 'management', null)
    expect(request).not.toHaveBeenCalled()
    sendClientDiagnostic(report, 'management', 'test')
    expect(JSON.parse(request.mock.calls[0]![1].body)).toEqual({
      source: 'vue',
      kind: 'TypeError',
      client: 'management',
      line: 42,
    })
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
