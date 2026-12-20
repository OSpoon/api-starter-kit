<script setup lang="ts">
import { watch } from 'vue'
import type { SelectRootEmits, SelectRootProps } from 'reka-ui'
import { SelectRoot, useForwardPropsEmits } from 'reka-ui'

import { blurActiveElement } from '../../../lib/focus'

const props = defineProps<SelectRootProps>()
const emits = defineEmits<SelectRootEmits>()

const forwarded = useForwardPropsEmits(props, emits)

function handleOpenChange(open: boolean) {
  if (open) {
    blurActiveElement()
  }

  emits('update:open', open)
}

watch(
  () => props.open,
  (open, previous) => {
    if (open && !previous) {
      blurActiveElement()
    }
  },
  { flush: 'sync' }
)
</script>

<template>
  <SelectRoot
    v-slot="slotProps"
    data-slot="select"
    v-bind="forwarded"
    @update:open="handleOpenChange"
  >
    <slot v-bind="slotProps" />
  </SelectRoot>
</template>
