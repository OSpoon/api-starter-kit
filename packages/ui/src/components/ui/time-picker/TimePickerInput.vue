<script setup lang="ts">
import type { HTMLAttributes } from 'vue'
import { computed, ref, watch } from 'vue'
import { Input } from '../input'
import { cn } from '../../../lib/utils'
import {
  getArrowByType,
  getDateByType,
  setDateByType,
  type Period,
  type TimePickerType,
} from './time-picker-utils'

const props = defineProps<{
  id: string
  picker: TimePickerType
  date: Date
  period?: Period
  disabled?: boolean
  readonly?: boolean
  class?: HTMLAttributes['class']
}>()

const emit = defineEmits<{
  'update:date': [date: Date]
  leftFocus: []
  rightFocus: []
}>()

const flag = ref(false)
const previousDigit = ref('0')
const calculatedValue = computed(() => getDateByType(props.date, props.picker))

watch(flag, (active, _previous, onCleanup) => {
  if (!active) return

  const timeout = window.setTimeout(() => {
    flag.value = false
  }, 2000)
  onCleanup(() => window.clearTimeout(timeout))
})

function getNextValue(digit: string) {
  if (props.picker === '12hours' && flag.value) {
    if (calculatedValue.value[1] === '1' && previousDigit.value === '0') return `0${digit}`
  }

  return flag.value ? `${calculatedValue.value[1]}${digit}` : `0${digit}`
}

function handleKeydown(event: KeyboardEvent) {
  if (event.key === 'Tab' || props.disabled || props.readonly) return
  event.preventDefault()

  if (event.key === 'ArrowRight') emit('rightFocus')
  if (event.key === 'ArrowLeft') emit('leftFocus')

  if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
    const step = event.key === 'ArrowUp' ? 1 : -1
    emit(
      'update:date',
      setDateByType(
        props.date,
        getArrowByType(calculatedValue.value, step, props.picker),
        props.picker,
        props.period
      )
    )
    flag.value = false
    return
  }

  if (/^\d$/.test(event.key)) {
    const nextValue = getNextValue(event.key)
    if (props.picker === '12hours') previousDigit.value = event.key
    if (flag.value) emit('rightFocus')
    flag.value = !flag.value
    emit('update:date', setDateByType(props.date, nextValue, props.picker, props.period))
  }
}
</script>

<template>
  <Input
    :id="props.id"
    :model-value="calculatedValue"
    :disabled="props.disabled"
    :readonly="props.readonly"
    :data-time-picker-part="props.picker"
    type="tel"
    inputmode="decimal"
    autocomplete="off"
    maxlength="2"
    :class="
      cn(
        'h-9 w-12 rounded-md px-0 text-center font-mono text-sm tabular-nums caret-transparent focus:bg-accent focus:text-accent-foreground [&::-webkit-inner-spin-button]:appearance-none',
        props.class
      )
    "
    @keydown="handleKeydown"
  />
</template>
