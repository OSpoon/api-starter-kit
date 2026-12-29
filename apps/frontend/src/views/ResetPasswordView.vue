<script setup lang="ts">
import { Button } from '@api-starter-kit/ui/button'
import CardPageShell from '@api-starter-kit/ui/common/CardPageShell.vue'
import { Field, FieldGroup, FieldLabel } from '@api-starter-kit/ui/field'
import { Input } from '@api-starter-kit/ui/input'
import { toast } from 'vue-sonner'

import PasswordStrength from '@/components/PasswordStrength.vue'
import { confirmPasswordReset } from '@/features/mail/api'

const route = useRoute()
const router = useRouter()

const token = computed(() => (typeof route.query.token === 'string' ? route.query.token : ''))
const password = ref('')
const passwordConfirmation = ref('')
const submitting = ref(false)
const done = ref(false)

async function handleSubmit() {
  if (!token.value) {
    toast.error('重置链接缺少令牌，请重新申请')
    return
  }
  if (password.value !== passwordConfirmation.value) {
    toast.error('两次输入的密码不一致')
    return
  }
  submitting.value = true
  try {
    await confirmPasswordReset({
      token: token.value,
      password: password.value,
      passwordConfirmation: passwordConfirmation.value,
    })
    done.value = true
    toast.success('密码重置成功，请使用新密码登录')
  } catch (error) {
    toast.error(error instanceof Error ? error.message : '重置失败，请重新申请')
  } finally {
    submitting.value = false
  }
}
</script>

<template>
  <CardPageShell title="重置密码" description="请设置一个高强度的新登录密码。" muted>
    <div v-if="done" class="space-y-4">
      <p class="rounded-lg bg-muted/50 p-4 text-sm text-foreground">
        您的密码已重置，旧的登录会话已全部退出。
      </p>
      <Button class="w-full" @click="router.push('/login')">前往登录</Button>
    </div>

    <div v-else-if="!token" class="space-y-4">
      <p class="rounded-lg bg-destructive/10 p-4 text-sm text-destructive">
        无效的重置链接，请重新发起找回密码请求。
      </p>
      <Button variant="outline" class="w-full" @click="router.push('/forgot-password')">
        重新申请
      </Button>
    </div>

    <form v-else @submit.prevent="handleSubmit">
      <FieldGroup>
        <Field>
          <FieldLabel for="reset-password">新密码</FieldLabel>
          <Input
            id="reset-password"
            v-model="password"
            type="password"
            required
            :disabled="submitting"
          />
          <PasswordStrength :password="password" />
        </Field>
        <Field>
          <FieldLabel for="reset-password-confirm">确认新密码</FieldLabel>
          <Input
            id="reset-password-confirm"
            v-model="passwordConfirmation"
            type="password"
            required
            :disabled="submitting"
          />
        </Field>
        <Field>
          <Button type="submit" class="w-full" :disabled="submitting">
            {{ submitting ? '提交中...' : '确认重置密码' }}
          </Button>
        </Field>
      </FieldGroup>
    </form>
  </CardPageShell>
</template>
