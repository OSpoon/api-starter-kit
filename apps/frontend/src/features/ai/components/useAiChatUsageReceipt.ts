import { useIntervalFn, usePreferredReducedMotion, useTimeoutFn } from '@vueuse/core'
import { computed, nextTick, ref, useId, watch } from 'vue'
import { useI18n } from 'vue-i18n'

import type { AiChatUsageSummary } from '@/features/ai/api'
import {
  PRINTER_PAPER_TOP,
  RECEIPT_FONT,
  RECEIPT_WIDTH,
} from '@/features/ai/components/receipt-constants'
import {
  getReceiptTheme,
  isReceiptThemeId,
  type ReceiptThemeId,
} from '@/features/ai/components/receipt-themes'
import { useAiUsageReceiptPreferences } from '@/lib/browser-preferences'

export interface AiChatUsageReceiptProps {
  open: boolean
  title: string
  ownerName: string
  ownerInitials: string
  usage: AiChatUsageSummary | null
  presentation?: 'dialog' | 'notch'
  replayToken?: number
}

export interface AiChatUsageReceiptEmits {
  (event: 'update:open', open: boolean): void
  (event: 'resize', height: number): void
}

export interface ReceiptSvgHandle {
  getSvg(): SVGSVGElement | null
}

export function useAiChatUsageReceipt(
  props: AiChatUsageReceiptProps,
  emit: AiChatUsageReceiptEmits
) {
  const { t } = useI18n()
  const receiptId = useId()
  const printerArtwork = ref<ReceiptSvgHandle | null>(null)
  const paperArtwork = ref<ReceiptSvgHandle | null>(null)
  const { theme: savedTheme } = useAiUsageReceiptPreferences()
  const selectedTheme = computed<ReceiptThemeId>({
    get: () => (isReceiptThemeId(savedTheme.value) ? savedTheme.value : 'classic'),
    set: (value) => (savedTheme.value = value),
  })
  const theme = computed(() => getReceiptTheme(selectedTheme.value))
  const busy = ref(false)
  const doneAction = ref<'copy' | 'download' | null>(null)
  const errorStatus = ref('')
  const replayKey = ref(props.replayToken ?? 0)
  const printedAt = ref(formatReceiptTime(new Date()))
  const printing = ref(false)
  const dotCount = ref(1)
  const reducedMotion = usePreferredReducedMotion()
  const { pause: pauseDots, resume: resumeDots } = useIntervalFn(
    () => (dotCount.value = (dotCount.value % 3) + 1),
    340,
    { immediate: false }
  )
  const doneTimer = useTimeoutFn(() => (doneAction.value = null), 1800, { immediate: false })
  let lastReportedHeight = 0

  watch(
    () => props.replayToken,
    (token) => {
      if (token !== undefined) replayKey.value = token
    }
  )

  watch(
    [() => props.presentation, () => props.usage],
    async ([presentation, usage]) => {
      if (presentation !== 'notch' || !usage) return
      await nextTick()
      const svgHeight = Number(paperArtwork.value?.getSvg()?.getAttribute('height') ?? 0)
      const desired = Math.max(360, svgHeight + 128)
      if (!svgHeight || Math.abs(desired - lastReportedHeight) < 4) return
      lastReportedHeight = desired
      emit('resize', desired)
    },
    { flush: 'post', immediate: true }
  )

  watch(
    [() => props.open, replayKey, () => Boolean(props.usage), reducedMotion],
    ([open, printKey, hasUsage, motion], [wasOpen, previousPrintKey, hadUsage]) => {
      if (open && hasUsage && (!wasOpen || printKey !== previousPrintKey || !hadUsage)) {
        printedAt.value = formatReceiptTime(new Date())
      }
      if (!open || !hasUsage || motion === 'reduce') {
        printing.value = false
        return
      }

      dotCount.value = 1
      printing.value = true
    }
  )

  watch(printing, (active) => (active ? resumeDots() : pauseDots()), { immediate: true })

  function replayReceipt() {
    replayKey.value++
  }

  async function saveImage(action: 'copy' | 'download') {
    const paper = paperArtwork.value?.getSvg()
    const printer = printerArtwork.value?.getSvg() ?? null
    if (!paper || (props.presentation !== 'notch' && !printer) || busy.value) return

    doneTimer.stop()
    doneAction.value = null
    errorStatus.value = ''
    busy.value = true

    try {
      await nextTick()
      await document.fonts.ready
      const blob = await renderReceiptImage(
        props.presentation === 'notch' ? null : printer,
        paper,
        receiptId,
        t
      )

      if (action === 'copy') {
        if (!navigator.clipboard?.write || typeof ClipboardItem === 'undefined') {
          throw new Error('Image clipboard is unavailable')
        }
        await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })])
      } else {
        const url = URL.createObjectURL(blob)
        const link = document.createElement('a')
        link.href = url
        link.download = 'ai-usage-receipt.png'
        document.body.append(link)
        link.click()
        link.remove()
        window.setTimeout(() => URL.revokeObjectURL(url), 1000)
      }

      doneAction.value = action
      doneTimer.start()
    } catch {
      errorStatus.value = t(
        action === 'copy'
          ? 'ai_chat.usage.receipt.copy_failed'
          : 'ai_chat.usage.receipt.download_failed'
      )
    } finally {
      busy.value = false
    }
  }

  return {
    busy,
    doneAction,
    dotCount,
    errorStatus,
    paperArtwork,
    printerArtwork,
    printedAt,
    printing,
    receiptId,
    replayKey,
    replayReceipt,
    saveImage,
    selectedTheme,
    t,
    theme,
  }
}

