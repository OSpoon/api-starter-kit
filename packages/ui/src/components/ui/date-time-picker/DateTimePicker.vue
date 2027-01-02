<script setup lang="ts">
import { CalendarDate } from '@internationalized/date'
import { Calendar as CalendarIcon } from '@lucide/vue'
import { computed } from 'vue'
import type { HTMLAttributes } from 'vue'
import { useI18n } from 'vue-i18n'
import type { DateValue } from 'reka-ui'
import { useVModel } from '@vueuse/core'
import { toDate } from 'reka-ui/date'

import { Button } from '../button'
import { Calendar } from '../calendar'
import { Popover, PopoverContent, PopoverTrigger } from '../popover'
import { TimePicker } from '../time-picker'
import { cn } from '../../../lib/utils'

defineOptions({ inheritAttrs: false })

const props = defineProps<{
  id?: string
  date?: Date
  disabled?: boolean
  class?: HTMLAttributes['class']
}>()

const emit = defineEmits<{
  'update:date': [date: Date]
}>()

const { t, locale } = useI18n()
const selectedDate = useVModel(props, 'date', emit, { passive: true })
const selectedCalendarDate = computed<DateValue | undefined>(() => {
  const date = selectedDate.value
  return date
    ? new CalendarDate(date.getFullYear(), date.getMonth() + 1, date.getDate())
    : undefined
})
const timeValue = computed<Date | undefined>({
  get: () => selectedDate.value,
  set: (date) => {
    if (date) selectedDate.value = date
  },
})
const displayValue = computed(() => {
  if (!selectedDate.value) return t('time_picker.datetime_placeholder')

  return new Intl.DateTimeFormat(locale.value, {
    dateStyle: 'medium',
    timeStyle: 'medium',
    hourCycle: 'h23',
  }).format(selectedDate.value)
})

function updateDate(date: Date) {
  selectedDate.value = date
}

function handleCalendarUpdate(date: DateValue | undefined) {
  if (!date) return

  const next = selectedDate.value ? new Date(selectedDate.value) : toDate(date)
  next.setFullYear(date.year, date.month - 1, date.day)
  updateDate(next)
}
</script>

<template>
  <Popover>
    <PopoverTrigger as-child>
      <Button
        v-bind="$attrs"
        :id="props.id"
        type="button"
        variant="outline"
        :disabled="props.disabled"
        :class="
          cn('h-9 w-[280px] max-w-full justify-start gap-2 text-left font-normal', props.class)
        "
      >
        <CalendarIcon class="size-4 shrink-0" />
        <span :class="cn('truncate', !selectedDate && 'text-muted-foreground')">
          {{ displayValue }}
        </span>
      </Button>
    </PopoverTrigger>

    <PopoverContent
      align="start"
      class="w-[280px] max-w-[calc(100vw-2rem)] gap-0 overflow-hidden p-0"
    >
      <Calendar
        class="w-full"
        :locale="locale"
        :model-value="selectedCalendarDate"
        :disabled="props.disabled"
        @update:model-value="handleCalendarUpdate"
      />
      <div class="border-border border-t px-3 py-3">
        <TimePicker
          v-model:date="timeValue"
          class="w-full justify-center"
          with-seconds
          with-labels
          :disabled="props.disabled"
        />
      </div>
    </PopoverContent>
  </Popover>
</template>
