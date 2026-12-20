import type { UsageReceiptPayload } from '@api-starter-kit/ai-chat/components/usage-receipt-payload'

import { createAssistantApp, type CreateAssistantAppOptions } from './create-app'
import { isDesktopRuntime } from './lib/runtime'

export async function mountAssistantApp(options: CreateAssistantAppOptions, selector = '#app') {
  const desktop = isDesktopRuntime()
  const usageReceiptWindow =
    desktop && new URLSearchParams(window.location.search).get('view') === 'notch-receipt'

  if (desktop) {
    const [{ invoke }, { USAGE_RECEIPT_FAILED_EVENT, USAGE_RECEIPT_REQUEST_EVENT }] =
      await Promise.all([
        import('@tauri-apps/api/core'),
        import('@api-starter-kit/ai-chat/components/usage-receipt-payload'),
      ])

    window.addEventListener(USAGE_RECEIPT_REQUEST_EVENT, (event) => {
      event.preventDefault()
      const { detail } = event as CustomEvent<UsageReceiptPayload>
      void invoke('open_usage_receipt', { receipt: detail }).catch(() => {
        window.dispatchEvent(new Event(USAGE_RECEIPT_FAILED_EVENT))
      })
    })
  }

  if (usageReceiptWindow) {
    document.documentElement.classList.add('usage-receipt-window')
  }

  const rootComponent = usageReceiptWindow
    ? (await import('./views/UsageReceiptOverlayView.vue')).default
    : options.rootComponent

  const app = await createAssistantApp({
    ...options,
    rootComponent,
  })
  app.mount(selector)
  return app
}
