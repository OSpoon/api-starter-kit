import { useI18n } from 'vue-i18n'
import { downloadBlob } from '@api-starter-kit/ui/lib/download'
import { nextTick, ref } from 'vue'
import { toast } from 'vue-sonner'

export function useAiChatShareImage() {
  const { t } = useI18n()
  const isGenerating = ref(false)

  const IMAGE_LOAD_TIMEOUT_MS = 5_000
  const RAF_TIMEOUT_MS = 100

  async function waitForRenderReady(element: HTMLElement) {
    await nextTick()
    await new Promise<void>((resolve) => setTimeout(resolve, 0))
    await nextTick()
    await new Promise<void>((resolve) => {
      let settled = false
      const done = () => {
        if (settled) return
        settled = true
        clearTimeout(timer)
        resolve()
      }
      const timer = setTimeout(done, RAF_TIMEOUT_MS)
      requestAnimationFrame(done)
    })
    await nextTick()
    await document.fonts.ready
    const images = Array.from(element.querySelectorAll('img'))
    await Promise.all(
      images.map((image) => {
        if (image.complete) {
          let timer: ReturnType<typeof setTimeout> | undefined
          return Promise.race([
            image.decode().catch(() => undefined),
            new Promise<void>((resolve) => {
              timer = setTimeout(resolve, IMAGE_LOAD_TIMEOUT_MS)
            }),
          ]).finally(() => clearTimeout(timer))
        }
        return new Promise<void>((resolve) => {
          let settled = false
          const done = () => {
            if (settled) return
            settled = true
            clearTimeout(timer)
            image.removeEventListener('load', done)
            image.removeEventListener('error', done)
            resolve()
          }
          const timer = setTimeout(done, IMAGE_LOAD_TIMEOUT_MS)
          image.addEventListener('load', done, { once: true })
          image.addEventListener('error', done, { once: true })
          if (image.complete) done()
        })
      })
    )
  }

  async function generate(getImageElement: () => HTMLElement | null) {
    if (isGenerating.value) return false
    isGenerating.value = true

    try {
      await nextTick()
      const imageElement = getImageElement()
      if (!imageElement) throw new Error('Image content is unavailable')
      await waitForRenderReady(imageElement)

      // shortcut: long selections can exceed browser canvas limits; split images if larger exports are needed.
      const { toBlob } = await import('html-to-image')
      const blob = await toBlob(imageElement, {
        pixelRatio: 2,
        backgroundColor: '#ffffff',
        style: { position: 'static', left: 'auto', top: 'auto', opacity: '1', zIndex: 'auto' },
      })
      if (!blob) throw new Error('Image rendering failed')

      downloadBlob(blob, `ai-chat-${Date.now()}.png`)
      toast.success(t('ai_chat.share_image_success'))
      return true
    } catch {
      toast.error(t('ai_chat.share_image_failed'))
      return false
    } finally {
      isGenerating.value = false
    }
  }

  return { isGenerating, generate }
}
