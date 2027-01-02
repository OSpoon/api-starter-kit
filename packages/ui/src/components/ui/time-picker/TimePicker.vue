<script setup lang="ts">
import { computed, ref, useId } from 'vue'
import { useI18n } from 'vue-i18n'
import { useVModel } from '@vueuse/core'
import type { HTMLAttributes } from 'vue'

import { Label } from '../label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../select'
import { cn } from '../../../lib/utils'
import TimePickerInput from './TimePickerInput.vue'
import {
  display12HourValue,
  setDateByType,
  type Period,
  type TimePickerType,
} from './time-picker-utils'

type PickerPart = TimePickerType | 'period'

const props = withDefaults(
  defineProps<{
    id?: string
    date?: Date
    withSeconds?: boolean
    withPeriod?: boolean
    withLabels?: boolean
    disabled?: boolean
    readonly?: boolean
    class?: HTMLAttributes['class']
  }>(),
  {
    withSeconds: false,
    withPeriod: false,
    withLabels: false,
  }
)

const emit = defineEmits<{
  'update:date': [date: Date]
}>()

const { t } = useI18n()
const root = ref<HTMLElement>()
const modelDate = useVModel(props, 'date', emit, { passive: true })
const id = props.id ?? useId()
const currentDate = computed(() => modelDate.value ?? startOfToday())
const parts = computed<PickerPart[]>(() => [
  props.withPeriod ? '12hours' : 'hours',
  'minutes',
  ...(props.withSeconds ? ['seconds' as const] : []),
  ...(props.withPeriod ? ['period' as const] : []),
])
const labels: Record<PickerPart, string> = {
  hours: 'hours',
  '12hours': 'hours',
  minutes: 'minutes',
  seconds: 'seconds',
  period: 'period',
}

const period = computed<Period>({
  get: () => (currentDate.value.getHours() >= 12 ? 'PM' : 'AM'),
  set: (next) => {
    const hours = display12HourValue(currentDate.value.getHours())
    updateDate(setDateByType(currentDate.value, hours, '12hours', next))
  },
})

function startOfToday() {
  const date = new Date()
  date.setHours(0, 0, 0, 0)
  return date
}

function updateDate(date: Date) {
  modelDate.value = date
}

function focusPart(index: number) {
  const part = parts.value[index]
  if (!part) return
  root.value?.querySelector<HTMLElement>(`[data-time-picker-part="${part}"]`)?.focus()
}
</script>

<template>
  <div
    ref="root"
    :class="cn('flex gap-2', props.withLabels ? 'items-end' : 'items-center', props.class)"
  >
    <template v-for="(part, index) in parts" :key="part">
      <span
        v-if="index > 0 && part !== 'period'"
        aria-hidden="true"
        :class="
          cn(
            'text-muted-foreground select-none font-medium',
            props.withLabels ? 'flex h-9 items-center text-sm' : 'text-sm'
          )
        "
      >
        :
      </span>

      <div v-if="part !== 'period'" class="grid gap-1.5 text-center">
        <Label
          v-if="props.withLabels"
          :for="`${id}-${part}`"
          class="text-muted-foreground justify-center text-xs font-normal"
        >
          {{ t(`time_picker.${labels[part]}`) }}
        </Label>
        <TimePickerInput
          :id="`${id}-${part}`"
          :picker="part"
          :date="currentDate"
          :period="period"
          :disabled="props.disabled"
          :readonly="props.readonly"
          :aria-label="t(`time_picker.${labels[part]}`)"
          @update:date="updateDate"
          @left-focus="focusPart(index - 1)"
          @right-focus="focusPart(index + 1)"
        />
      </div>

      <div v-else class="grid gap-1.5 text-center">
        <Label
          v-if="props.withLabels"
          :for="`${id}-period`"
          class="text-muted-foreground justify-center text-xs font-normal"
        >
          {{ t('time_picker.period') }}
        </Label>
        <div class="flex h-9 items-center">
          <Select v-model="period" :disabled="props.disabled || props.readonly">
            <SelectTrigger
              :id="`${id}-period`"
              data-time-picker-part="period"
              :aria-label="t('time_picker.period')"
              class="h-9 w-[68px] gap-0 px-2 focus:bg-accent focus:text-accent-foreground"
              @keydown.left.prevent="focusPart(index - 1)"
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="AM">AM</SelectItem>
              <SelectItem value="PM">PM</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>
    </template>
  </div>
</template>
