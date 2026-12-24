<script setup lang="ts">
import { ref, watch } from 'vue'
import { Button } from '@api-starter-kit/ui/button'
import { Input } from '@api-starter-kit/ui/input'
import { Item, ItemActions, ItemContent, ItemMedia, ItemTitle } from '@api-starter-kit/ui/item'
import { MessageSquare } from '@lucide/vue'
import type { AiChatExtensionUiRequest } from '@api-starter-kit/ai-chat-contract'

const props = defineProps<{
  request: AiChatExtensionUiRequest
  disabled?: boolean
}>()

const emit = defineEmits<{
  respond: [value: string | boolean | undefined]
}>()

const inputValue = ref('')

watch(
  () => props.request.requestId,
  () => {
    inputValue.value = ''
  }
)
</script>

<template>
  <Item variant="outline" size="sm" class="mb-2 items-start">
    <ItemMedia variant="icon" class="mt-0.5 shrink-0">
      <MessageSquare class="size-4 text-muted-foreground" aria-hidden="true" />
    </ItemMedia>
    <ItemContent class="min-w-0 gap-2">
      <ItemTitle class="line-clamp-none w-full whitespace-normal">
        {{ request.title }}
      </ItemTitle>
      <p v-if="request.message" class="wrap-break-word text-sm text-muted-foreground">
        {{ request.message }}
      </p>

      <div v-if="request.method === 'select'" class="flex w-full flex-wrap gap-2">
        <Button
          v-for="option in request.options ?? []"
          :key="option"
          type="button"
          size="sm"
          variant="outline"
          :disabled="disabled"
          @click="emit('respond', option)"
        >
          {{ option }}
        </Button>
      </div>

      <Input
        v-else-if="request.method === 'input'"
        v-model="inputValue"
        type="text"
        :placeholder="request.placeholder ?? ''"
        :disabled="disabled"
        @keydown.enter.prevent="emit('respond', inputValue)"
      />

      <ItemActions
        class="mt-1 w-full flex-col items-stretch sm:flex-row sm:items-center sm:justify-end"
      >
        <Button
          type="button"
          size="sm"
          variant="outline"
          class="sm:min-w-20"
          :disabled="disabled"
          @click="emit('respond', request.method === 'confirm' ? false : undefined)"
        >
          取消
        </Button>
        <Button
          v-if="request.method === 'confirm'"
          type="button"
          size="sm"
          variant="default"
          class="sm:min-w-20"
          :disabled="disabled"
          @click="emit('respond', true)"
        >
          确认
        </Button>
        <Button
          v-else-if="request.method === 'input'"
          type="button"
          size="sm"
          variant="default"
          class="sm:min-w-20"
          :disabled="disabled"
          @click="emit('respond', inputValue)"
        >
          提交
        </Button>
      </ItemActions>
    </ItemContent>
  </Item>
</template>
