<script setup lang="ts">
import { Check, Copy, Download, Printer } from '@lucide/vue'
import { useIntervalFn, usePreferredReducedMotion, useTimeoutFn } from '@vueuse/core'
import type { CSSProperties } from 'vue'
import { computed, nextTick, ref, useId, watch } from 'vue'

import assistantAvatar from '@/assets/assistant-folded-cat.png'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import type { AiChatUsageSummary } from '@/features/ai/api'
import {
  getReceiptTheme,
  isReceiptThemeId,
  RECEIPT_THEMES,
  type ReceiptTheme,
  type ReceiptThemeId,
} from '@/features/ai/components/receipt-themes'
import { useAiUsageReceiptPreferences } from '@/lib/browser-preferences'

const RECEIPT_WIDTH = 400
const PRINTER_HEIGHT = 96
const PRINTER_PAPER_TOP = 70
const USD_TO_CNY = 7
const PRINTER_OVERLAP_MARGIN = `-${((PRINTER_HEIGHT - PRINTER_PAPER_TOP) / RECEIPT_WIDTH) * 100}%`
const RECEIPT_FONT = 'ui-monospace, "SFMono-Regular", Menlo, Monaco, "PingFang SC", monospace'

const props = defineProps<{
  open: boolean
  title: string
  ownerName: string
  ownerInitials: string
  usage: AiChatUsageSummary | null
}>()

const emit = defineEmits<{
  'update:open': [open: boolean]
}>()

const { t, locale } = useI18n()
const receiptId = useId()
const { theme: savedTheme } = useAiUsageReceiptPreferences()
const selectedTheme = computed<ReceiptThemeId>({
  get: () => (isReceiptThemeId(savedTheme.value) ? savedTheme.value : 'classic'),
  set: (value) => (savedTheme.value = value),
})
const theme = computed(() => getReceiptTheme(selectedTheme.value))
const printerSvg = ref<SVGSVGElement | null>(null)
const paperSvg = ref<SVGSVGElement | null>(null)
const busy = ref(false)
const doneAction = ref<'copy' | 'download' | null>(null)
const errorStatus = ref('')
const replayKey = ref(0)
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

const numberFormat = computed(() => new Intl.NumberFormat(locale.value))
const currencyFormat = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' })
const rmbFormat = new Intl.NumberFormat('zh-CN', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
})
const pricingSourceLabel = computed(() => {
  if (!props.usage) return ''
  if (props.usage.pricingSource === 'models.dev')
    return t('ai_chat.usage.receipt.pricing_models_dev')
  if (props.usage.pricingSource === 'mixed') return t('ai_chat.usage.receipt.pricing_mixed')
  return t('ai_chat.usage.receipt.pricing_unavailable')
})
const receiptOwner = computed(() => props.ownerName.trim() || props.title)
const receiptInitials = computed(() => props.ownerInitials.trim() || 'AI')
const pricingNote = computed(() => {
  if (!props.usage) return ''
  const notes = [pricingSourceLabel.value]
  if (props.usage.estimatedCostUsd !== null) {
    notes.push(t('ai_chat.usage.receipt.exchange_rate_note'))
  }
  if (props.usage.unpricedModelCount) {
    notes.push(
      t('ai_chat.usage.receipt.unpriced_models', { count: props.usage.unpricedModelCount })
    )
  }
  return notes.join(' · ')
})
const detailRows = computed(() => {
  if (!props.usage) return []
  return [
    [t('ai_chat.usage.input_tokens'), formatCompactTokens(props.usage.inputTokens)],
    [t('ai_chat.usage.output_tokens'), formatCompactTokens(props.usage.outputTokens)],
    [t('ai_chat.usage.cache_read_tokens'), formatCompactTokens(props.usage.cacheReadTokens)],
    [t('ai_chat.usage.cache_write_tokens'), formatCompactTokens(props.usage.cacheWriteTokens)],
  ]
})
const receiptLayout = computed(() => {
  const paperTop = 0
  const models = props.usage?.models ?? []
  const signatureTop = paperTop + 20
  const metaTop = paperTop + 62
  const tableDividerY = metaTop + 60
  const tableHeaderY = tableDividerY + 20
  const items = models.map((model, index) => ({
    model,
    label: truncateReceiptText(model.modelId, 19),
    providerInitial: Array.from(model.providerId)[0]?.toUpperCase() ?? '?',
    y: tableHeaderY + 22 + index * 25,
  }))
  const listBottom = items.length ? items[items.length - 1]!.y + 14 : tableHeaderY + 38
  const detailTop = listBottom + 4
  const totalTop = detailTop + 90
  const footerTop = totalTop + 112
  const bottom = footerTop + 84
  const height = bottom + 18
  const svgWidth = RECEIPT_WIDTH
  const paperPath = `M32 ${paperTop}H368V${bottom} ${'h-2 a 4 4 0 0 0 -8 0 h-2 '.repeat(28)}Z`

  return {
    bottom,
    detailTop,
    footerTop,
    height,
    items,
    metaTop,
    paperPath,
    paperTop,
    signatureTop,
    svgWidth,
    tableDividerY,
    tableHeaderY,
    totalTop,
    viewBox: `0 0 ${svgWidth} ${height}`,
  }
})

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

