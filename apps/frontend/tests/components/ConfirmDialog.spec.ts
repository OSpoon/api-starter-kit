import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import { createI18n } from 'vue-i18n'

import ConfirmDialog from '@api-starter-kit/ui/common/ConfirmDialog.vue'

const i18n = createI18n({
  legacy: false,
  locale: 'en',
  messages: {
    en: {
      common: {
        cancel: 'Cancel',
        delete: 'Delete',
        loading: 'Working...',
      },
    },
  },
})

describe('ConfirmDialog', () => {
  it('renders contained dialog, emits confirm and cancel events', async () => {
    const wrapper = mount(ConfirmDialog, {
      global: { plugins: [i18n] },
      props: {
        open: true,
        contained: true,
        title: 'Revoke API Key',
        description: 'This action cannot be undone.',
        confirmLabel: 'Revoke',
      },
    })

    expect(wrapper.get('[role="alertdialog"]').text()).toContain('Revoke API Key')
    const buttons = wrapper.findAll('button')
    expect(buttons).toHaveLength(2)

    await buttons[0]!.trigger('click')
    expect(wrapper.emitted('update:open')?.[0]).toEqual([false])

    await buttons[1]!.trigger('click')
    expect(wrapper.emitted('confirm')).toHaveLength(1)
  })

  it('disables actions and displays loading label when loading is true', () => {
    const wrapper = mount(ConfirmDialog, {
      global: { plugins: [i18n] },
      props: {
        open: true,
        contained: true,
        loading: true,
        title: 'Delete role',
        description: 'Confirm deletion',
      },
    })

    const buttons = wrapper.findAll('button')
    expect((buttons[0]!.element as HTMLButtonElement).disabled).toBe(true)
    expect((buttons[1]!.element as HTMLButtonElement).disabled).toBe(true)
    expect(buttons[1]!.text()).toBe('Working...')
  })
})
