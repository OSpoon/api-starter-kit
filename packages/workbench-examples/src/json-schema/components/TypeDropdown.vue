<script setup lang="ts">
import { computed } from 'vue'
import { NativeSelect } from '@api-starter-kit/ui/native-select'

import { cn } from '../lib/utils.ts'
import { getTypeColor, getTypeLabel } from '../lib/utils.ts'
import type { SchemaType } from '../types/jsonSchema.ts'

const props = withDefaults(
  defineProps<{ modelValue: SchemaType; class?: string; readOnly?: boolean }>(),
  { readOnly: false }
)
const emit = defineEmits<{ 'update:modelValue': [value: SchemaType] }>()

const typeOptions: SchemaType[] = ['string', 'number', 'boolean', 'object', 'array', 'null']

const options = computed(() =>
  typeOptions.map((type) => ({ value: type, label: getTypeLabel(type), color: getTypeColor(type) }))
)
</script>

<template>
  <NativeSelect
    :model-value="modelValue"
    size="sm"
    :disabled="readOnly"
    @update:model-value="emit('update:modelValue', $event as SchemaType)"
    :class="
      cn(
        `
          min-w-23 rounded-md border border-input bg-transparent px-2 py-1
          text-xs font-medium
        `,
        `
          outline-none
          focus-visible:border-ring focus-visible:ring-3
          focus-visible:ring-ring/50
        `,
        'disabled:cursor-not-allowed disabled:opacity-50',
        props.class
      )
    "
  >
    <option v-for="opt in options" :key="opt.value" :value="opt.value" :class="opt.color">
      {{ opt.label }}
    </option>
  </NativeSelect>
</template>