function formatTokens(value: number) {
  return numberFormat.value.format(value)
}

function formatCompactTokens(value: number) {
  if (!Number.isFinite(value)) return '0'

  const units = [
    { value: 1_000_000_000, suffix: 'B' },
    { value: 1_000_000, suffix: 'M' },
    { value: 1_000, suffix: 'K' },
  ]
  const index = units.findIndex((unit) => Math.abs(value) >= unit.value)
  if (index === -1) return Math.round(value).toLocaleString('en-US')

  let selected = index
  let unit = units[selected]!
  let scaled = Math.round((value / unit.value) * 10) / 10
  if (Math.abs(scaled) >= 1_000 && selected > 0) {
    unit = units[--selected]!
    scaled = Math.round((value / unit.value) * 10) / 10
  }

  return `${scaled.toLocaleString('en-US', { maximumFractionDigits: 1 })}${unit.suffix}`
}

function formatCost(value: number | null) {
  return value === null ? t('ai_chat.usage.amount_placeholder') : currencyFormat.format(value)
}

function formatRmb(value: number | null) {
  return value === null ? '' : rmbFormat.format(value * USD_TO_CNY)
}

function replayReceipt() {
  replayKey.value++
}

async function saveImage(action: 'copy' | 'download') {
  if (!printerSvg.value || !paperSvg.value || busy.value) return
  doneTimer.stop()
  doneAction.value = null
  errorStatus.value = ''
  busy.value = true

  try {
    await nextTick()
    await document.fonts.ready
    const blob = await renderReceiptImage(printerSvg.value, paperSvg.value, receiptId, t)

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
  printer: SVGSVGElement,
  paper: SVGSVGElement,
  id: string,
  translate: typeof t
) {
  const svgNs = 'http://www.w3.org/2000/svg'
  const width = RECEIPT_WIDTH
  const scale = 3
  const paperHeight = paper.viewBox.baseVal.height
  const height = PRINTER_PAPER_TOP + paperHeight
  const artwork = document.createElementNS(svgNs, 'svg')
  artwork.setAttribute('xmlns', svgNs)
  artwork.setAttribute('width', String(width * scale))
  artwork.setAttribute('height', String(height * scale))
  artwork.setAttribute('viewBox', `0 0 ${width} ${height}`)
  artwork.setAttribute('font-family', paper.getAttribute('font-family') ?? RECEIPT_FONT)

  const defs = document.createElementNS(svgNs, 'defs')
  const printerClone = printer.cloneNode(true) as SVGSVGElement
  const paperClone = paper.cloneNode(true) as SVGSVGElement
  for (const clone of [printerClone, paperClone]) {
    const cloneDefs = clone.querySelector('defs')
    if (!cloneDefs) continue
    while (cloneDefs.firstChild) defs.appendChild(cloneDefs.firstChild)
    cloneDefs.remove()
  }

  const clipId = `${id}-export-slot-clip`
  const slotClip = document.createElementNS(svgNs, 'clipPath')
  slotClip.setAttribute('id', clipId)
  const slotRect = document.createElementNS(svgNs, 'rect')
  slotRect.setAttribute('x', '16')
  slotRect.setAttribute('y', String(PRINTER_PAPER_TOP))
  slotRect.setAttribute('width', '368')
  slotRect.setAttribute('height', String(paperHeight))
  slotClip.appendChild(slotRect)
  defs.appendChild(slotClip)
  artwork.appendChild(defs)

  while (printerClone.firstChild) artwork.appendChild(printerClone.firstChild)
  const clippedPaper = document.createElementNS(svgNs, 'g')
  clippedPaper.setAttribute('clip-path', `url(#${clipId})`)
  const translatedPaper = document.createElementNS(svgNs, 'g')
  translatedPaper.setAttribute('transform', `translate(0 ${PRINTER_PAPER_TOP})`)
  while (paperClone.firstChild) translatedPaper.appendChild(paperClone.firstChild)
  clippedPaper.appendChild(translatedPaper)
  artwork.appendChild(clippedPaper)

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

function formatReceiptTime(date: Date) {
  const pad = (value: number) => String(value).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`
}

function truncateReceiptText(value: string, maxUnits: number) {
  let output = ''
  let units = 0

  for (const character of value) {
    const nextUnits = character.codePointAt(0)! > 127 ? 2 : 1
    if (units + nextUnits > maxUnits) return `${output.trimEnd()}…`
    output += character
    units += nextUnits
  }

  return output
}

function swatchStyle(value: ReceiptTheme): CSSProperties {
  return {
    '--swatch-paper': value.swatchBg,
    '--swatch-ink': value.swatchAccent,
    '--swatch-border': value.swatchBorder,
  } as CSSProperties
}
</script>

<template>
  <Dialog :open="open" @update:open="emit('update:open', $event)">
    <DialogContent
      class="flex max-h-[calc(100dvh-4rem)] min-h-0 w-[min(740px,calc(100vw-2rem))] max-w-none flex-col gap-0 overflow-hidden rounded-xl p-0 sm:max-w-none"
    >
      <div class="ai-usage-receipt">
        <aside class="ai-usage-receipt-settings">
          <DialogHeader>
            <DialogTitle>{{ t('ai_chat.usage.receipt.title') }}</DialogTitle>
            <DialogDescription class="sr-only">
              {{ t('ai_chat.usage.receipt.description') }}
            </DialogDescription>
          </DialogHeader>

          <section class="ai-usage-receipt-theme-section">
            <h3>{{ t('ai_chat.usage.receipt.paper_style') }}</h3>
            <div
              class="ai-usage-receipt-theme-options"
              role="radiogroup"
              :aria-label="t('ai_chat.usage.receipt.paper_style')"
            >
              <Button
                v-for="option in RECEIPT_THEMES"
                :key="option.id"
                type="button"
                variant="ghost"
                class="ai-usage-receipt-theme-button"
                :class="{ 'is-selected': selectedTheme === option.id }"
                role="radio"
                :aria-checked="selectedTheme === option.id"
                :aria-label="t(`ai_chat.usage.receipt.theme_${option.id}`)"
                @click="selectedTheme = option.id"
              >
                <span
                  class="ai-usage-receipt-swatch"
                  :style="swatchStyle(option)"
                  :data-texture="option.texture"
                  aria-hidden="true"
                >
                  <span />
                  <span />
                </span>
                <span class="ai-usage-receipt-theme-label">
                  {{ t(`ai_chat.usage.receipt.theme_${option.id}`) }}
                </span>
              </Button>
            </div>
          </section>

          <div class="ai-usage-receipt-actions">
            <Button
              type="button"
              size="lg"
              class="w-full"
              :disabled="busy || !usage"
              @click="saveImage('download')"
            >
              <Check v-if="doneAction === 'download'" class="size-4" aria-hidden="true" />
              <Download v-else class="size-4" aria-hidden="true" />
              {{
                doneAction === 'download'
                  ? t('ai_chat.usage.receipt.saved')
                  : t('ai_chat.usage.receipt.download_image')
              }}
            </Button>
            <div class="ai-usage-receipt-secondary-actions">
              <Button
                type="button"
                variant="secondary"
                :disabled="busy || !usage"
                @click="saveImage('copy')"
              >
                <Check v-if="doneAction === 'copy'" class="size-4" aria-hidden="true" />
                <Copy v-else class="size-4" aria-hidden="true" />
                {{
                  doneAction === 'copy'
                    ? t('ai_chat.usage.receipt.copied')
                    : t('ai_chat.usage.receipt.copy_image')
                }}
              </Button>
              <Button type="button" variant="secondary" :disabled="!usage" @click="replayReceipt">
                <Printer class="size-4" aria-hidden="true" />
                {{ t('ai_chat.usage.receipt.replay') }}
              </Button>
            </div>
            <p v-if="errorStatus" class="ai-usage-receipt-error" role="alert">
              {{ errorStatus }}
            </p>
          </div>
        </aside>

        <div class="ai-usage-receipt-stage">
          <p v-if="!usage" class="ai-usage-receipt-no-data">
            {{ t('ai_chat.usage.receipt.no_data') }}
          </p>
          <div v-else class="ai-usage-receipt-preview">
            <svg
              ref="printerSvg"
              :key="replayKey"
              class="ai-usage-receipt-printer-svg"
              xmlns="http://www.w3.org/2000/svg"
              :width="RECEIPT_WIDTH"
              :height="PRINTER_HEIGHT"
              :viewBox="`0 0 ${RECEIPT_WIDTH} ${PRINTER_HEIGHT}`"
              :font-family="RECEIPT_FONT"
              aria-hidden="true"
            >
              <defs>
                <linearGradient
                  :id="`${receiptId}-chassis`"
                  x1="0"
                  y1="12"
                  x2="0"
                  y2="84"
                  gradientUnits="userSpaceOnUse"
                >
                  <stop offset="0%" :stop-color="theme.chassisTop" />
                  <stop offset="100%" :stop-color="theme.chassisBottom" />
                </linearGradient>
                <linearGradient
                  :id="`${receiptId}-slot`"
                  x1="0"
                  y1="64"
                  x2="0"
                  y2="75"
                  gradientUnits="userSpaceOnUse"
                >
                  <stop offset="0%" :stop-color="theme.slotTop" />
                  <stop offset="100%" :stop-color="theme.slotBottom" />
                </linearGradient>
                <filter
                  :id="`${receiptId}-chassis-shadow`"
                  x="-8%"
                  y="-16%"
                  width="116%"
                  height="145%"
                >
                  <feDropShadow
                    dx="0"
                    dy="3"
                    stdDeviation="4"
                    :flood-color="theme.shadowColor"
                    :flood-opacity="theme.shadowOpacity * 1.1"
                  />
                </filter>
                <filter :id="`${receiptId}-led-glow`" x="-150%" y="-60%" width="400%" height="220%">
                  <feGaussianBlur stdDeviation="2.5" result="blur" />
                  <feMerge>
                    <feMergeNode in="blur" />
                    <feMergeNode in="SourceGraphic" />
                  </feMerge>
                </filter>
              </defs>
              <g>
                <rect
                  x="14"
                  y="12"
                  width="372"
                  height="72"
                  rx="16"
                  :fill="`url(#${receiptId}-chassis)`"
                  :stroke="theme.chassisStroke"
                  :filter="`url(#${receiptId}-chassis-shadow)`"
                  stroke-width="1"
                />
                <rect
                  x="22"
                  y="20"
                  width="356"
                  height="36"
                  rx="10"
                  :fill="theme.panelFill"
                  :stroke="theme.panelStroke"
                  stroke-width="1"
                />
                <rect
                  x="34"
                  y="29"
                  width="4.5"
                  height="18"
                  rx="2.25"
                  :fill="theme.ledColor"
                  :filter="`url(#${receiptId}-led-glow)`"
                  :class="{ 'is-printing': printing }"
                  class="ai-usage-receipt-led"
                />
                <text
                  x="362"
                  y="43"
                  text-anchor="end"
                  font-family="Georgia, Times New Roman, serif"
                  font-size="13.5"
                  font-weight="600"
                  :fill="theme.statusText"
                  class="ai-usage-receipt-printer-status"
                  data-printer-status
                >
                  <template v-if="printing">
                    <tspan>{{ t('ai_chat.usage.receipt.printing') }}</tspan>
                    <tspan v-for="index in dotCount" :key="index">.</tspan>
                  </template>
                  <template v-else>{{ t('ai_chat.usage.receipt.printer') }}</template>
                </text>
                <rect
                  x="24"
                  y="64"
                  width="352"
                  height="11"
                  rx="5.5"
                  :fill="`url(#${receiptId}-slot)`"
                />
              </g>
            </svg>

            <div
              class="ai-usage-receipt-paper-clip with-printer"
              :style="{ marginTop: PRINTER_OVERLAP_MARGIN }"
            >
              <div
                :key="replayKey"
                class="ai-usage-receipt-paper-motion"
                :class="{ 'is-printing': printing }"
                @animationend="printing = false"
              >
                <svg
                  ref="paperSvg"
                  class="ai-usage-receipt-paper-svg"
                  xmlns="http://www.w3.org/2000/svg"
                  :width="receiptLayout.svgWidth"
                  :height="receiptLayout.height"
                  :viewBox="receiptLayout.viewBox"
                  :font-family="RECEIPT_FONT"
                  role="img"
                  :aria-label="`${t('ai_chat.usage.receipt.current_month')} ${t('ai_chat.usage.receipt.all_models')} ${formatTokens(usage.totalTokens)} ${t('ai_chat.usage.receipt.token_unit')}`"
                  :data-texture="theme.texture"
                >
                  <defs>
                    <linearGradient
                      :id="`${receiptId}-slot-shadow`"
                      x1="0"
                      :y1="receiptLayout.paperTop"
                      x2="0"
                      :y2="receiptLayout.paperTop + 18"
                      gradientUnits="userSpaceOnUse"
                    >
                      <stop
                        offset="0%"
                        stop-color="#000000"
                        :stop-opacity="theme.slotShadowOpacity"
                      />
                      <stop offset="100%" stop-color="#000000" stop-opacity="0" />
                    </linearGradient>
                    <linearGradient
                      :id="`${receiptId}-paper`"
                      x1="0"
                      :y1="receiptLayout.paperTop"
                      x2="0"
                      :y2="receiptLayout.bottom"
                      gradientUnits="userSpaceOnUse"
                    >
                      <stop offset="0%" :stop-color="theme.paperTop" />
                      <stop offset="100%" :stop-color="theme.paperBottom" />
                    </linearGradient>
                    <filter
                      :id="`${receiptId}-paper-shadow`"
                      x="-10%"
                      y="-4%"
                      width="120%"
                      height="108%"
                    >
                      <feDropShadow
                        dx="0"
                        dy="4"
                        stdDeviation="6"
                        :flood-color="theme.shadowColor"
                        :flood-opacity="theme.shadowOpacity * 1.2"
                      />
                    </filter>
                    <pattern
                      v-if="theme.texture === 'paper'"
                      :id="`${receiptId}-texture`"
                      width="64"
                      height="64"
                      patternUnits="userSpaceOnUse"
                    >
                      <circle cx="9" cy="13" r="0.8" fill="#8b7355" opacity="0.12" />
                      <circle cx="37" cy="7" r="0.6" fill="#6f5a42" opacity="0.1" />
                      <circle cx="52" cy="24" r="0.9" fill="#a89070" opacity="0.11" />
                      <circle cx="21" cy="39" r="0.7" fill="#7d674c" opacity="0.1" />
                      <circle cx="46" cy="53" r="0.8" fill="#6f5a42" opacity="0.12" />
                      <circle cx="11" cy="57" r="0.6" fill="#9c8669" opacity="0.1" />
                      <path
                        d="M4 26c4-1 8 1 11 0M32 45c5 1 9-1 13 0M44 14c3 1 6 0 8-1"
                        fill="none"
                        stroke="#8a7459"
                        stroke-width="0.6"
                        opacity="0.09"
                      />
                      <path
                        d="M18 11c2 2 5 2 7 1M54 36c-2 2-5 3-7 2"
                        fill="none"
                        stroke="#ffffff"
                        stroke-width="0.6"
                        opacity="0.3"
                      />
                    </pattern>
                    <pattern
                      v-else-if="theme.texture === 'kraft'"
                      :id="`${receiptId}-texture`"
                      width="72"
                      height="72"
                      patternUnits="userSpaceOnUse"
                    >
                      <path
                        d="M5 10l9 2M24 6l6-2M47 14l11-3M14 29l12 1M41 31l8 3M60 24l7-2M8 49l10-3M29 53l13 2M54 47l9-2M17 65l8 2M44 64l11-2"
                        fill="none"
                        stroke="#7c542b"
                        stroke-linecap="round"
                        stroke-width="0.9"
                        opacity="0.16"
                      />
                      <path
                        d="M19 18l7-2M36 22l9 1M6 38l8 2M51 39l8-3M23 44l6-2M39 58l7 1M62 60l6-2"
                        fill="none"
                        stroke="#f6e6c8"
                        stroke-linecap="round"
                        stroke-width="0.8"
                        opacity="0.22"
                      />
                      <circle cx="12" cy="18" r="1.1" fill="#5e3c1b" opacity="0.14" />
                      <circle cx="33" cy="12" r="0.8" fill="#4f3116" opacity="0.15" />
                      <circle cx="58" cy="18" r="1" fill="#6e4923" opacity="0.13" />
                      <circle cx="26" cy="36" r="1.2" fill="#5b3a1b" opacity="0.12" />
                      <circle cx="64" cy="42" r="0.9" fill="#4d2f14" opacity="0.15" />
                      <circle cx="15" cy="56" r="1" fill="#6b4724" opacity="0.14" />
                      <circle cx="48" cy="68" r="0.8" fill="#4c2e13" opacity="0.14" />
                    </pattern>
                    <pattern
                      v-else-if="theme.texture === 'carbon'"
                      :id="`${receiptId}-texture`"
                      width="16"
                      height="16"
                      patternUnits="userSpaceOnUse"
                    >
                      <circle cx="4" cy="4" r="0.7" fill="#ffffff" opacity="0.045" />
                      <circle cx="12" cy="12" r="0.7" fill="#ffffff" opacity="0.045" />
                    </pattern>
                    <clipPath :id="`${receiptId}-paper-clip`">
                      <path :d="receiptLayout.paperPath" />
                    </clipPath>
                    <clipPath :id="`${receiptId}-owner-info`">
                      <rect x="102" y="16" width="248" height="52" />
                    </clipPath>
                  </defs>

                  <path
                    :d="receiptLayout.paperPath"
                    :fill="`url(#${receiptId}-paper)`"
                    :stroke="theme.paperStroke"
                    stroke-width="1"
                    :filter="`url(#${receiptId}-paper-shadow)`"
                  />
                  <rect
                    v-if="theme.texture !== 'none'"
                    x="32"
                    :y="receiptLayout.paperTop"
                    width="336"
                    :height="receiptLayout.bottom - receiptLayout.paperTop + 10"
                    :fill="`url(#${receiptId}-texture)`"
                    :clip-path="`url(#${receiptId}-paper-clip)`"
                  />
                  <rect
                    x="32.5"
                    :y="receiptLayout.paperTop"
                    width="335"
                    height="16"
                    :fill="`url(#${receiptId}-slot-shadow)`"
                  />

                  <g font-size="13" :fill="theme.inkPrimary">
                    <g role="img" :aria-label="`${title} ${t('ai_chat.usage.receipt.usage')}`">
                      <circle
                        cx="63"
                        :cy="receiptLayout.signatureTop + 11"
                        r="15"
                        :fill="theme.avatarBg"
                      />
                      <image
                        x="48"
                        :y="receiptLayout.signatureTop - 4"
                        width="30"
                        height="30"
                        :href="assistantAvatar"
                        preserveAspectRatio="xMidYMid meet"
                      />
                      <text
                        x="86"
                        :y="receiptLayout.signatureTop + 20"
                        font-family="'Snell Roundhand', 'Segoe Script', cursive"
                        font-size="24"
                        font-weight="600"
                        :fill="theme.inkAccent"
                      >
                        <tspan>{{ truncateReceiptText(title, 8) }}</tspan>
                        <tspan dx="4">{{ t('ai_chat.usage.receipt.usage') }}</tspan>
                      </text>
                    </g>

                    <g font-size="12">
                      <text x="50" :y="receiptLayout.metaTop + 12" :fill="theme.inkTertiary">
                        {{ t('ai_chat.usage.receipt.period') }}
                      </text>
                      <text
                        x="350"
                        :y="receiptLayout.metaTop + 12"
                        text-anchor="end"
                        font-weight="500"
                        :fill="theme.inkSecondary"
                      >
                        {{ t('ai_chat.usage.receipt.current_month') }}
                      </text>
                      <text x="50" :y="receiptLayout.metaTop + 32" :fill="theme.inkTertiary">
                        {{ t('ai_chat.usage.receipt.range') }}
                      </text>
                      <text
                        x="350"
                        :y="receiptLayout.metaTop + 32"
                        text-anchor="end"
                        font-weight="500"
                        :fill="theme.inkSecondary"
                      >
                        {{ t('ai_chat.usage.receipt.all_models') }}
                      </text>
                      <text x="50" :y="receiptLayout.metaTop + 52" :fill="theme.inkTertiary">
                        {{ t('ai_chat.usage.receipt.printed_at') }}
                      </text>
                      <text
                        x="350"
                        :y="receiptLayout.metaTop + 52"
                        text-anchor="end"
                        :fill="theme.inkTertiary"
                      >
                        {{ printedAt }}
                      </text>
                    </g>

                    <path
                      :d="`M50 ${receiptLayout.tableDividerY}h300`"
                      :stroke="theme.inkDivider"
                      stroke-dasharray="3 3.5"
                    />
                    <g :fill="theme.inkMuted" font-size="11" font-weight="600">
                      <text x="50" :y="receiptLayout.tableHeaderY">
                        {{ t('ai_chat.usage.receipt.model') }}
                      </text>
                      <text x="262" :y="receiptLayout.tableHeaderY" text-anchor="end">
                        {{ t('ai_chat.usage.receipt.token') }}
                      </text>
                      <text x="350" :y="receiptLayout.tableHeaderY" text-anchor="end">
                        {{ t('ai_chat.usage.receipt.usd') }}
                      </text>
                    </g>

                    <g
                      v-for="(item, index) in receiptLayout.items"
                      :key="`${item.model.providerId}:${item.model.modelId}:${index}`"
                      :transform="`translate(0 ${item.y})`"
                    >
                      <title>{{ item.model.providerId }} / {{ item.model.modelId }}</title>
                      <circle
                        cx="57"
                        cy="-3"
                        r="7"
                        :fill="theme.paperFlat"
                        :stroke="theme.inkPrimary"
                      />
                      <text x="57" y="0" text-anchor="middle" font-size="8" font-weight="700">
                        {{ item.providerInitial }}
                      </text>
                      <text x="72" y="1" font-size="13" font-weight="500">
                        {{ item.label }}
                      </text>
                      <g text-anchor="end" font-size="13">
                        <text x="262" y="1" font-weight="700">
                          {{ formatCompactTokens(item.model.totalTokens) }}
                        </text>
                        <text x="350" y="1" font-weight="500" :fill="theme.inkSecondary">
                          {{ formatCost(item.model.estimatedCostUsd) }}
                        </text>
                      </g>
                    </g>
                    <text
                      v-if="receiptLayout.items.length === 0"
                      x="200"
                      :y="receiptLayout.tableHeaderY + 28"
                      text-anchor="middle"
                      font-size="12"
                      :fill="theme.inkMuted"
                    >
                      {{ t('ai_chat.usage.receipt.no_models') }}
                    </text>

                    <g :transform="`translate(0 ${receiptLayout.detailTop})`">
                      <path d="M50 0h300" :stroke="theme.inkDivider" stroke-dasharray="3 3.5" />
                      <g
                        v-for="(row, index) in detailRows"
                        :key="row[0]"
                        :transform="`translate(0 ${20 + index * 19})`"
                      >
                        <text x="50" font-size="12" :fill="theme.inkTertiary">{{ row[0] }}</text>
                        <text
                          x="350"
                          text-anchor="end"
                          font-size="12.5"
                          font-weight="600"
                          :fill="theme.inkSecondary"
                        >
                          {{ row[1] }}
                        </text>
                      </g>
                    </g>

                    <g :transform="`translate(0 ${receiptLayout.totalTop})`">
                      <path
                        d="M50 0h300"
                        :stroke="theme.inkPrimary"
                        stroke-width="1.25"
                        stroke-dasharray="4 3"
                      />
                      <text x="50" y="24" font-size="13.5" font-weight="700">
                        {{ t('ai_chat.usage.total_tokens') }}
                      </text>
                      <text
                        x="350"
                        y="26"
                        text-anchor="end"
                        font-size="21"
                        font-weight="700"
                        :fill="theme.inkAccent"
                      >
                        {{ formatCompactTokens(usage.totalTokens) }}
                      </text>
                      <text
                        x="350"
                        y="42"
                        text-anchor="end"
                        font-size="11.5"
                        :fill="theme.inkTertiary"
                      >
                        {{ formatTokens(usage.totalTokens) }}
                        {{ t('ai_chat.usage.receipt.token_unit') }}
                      </text>
                      <text x="50" y="68" font-size="13.5" font-weight="700">
                        {{ t('ai_chat.usage.estimated_cost') }}
                      </text>
                      <text x="350" y="70" text-anchor="end" font-size="22" font-weight="700">
                        {{ formatCost(usage.estimatedCostUsd) }}
                      </text>
                      <text
                        v-if="usage.estimatedCostUsd !== null"
                        x="350"
                        y="86"
                        text-anchor="end"
                        font-size="11.5"
                        :fill="theme.inkSecondary"
                      >
                        {{
                          t('ai_chat.usage.receipt.approximate_cost', {
                            amount: formatRmb(usage.estimatedCostUsd),
                          })
                        }}
                      </text>
                      <text
                        x="350"
                        y="102"
                        text-anchor="end"
                        font-size="8.5"
                        :fill="theme.inkMuted"
                      >
                        {{ truncateReceiptText(pricingNote, 50) }}
                      </text>
                    </g>

                    <g :transform="`translate(0 ${receiptLayout.footerTop})`">
                      <path d="M50 0h300" :stroke="theme.inkDivider" stroke-dasharray="3 3.5" />
                      <circle cx="71" cy="42" r="19" :fill="theme.avatarBg" />
                      <text
                        x="71"
                        y="47"
                        text-anchor="middle"
                        font-size="14"
                        font-weight="700"
                        :fill="theme.inkPrimary"
                      >
                        {{ Array.from(receiptInitials)[0] || 'AI' }}
                      </text>
                      <circle
                        cx="71"
                        cy="42"
                        r="19"
                        fill="none"
                        :stroke="theme.avatarStroke"
                        stroke-width="1"
                      />
                      <g :clip-path="`url(#${receiptId}-owner-info)`">
                        <title>
                          @{{ receiptOwner }} · {{ t('ai_chat.usage.receipt.current_month') }} ·
                          {{ t('ai_chat.usage.receipt.all_models') }}
                        </title>
                        <text x="102" y="38" font-size="13.5" font-weight="700">
                          @{{ truncateReceiptText(receiptOwner, 28) }}
                        </text>
                        <text x="102" y="55" font-size="11.5" :fill="theme.inkTertiary">
                          {{ t('ai_chat.usage.receipt.current_month') }} ·
                          {{ t('ai_chat.usage.receipt.all_models') }}
                        </text>
                      </g>
                    </g>
                  </g>
                </svg>
              </div>
            </div>
          </div>
        </div>
      </div>
      <span class="sr-only" role="status">
        {{
          errorStatus ||
          (doneAction
            ? t(`ai_chat.usage.receipt.${doneAction === 'copy' ? 'copied' : 'saved'}`)
            : '')
        }}
      </span>
    </DialogContent>
  </Dialog>
</template>
