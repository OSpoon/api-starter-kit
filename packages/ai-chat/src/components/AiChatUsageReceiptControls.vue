<script setup lang="ts">
import { Button } from '@api-starter-kit/ui/button'
import { DialogDescription, DialogHeader, DialogTitle } from '@api-starter-kit/ui/dialog'
import { Check, Copy, Download, Printer } from '@lucide/vue'
import { useI18n } from 'vue-i18n'

import { RECEIPT_THEMES, type ReceiptThemeId } from './receipt-themes'

defineProps<{
  presentation?: 'dialog' | 'notch'
  selectedTheme: ReceiptThemeId
  busy: boolean
  hasUsage: boolean
  doneAction: 'copy' | 'download' | null
  errorStatus: string
}>()

const emit = defineEmits<{
  'update:selectedTheme': [theme: ReceiptThemeId]
  copy: []
  download: []
  replay: []
  close: []
}>()

const { t } = useI18n()
</script>

<template>
  <aside class="ai-usage-receipt-settings">
    <header v-if="presentation === 'notch'" class="sr-only">
      <h2>{{ t('ai_chat.usage.receipt.title') }}</h2>
      <p>{{ t('ai_chat.usage.receipt.description') }}</p>
    </header>
    <DialogHeader v-else>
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
          @click="emit('update:selectedTheme', option.id)"
        >
          <span
            class="ai-usage-receipt-swatch"
            :style="{
              '--swatch-paper': option.swatchBg,
              '--swatch-ink': option.swatchAccent,
              '--swatch-border': option.swatchBorder,
            }"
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
        :disabled="busy || !hasUsage"
        @click="emit('download')"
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
          :disabled="busy || !hasUsage"
          @click="emit('copy')"
        >
          <Check v-if="doneAction === 'copy'" class="size-4" aria-hidden="true" />
          <Copy v-else class="size-4" aria-hidden="true" />
          {{
            doneAction === 'copy'
              ? t('ai_chat.usage.receipt.copied')
              : t('ai_chat.usage.receipt.copy_image')
          }}
        </Button>
        <Button
          type="button"
          variant="secondary"
          :aria-label="t('ai_chat.usage.receipt.replay')"
          :disabled="!hasUsage"
          @click="emit('replay')"
        >
          <Printer class="size-4" aria-hidden="true" />
          {{ t('ai_chat.usage.receipt.replay') }}
        </Button>
        <Button
          v-if="presentation === 'notch'"
          type="button"
          variant="ghost"
          @click="emit('close')"
        >
          {{ t('common.cancel') }}
        </Button>
      </div>
      <p v-if="errorStatus" class="ai-usage-receipt-error" role="alert">
        {{ errorStatus }}
      </p>
    </div>
  </aside>
</template>
