import type { UsageReceiptPayload } from '@/features/ai/components/usage-receipt-payload'

import { createAssistantApp } from './create-app'
import { isDesktopRuntime } from './lib/runtime'

const desktop = isDesktopRuntime()
const usageReceiptWindow =
  desktop && new URLSearchParams(window.location.search).get('view') === 'notch-receipt'

if (desktop) {
  const [{ invoke }, { USAGE_RECEIPT_FAILED_EVENT, USAGE_RECEIPT_REQUEST_EVENT }] =
    await Promise.all([
      import('@tauri-apps/api/core'),
      import('@/features/ai/components/usage-receipt-payload'),
    ])

  window.addEventListener(USAGE_RECEIPT_REQUEST_EVENT, (event) => {
    event.preventDefault()
    const { detail } = event as CustomEvent<UsageReceiptPayload>
    void invoke('open_usage_receipt', { receipt: detail }).catch(() => {
      window.dispatchEvent(new Event(USAGE_RECEIPT_FAILED_EVENT))
    })
  })
}

if (usageReceiptWindow) document.documentElement.classList.add('usage-receipt-window')

const root = usageReceiptWindow
  ? (await import('./views/UsageReceiptOverlayView.vue')).default
  : undefined
const app = await createAssistantApp(root)
app.mount('#app')
