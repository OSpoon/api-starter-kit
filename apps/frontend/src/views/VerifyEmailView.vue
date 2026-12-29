<script setup lang="ts">
import { Button } from '@api-starter-kit/ui/button'
import CardPageShell from '@api-starter-kit/ui/common/CardPageShell.vue'

import { verifyEmailToken } from '@/features/mail/api'

const route = useRoute()
const router = useRouter()
const state = ref<'loading' | 'success' | 'error'>('loading')
const errorMessage = ref('')

onMounted(async () => {
  const token = typeof route.query.token === 'string' ? route.query.token : ''
  if (!token) {
    state.value = 'error'
    errorMessage.value = '验证链接缺少有效令牌'
    return
  }
  try {
    await verifyEmailToken(token)
    state.value = 'success'
  } catch (error) {
    state.value = 'error'
    errorMessage.value = error instanceof Error ? error.message : '邮箱验证失败或链接已过期'
  }
})
</script>

<template>
  <CardPageShell title="邮箱验证" description="正在确认您的邮箱地址。" muted>
    <div v-if="state === 'loading'" class="py-4 text-center text-sm text-muted-foreground">
      正在验证，请稍候...
    </div>
    <div v-else-if="state === 'success'" class="space-y-4">
      <p class="rounded-lg bg-emerald-500/10 p-4 text-sm text-emerald-700 dark:text-emerald-400">
        您的邮箱地址已成功验证。
      </p>
      <Button class="w-full" @click="router.push('/profile')">前往个人资料</Button>
    </div>
    <div v-else class="space-y-4">
      <p class="rounded-lg bg-destructive/10 p-4 text-sm text-destructive">
        {{ errorMessage }}
      </p>
      <Button variant="outline" class="w-full" @click="router.push('/login')">返回登录</Button>
    </div>
  </CardPageShell>
</template>
