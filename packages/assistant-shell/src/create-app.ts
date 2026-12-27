import { sendClientDiagnostic } from '@api-starter-kit/api-client/api'
import { installUnauthorizedSessionHandler } from '@api-starter-kit/api-client/auth-session'
import { installGlobalErrorMonitoring } from '@api-starter-kit/api-client/error-monitoring'
import { useAuthStore } from '@api-starter-kit/api-client/stores/auth'
import { createPinia, setActivePinia } from 'pinia'
import { type Component, createApp, type Plugin } from 'vue'

import { initializeAssistantRuntime } from './lib/runtime'
import { type AssistantAccountViews, createAssistantRouter } from './router'

export type AssistantI18nLike = Plugin & {
  global: {
    locale: { value: string }
    fallbackLocale: { value: unknown }
  }
}

export interface CreateAssistantAppOptions {
  rootComponent: Component
  i18n: AssistantI18nLike
  loadLocaleMessages: (locale: string) => Promise<void>
  accountViews: AssistantAccountViews
}

export async function createAssistantApp(options: CreateAssistantAppOptions) {
  const { rootComponent, i18n, loadLocaleMessages, accountViews } = options
  const app = createApp(rootComponent)
  installGlobalErrorMonitoring(app, (report) =>
    sendClientDiagnostic(report, 'assistant', useAuthStore().token)
  )
  const pinia = createPinia()
  const router = createAssistantRouter(accountViews)

  setActivePinia(pinia)
  initializeAssistantRuntime()
  installUnauthorizedSessionHandler(router, useAuthStore())
  app.use(pinia)
  app.use(i18n)
  app.use(router)

  const fallbackLocale = i18n.global.fallbackLocale.value
  const fallbackLocaleStr =
    typeof fallbackLocale === 'string'
      ? fallbackLocale
      : Array.isArray(fallbackLocale) && fallbackLocale.length > 0
        ? String(fallbackLocale[0])
        : 'en'

  await Promise.all([
    loadLocaleMessages(i18n.global.locale.value),
    loadLocaleMessages(fallbackLocaleStr),
  ])

  return app
}
