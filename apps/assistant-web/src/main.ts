import './assets/main.css'

import App from '@/App.vue'
import i18n, { loadLocaleMessages } from '@/i18n'

import { mountAssistantApp } from '@api-starter-kit/assistant-shell/mount'

await mountAssistantApp({
  rootComponent: App,
  i18n,
  loadLocaleMessages,
  accountViews: {
    login: () => import('@/views/LoginView.vue'),
    changePassword: () => import('@/views/ChangePasswordView.vue'),
    profile: () => import('@/views/ProfileView.vue'),
  },
})
