import './styles.css'

import App from '@/App.vue'
import i18n, { loadLocaleMessages } from '@/i18n'

import { createAssistantApp } from '@api-starter-kit/assistant-shell/create-app'
import { registerAssistantExtensionPermissionBridge } from '@api-starter-kit/assistant-shell/lib/runtime'

function originPattern(origin: string) {
  return `${new URL(origin).origin}/*`
}

registerAssistantExtensionPermissionBridge({
  requestHostPermission: (origin) =>
    chrome.permissions.request({ origins: [originPattern(origin)] }),
  hasHostPermission: (origin) => chrome.permissions.contains({ origins: [originPattern(origin)] }),
  removeHostPermission: (origin) => chrome.permissions.remove({ origins: [originPattern(origin)] }),
})

const app = await createAssistantApp({
  rootComponent: App,
  i18n,
  loadLocaleMessages,
  accountViews: {
    login: () => import('@/views/LoginView.vue'),
    changePassword: () => import('@/views/ChangePasswordView.vue'),
    profile: () => import('@/views/ProfileView.vue'),
  },
})
app.mount('#app')