function formatReceiptTime(date: Date) {
  const pad = (value: number) => String(value).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`
}

async function blobToDataUrl(blob: Blob) {
  return await new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () =>
      typeof reader.result === 'string'
        ? resolve(reader.result)
        : reject(new Error('Image could not be read'))
    reader.onerror = () => reject(reader.error ?? new Error('Image could not be read'))
    reader.readAsDataURL(blob)
  })
}

async function inlineSvgImages(artwork: SVGSVGElement) {
  const images = Array.from(artwork.querySelectorAll<SVGImageElement>('image'))
  await Promise.all(
    images.map(async (image) => {
      const href = image.getAttribute('href') ?? image.getAttribute('xlink:href')
      if (!href || href.startsWith('data:')) return
      const response = await fetch(href)
      if (!response.ok) throw new Error('Image could not be loaded')
      image.setAttribute('href', await blobToDataUrl(await response.blob()))
      image.removeAttribute('xlink:href')
    })
  )
}

async function renderReceiptImage(
  printer: SVGSVGElement | null,
  paper: SVGSVGElement,
  id: string,
  translate: (key: 'ai_chat.usage.receipt.printer') => string
) {
  const svgNs = 'http://www.w3.org/2000/svg'
  const paperViewBox = paper.viewBox.baseVal
  const width = printer ? RECEIPT_WIDTH : paperViewBox.width
  const scale = 3
  const paperHeight = paperViewBox.height
  const paperTop = printer ? PRINTER_PAPER_TOP : 0
  const height = paperTop + paperHeight
  const artwork = document.createElementNS(svgNs, 'svg')
  artwork.setAttribute('xmlns', svgNs)
  artwork.setAttribute('width', String(width * scale))
  artwork.setAttribute('height', String(height * scale))
  artwork.setAttribute(
    'viewBox',
    printer ? `0 0 ${width} ${height}` : `${paperViewBox.x} 0 ${width} ${height}`
  )
  artwork.setAttribute('font-family', paper.getAttribute('font-family') ?? RECEIPT_FONT)

  const defs = document.createElementNS(svgNs, 'defs')
  const printerClone = printer?.cloneNode(true) as SVGSVGElement | undefined
  const paperClone = paper.cloneNode(true) as SVGSVGElement
  for (const clone of [printerClone, paperClone]) {
    if (!clone) continue
    const cloneDefs = clone.querySelector('defs')
    if (!cloneDefs) continue
    while (cloneDefs.firstChild) defs.appendChild(cloneDefs.firstChild)
    cloneDefs.remove()
  }

  const clipId = `${id}-export-slot-clip`
  if (printerClone) {
    const slotClip = document.createElementNS(svgNs, 'clipPath')
    slotClip.setAttribute('id', clipId)
    const slotRect = document.createElementNS(svgNs, 'rect')
    slotRect.setAttribute('x', '16')
    slotRect.setAttribute('y', String(PRINTER_PAPER_TOP))
    slotRect.setAttribute('width', '368')
    slotRect.setAttribute('height', String(paperHeight))
    slotClip.appendChild(slotRect)
    defs.appendChild(slotClip)
  }
  artwork.appendChild(defs)

  if (printerClone) {
    while (printerClone.firstChild) artwork.appendChild(printerClone.firstChild)
    const clippedPaper = document.createElementNS(svgNs, 'g')
    clippedPaper.setAttribute('clip-path', `url(#${clipId})`)
    const translatedPaper = document.createElementNS(svgNs, 'g')
    translatedPaper.setAttribute('transform', `translate(0 ${PRINTER_PAPER_TOP})`)
    while (paperClone.firstChild) translatedPaper.appendChild(paperClone.firstChild)
    clippedPaper.appendChild(translatedPaper)
    artwork.appendChild(clippedPaper)
  } else {
    while (paperClone.firstChild) artwork.appendChild(paperClone.firstChild)
  }

  const printerStatus = artwork.querySelector<SVGTextElement>('[data-printer-status]')
  if (printerStatus) printerStatus.textContent = translate('ai_chat.usage.receipt.printer')
  await inlineSvgImages(artwork)

  const source = new XMLSerializer().serializeToString(artwork)
  const url = URL.createObjectURL(new Blob([source], { type: 'image/svg+xml;charset=utf-8' }))
  try {
    const image = new Image()
    image.src = url
    await image.decode()
    const canvas = document.createElement('canvas')
    canvas.width = width * scale
    canvas.height = height * scale
    const context = canvas.getContext('2d', { alpha: true })
    if (!context) throw new Error('Unable to render receipt')
    context.imageSmoothingEnabled = true
    context.imageSmoothingQuality = 'high'
    context.drawImage(image, 0, 0, canvas.width, canvas.height)
    return await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob((blob) =>
        blob ? resolve(blob) : reject(new Error('Unable to export receipt'))
      )
    })
  } finally {
    URL.revokeObjectURL(url)
  }
}
