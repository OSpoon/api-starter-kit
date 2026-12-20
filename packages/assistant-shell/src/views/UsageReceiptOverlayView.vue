<script setup lang="ts">
import AiChatUsageReceipt from '@api-starter-kit/ai-chat/components/AiChatUsageReceipt.vue'
import {
  USAGE_RECEIPT_UPDATED_EVENT,
  type UsageReceiptPayload,
} from '@api-starter-kit/ai-chat/components/usage-receipt-payload'
import { Button } from '@api-starter-kit/ui/button'
import { invoke } from '@tauri-apps/api/core'
import { listen, type UnlistenFn } from '@tauri-apps/api/event'
import { onBeforeUnmount, onMounted, ref } from 'vue'

const receipt = ref<UsageReceiptPayload | null>(null)
const replayToken = ref(0)
const error = ref('')
let unlisten: UnlistenFn | undefined

onMounted(async () => {
  try {
    unlisten = await listen<UsageReceiptPayload>(USAGE_RECEIPT_UPDATED_EVENT, (event) => {
      applyReceipt(event.payload)
    })
    const current = await invoke<UsageReceiptPayload | null>('usage_receipt_state')
    if (current) applyReceipt(current)
  } catch {
    error.value = '小票窗口无法读取数据。'
  }
})

onBeforeUnmount(() => unlisten?.())

function applyReceipt(next: UsageReceiptPayload) {
  receipt.value = next
  if (next.openSeq) {
    replayToken.value = next.openSeq
  } else {
    replayToken.value++
  }
}

function close() {
  void invoke('close_usage_receipt').catch(() => {})
}

function resize(height: number) {
  void invoke('resize_usage_receipt', { height }).catch(() => {})
}
</script>

<template>
  <AiChatUsageReceipt
    v-if="receipt"
    :open="true"
    :title="receipt.title"
    :owner-name="receipt.ownerName"
    :owner-initials="receipt.ownerInitials"
    :usage="receipt.usage"
    presentation="notch"
    :replay-token="replayToken"
    @update:open="close"
    @resize="resize"
  />
  <div v-else-if="error" class="usage-receipt-overlay-error" role="alert">
    <p>{{ error }}</p>
    <Button type="button" variant="secondary" size="sm" @click="close">关闭</Button>
  </div>
</template>
