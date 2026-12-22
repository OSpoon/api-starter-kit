<script setup lang="ts">
import { Check, Minus, Plus, X } from '@lucide/vue'
import { useI18n } from 'vue-i18n'

import { Button } from '@api-starter-kit/ui/button'
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@api-starter-kit/ui/dialog'
import { Separator } from '@api-starter-kit/ui/separator'
import type { AppSettings, LockDelay } from '../services/settings'
import { LOCK_DELAYS, MAX_TIME_OFFSET_SECONDS } from '../services/settings'

const props = defineProps<{ busy: boolean; settings: AppSettings }>()
const emit = defineEmits<{ save: [settings: AppSettings] }>()
const open = defineModel<boolean>('open', { required: true })
const { t } = useI18n()

const lockLabels: Record<LockDelay, string> = {
  0: 'lockImmediately',
  30: 'lockAfter30',
  60: 'lockAfter60',
  300: 'lockAfter300',
}

function setLockDelay(lockDelaySeconds: LockDelay): void {
  if (lockDelaySeconds !== props.settings.lockDelaySeconds)
    emit('save', { ...props.settings, lockDelaySeconds })
}

function shiftOffset(delta: number): void {
  const next = Math.max(
    -MAX_TIME_OFFSET_SECONDS,
    Math.min(MAX_TIME_OFFSET_SECONDS, props.settings.timeOffsetSeconds + delta)
  )
  if (next !== props.settings.timeOffsetSeconds)
    emit('save', { ...props.settings, timeOffsetSeconds: next })
}

function resetOffset(): void {
  if (props.settings.timeOffsetSeconds !== 0)
    emit('save', { ...props.settings, timeOffsetSeconds: 0 })
}
</script>

<template>
  <Dialog v-model:open="open">
    <DialogContent :show-close-button="false" class="w-[calc(100%-3rem)] max-w-[22rem]">
      <DialogHeader class="flex-row items-start justify-between gap-4 space-y-0 text-left">
        <div>
          <p
            class="mb-1 text-[10px] font-semibold tracking-[0.11em] text-muted-foreground uppercase"
          >
            {{ t('appName') }}
          </p>
          <DialogTitle>{{ t('settingsTitle') }}</DialogTitle>
        </div>
        <DialogClose as-child>
          <Button variant="ghost" size="icon-sm" :aria-label="t('close')" :title="t('close')"
            ><X :size="19"
          /></Button>
        </DialogClose>
      </DialogHeader>
      <DialogDescription>{{ t('settingsDescription') }}</DialogDescription>

      <section class="grid gap-2" :aria-label="t('lockDelayTitle')">
        <h3 class="m-0 text-sm font-medium">{{ t('lockDelayTitle') }}</h3>
        <p class="m-0 text-xs text-muted-foreground">{{ t('lockDelayHint') }}</p>
        <Button
          v-for="delay in LOCK_DELAYS"
          :key="delay"
          variant="outline"
          class="justify-between"
          :aria-pressed="settings.lockDelaySeconds === delay"
          :disabled="busy"
          @click="setLockDelay(delay)"
          >{{ t(lockLabels[delay]) }}<Check v-if="settings.lockDelaySeconds === delay" :size="17"
        /></Button>
      </section>

      <Separator />

      <section class="grid gap-2" :aria-label="t('timeCorrectionTitle')">
        <h3 class="m-0 text-sm font-medium">{{ t('timeCorrectionTitle') }}</h3>
        <p class="m-0 text-xs text-muted-foreground">{{ t('timeCorrectionHint') }}</p>
        <div class="flex items-center justify-between gap-2">
          <Button
            variant="outline"
            size="icon"
            :aria-label="t('timeEarlier')"
            :disabled="busy || settings.timeOffsetSeconds <= -MAX_TIME_OFFSET_SECONDS"
            @click="shiftOffset(-1)"
            ><Minus :size="17"
          /></Button>
          <span class="font-mono text-sm tabular-nums" aria-live="polite">{{
            t('timeOffsetValue', { seconds: settings.timeOffsetSeconds })
          }}</span>
          <Button
            variant="outline"
            size="icon"
            :aria-label="t('timeLater')"
            :disabled="busy || settings.timeOffsetSeconds >= MAX_TIME_OFFSET_SECONDS"
            @click="shiftOffset(1)"
            ><Plus :size="17"
          /></Button>
        </div>
        <Button
          variant="ghost"
          size="sm"
          :disabled="busy || settings.timeOffsetSeconds === 0"
          @click="resetOffset"
          >{{ t('timeReset') }}</Button
        >
      </section>
    </DialogContent>
  </Dialog>
</template>
