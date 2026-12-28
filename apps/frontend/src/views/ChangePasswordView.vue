<script setup lang="ts">
import { passwordContext } from '@api-starter-kit/api-client/password'
import { useAuthStore } from '@api-starter-kit/api-client/stores/auth'
import { Button } from '@api-starter-kit/ui/button'
import CardPageShell from '@api-starter-kit/ui/common/CardPageShell.vue'
import { Field, FieldGroup, FieldLabel } from '@api-starter-kit/ui/field'
import { Input } from '@api-starter-kit/ui/input'
import { toast } from 'vue-sonner'

import PasswordStrength from '@/components/PasswordStrength.vue'
import { validatePasswordChange } from '@/features/account/change-password-form'

const router = useRouter()
const route = useRoute()
const auth = useAuthStore()
const { t } = useI18n()

const currentPassword = ref('')
const newPassword = ref('')
const confirmPassword = ref('')
const saving = ref(false)

const isExpired = computed(() => route.query.reason === 'expired')
const passwordUserInputs = computed(() =>
  passwordContext([auth.user?.email, auth.user?.fullName, 'admin'])
)

async function handleSubmit() {
  const validationError = validatePasswordChange({
    currentPassword: currentPassword.value,
    newPassword: newPassword.value,
    confirmPassword: confirmPassword.value,
    userInputs: passwordUserInputs.value,
  })

  if (validationError === 'fill_all') {
    toast.error(t('change_password.fill_all'))
    return
  }

  if (validationError === 'password_mismatch') {
    toast.error(t('profile.password_mismatch'))
    return
  }

  if (validationError === 'password_weak') {
    toast.error(t('profile.password_weak'))
    return
  }

  saving.value = true
  try {
    await auth.changePassword(currentPassword.value, newPassword.value)
    toast.success(t('profile.password_success'))
    await router.push('/dashboard')
  } catch (error) {
    toast.error(error instanceof Error ? error.message : t('profile.password_failed'))
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <CardPageShell
    :title="t('change_password.title')"
    :description="isExpired ? t('change_password.expired_desc') : t('change_password.desc')"
    :description-class="isExpired ? 'text-destructive' : undefined"
    muted
  >
    <form @submit.prevent="handleSubmit">
      <FieldGroup>
        <Field>
          <FieldLabel for="currentPassword">{{ t('profile.current_password') }}</FieldLabel>
          <Input
            id="currentPassword"
            v-model="currentPassword"
            type="password"
            :placeholder="t('profile.current_password_placeholder')"
            required
            :disabled="saving"
          />
        </Field>
        <Field>
          <FieldLabel for="newPassword">{{ t('profile.new_password') }}</FieldLabel>
          <Input
            id="newPassword"
            v-model="newPassword"
            type="password"
            :placeholder="t('profile.new_password_placeholder')"
            required
            :disabled="saving"
          />
          <PasswordStrength :password="newPassword" :user-inputs="passwordUserInputs" />
        </Field>
        <Field>
          <FieldLabel for="confirmPassword">{{ t('profile.confirm_password') }}</FieldLabel>
          <Input
            id="confirmPassword"
            v-model="confirmPassword"
            type="password"
            :placeholder="t('profile.confirm_password_placeholder')"
            required
            :disabled="saving"
          />
        </Field>
        <Field>
          <Button type="submit" class="w-full" :disabled="saving">
            {{ saving ? t('common.saving') : t('profile.change_password') }}
          </Button>
          <Button
            v-if="!isExpired"
            type="button"
            variant="ghost"
            class="w-full"
            :disabled="saving"
            @click="router.push('/profile')"
          >
            {{ t('common.back') }}
          </Button>
        </Field>
      </FieldGroup>
    </form>
  </CardPageShell>
</template>
