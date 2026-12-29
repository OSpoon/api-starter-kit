<script setup lang="ts">
import { Button } from '@api-starter-kit/ui/button'
import CardPageShell from '@api-starter-kit/ui/common/CardPageShell.vue'
import { Field, FieldGroup, FieldLabel } from '@api-starter-kit/ui/field'
import { Input } from '@api-starter-kit/ui/input'
import { toast } from 'vue-sonner'

import { requestPasswordReset } from '@/features/mail/api'

const router = useRouter()
const email = ref('')
const submitting = ref(false)
const submitted = ref(false)

async function handleSubmit() {
  if (!email.value.trim()) return
  submitting.value = true
  try {
    await requestPasswordReset(email.value.trim())
    submitted.value = true
  } catch (error) {
    toast.error(error instanceof Error ? error.message : '提交失败，请稍后重试')
  } finally {
    submitting.value = false
  }
}
</script>

<template>
  <CardPageShell
    title="找回密码"
    description="输入注册邮箱，如果该账户存在，我们将向您发送重置密码链接。"
    muted
  >
    <div v-if="submitted" class="space-y-4">
      <p class="rounded-lg bg-muted/50 p-4 text-sm text-foreground">
        已受理您的请求。如果该邮箱对应有效账户且邮件服务已配置，请前往邮箱查收重置链接（30
        分钟内有效）。
      </p>
      <Button variant="outline" class="w-full" @click="router.push('/login')">返回登录</Button>
    </div>

    <form v-else @submit.prevent="handleSubmit">
      <FieldGroup>
        <Field>
          <FieldLabel for="forgot-email">邮箱</FieldLabel>
          <Input
            id="forgot-email"
            v-model="email"
            type="email"
            autocomplete="email"
            placeholder="name@example.com"
            required
            :disabled="submitting"
          />
        </Field>
        <Field>
          <Button type="submit" class="w-full" :disabled="submitting || !email.trim()">
            {{ submitting ? '提交中...' : '发送重置链接' }}
          </Button>
          <Button
            type="button"
            variant="ghost"
            class="w-full"
            :disabled="submitting"
            @click="router.push('/login')"
          >
            返回登录
          </Button>
        </Field>
      </FieldGroup>
    </form>
  </CardPageShell>
</template>
