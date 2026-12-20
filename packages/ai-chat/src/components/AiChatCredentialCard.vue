<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { Button } from '@api-starter-kit/ui/button'
import { Copy } from '@lucide/vue'

import type { AiChatCredentialDisclosure } from '../api'

defineProps<{
  credential: AiChatCredentialDisclosure
}>()

const emit = defineEmits<{
  copy: [credential: AiChatCredentialDisclosure]
  dismiss: []
}>()

const { t } = useI18n()
</script>

<template>
  <div class="mb-2 rounded-md border bg-muted/60 px-2.5 py-2 text-xs">
    <p class="font-medium">{{ credential.label }}</p>
    <code class="mt-1 block break-all">{{ credential.value }}</code>
    <div class="mt-1 flex gap-1">
      <Button size="sm" variant="ghost" @click="emit('copy', credential)">
        <Copy class="size-3.5" />
        {{ t('ai_chat.credential.copy') }}
      </Button>
      <Button size="sm" variant="ghost" @click="emit('dismiss')">
        {{ t('common.close') }}
      </Button>
    </div>
  </div>
</template>
