<script setup lang="ts">
import { toRefs } from 'vue'

import { Dialog, DialogContent } from '@/components/ui/dialog'
import AiChatUsageReceiptControls from '@/features/ai/components/AiChatUsageReceiptControls.vue'
import AiChatUsageReceiptPaper from '@/features/ai/components/AiChatUsageReceiptPaper.vue'
import AiChatUsageReceiptPrinter from '@/features/ai/components/AiChatUsageReceiptPrinter.vue'
import {
  type AiChatUsageReceiptEmits,
  type AiChatUsageReceiptProps,
  useAiChatUsageReceipt,
} from '@/features/ai/components/useAiChatUsageReceipt'

const props = defineProps<AiChatUsageReceiptProps>()
const emit = defineEmits<AiChatUsageReceiptEmits>()
const { open, title, ownerName, ownerInitials, usage, presentation } = toRefs(props)
const {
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
} = useAiChatUsageReceipt(props, emit)
</script>

<template>
  <Dialog :open="presentation === 'notch' || open" @update:open="emit('update:open', $event)">
    <component
      :is="presentation === 'notch' ? 'main' : DialogContent"
      v-bind="
        presentation === 'notch'
          ? { class: 'usage-receipt-overlay' }
          : {
              showCloseButton: true,
              class:
                'flex max-h-[calc(100dvh-4rem)] min-h-0 w-[min(740px,calc(100vw-2rem))] max-w-none flex-col gap-0 overflow-hidden rounded-xl p-0 sm:max-w-none',
            }
      "
    >
      <div
        class="ai-usage-receipt"
        :class="`ai-usage-receipt--${presentation ?? 'dialog'}`"
        @click="
          presentation === 'notch' &&
          $event.target === $event.currentTarget &&
          emit('update:open', false)
        "
      >
        <div v-if="presentation === 'notch'" class="usage-notch-shell" aria-hidden="true">
          <svg class="usage-notch-ear" viewBox="0 0 12 12" fill="none">
            <path d="M12 0H0C6.627 0 12 5.373 12 12V0Z" fill="#000000" />
          </svg>
          <div class="usage-notch-body">
            <div class="usage-notch-panel">
              <span class="usage-notch-led" :class="{ 'is-printing': printing }" />
              <span class="usage-notch-status">
                {{
                  printing
                    ? `${t('ai_chat.usage.receipt.printing')}${'.'.repeat(dotCount)}`
                    : t('ai_chat.usage.receipt.printer')
                }}
              </span>
            </div>
            <div class="usage-notch-slot" />
          </div>
          <svg class="usage-notch-ear" viewBox="0 0 12 12" fill="none">
            <path d="M0 0H12C5.373 0 0 5.373 0 12V0Z" fill="#000000" />
          </svg>
        </div>

        <AiChatUsageReceiptControls
          v-model:selected-theme="selectedTheme"
          :presentation="presentation"
          :busy="busy"
          :has-usage="Boolean(usage)"
          :done-action="doneAction"
          :error-status="errorStatus"
          @copy="saveImage('copy')"
          @download="saveImage('download')"
          @replay="replayReceipt"
          @close="emit('update:open', false)"
        />

        <div class="ai-usage-receipt-stage">
          <p v-if="!usage" class="ai-usage-receipt-no-data">
            {{ t('ai_chat.usage.receipt.no_data') }}
          </p>
          <div v-else class="ai-usage-receipt-preview">
            <AiChatUsageReceiptPrinter
              v-if="presentation !== 'notch'"
              :key="replayKey"
              ref="printerArtwork"
              :receipt-id="receiptId"
              :theme="theme"
              :printing="printing"
              :dot-count="dotCount"
            />
            <AiChatUsageReceiptPaper
              ref="paperArtwork"
              :receipt-id="receiptId"
              :title="title"
              :owner-name="ownerName"
              :owner-initials="ownerInitials"
              :usage="usage"
              :presentation="presentation"
              :theme="theme"
              :printed-at="printedAt"
              :printing="printing"
              :replay-key="replayKey"
              @animation-end="printing = false"
            />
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
    </component>
  </Dialog>
</template>
