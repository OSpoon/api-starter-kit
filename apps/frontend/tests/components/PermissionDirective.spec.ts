import { mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it } from 'vitest'
import { defineComponent } from 'vue'

import { permissionDirective } from '@/directives/permission'
import { useAuthStore } from '@api-starter-kit/api-client/stores/auth'

const Host = defineComponent({
  template: `
    <div>
      <button id="delete-btn" v-permission="'users:delete'">Delete</button>
      <button id="edit-btn" v-permission:disable="'users:update'">Edit</button>
    </div>
  `,
})

describe('v-permission directive', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
  })

  it('hides or disables controls when permission is missing', () => {
    const auth = useAuthStore()
    auth.user = {
      id: 1,
      email: 'viewer@example.com',
      fullName: 'Viewer',
      createdAt: '',
      updatedAt: '',
      initials: 'VI',
      roles: [],
      permissions: ['users:read'],
    }

    const wrapper = mount(Host, {
      global: {
        directives: { permission: permissionDirective },
      },
    })

    expect((wrapper.get('#delete-btn').element as HTMLButtonElement).hidden).toBe(true)
    const editBtn = wrapper.get('#edit-btn').element as HTMLButtonElement
    expect(editBtn.disabled).toBe(true)
    expect(editBtn.getAttribute('aria-disabled')).toBe('true')
  })

  it('enables and reveals controls for matching or wildcard permissions', () => {
    const auth = useAuthStore()
    auth.user = {
      id: 1,
      email: 'admin@example.com',
      fullName: 'Admin',
      createdAt: '',
      updatedAt: '',
      initials: 'AD',
      roles: [],
      permissions: ['*'],
    }

    const wrapper = mount(Host, {
      global: {
        directives: { permission: permissionDirective },
      },
    })

    expect((wrapper.get('#delete-btn').element as HTMLButtonElement).hidden).toBe(false)
    const editBtn = wrapper.get('#edit-btn').element as HTMLButtonElement
    expect(editBtn.disabled).toBe(false)
    expect(editBtn.getAttribute('aria-disabled')).toBeNull()
  })
})
