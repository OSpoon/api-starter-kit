<script setup lang="ts">
import { ref, toRefs } from 'vue'
import { useI18n } from 'vue-i18n'

import {
  PRINTER_HEIGHT,
  RECEIPT_FONT,
  RECEIPT_WIDTH,
} from '@/features/ai/components/receipt-constants'
import type { ReceiptTheme } from '@/features/ai/components/receipt-themes'

const props = defineProps<{
  receiptId: string
  theme: ReceiptTheme
  printing: boolean
  dotCount: number
}>()
const { receiptId, theme, printing, dotCount } = toRefs(props)
const { t } = useI18n()
const printerSvg = ref<SVGSVGElement | null>(null)
defineExpose({ getSvg: () => printerSvg.value })
</script>

<template>
  <svg
    ref="printerSvg"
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
      <filter :id="`${receiptId}-chassis-shadow`" x="-8%" y="-16%" width="116%" height="145%">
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
      <rect x="24" y="64" width="352" height="11" rx="5.5" :fill="`url(#${receiptId}-slot)`" />
    </g>
  </svg>
</template>
