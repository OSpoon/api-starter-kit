<script setup lang="ts">
import { Button } from '@api-starter-kit/ui/button'
import { Checkbox } from '@api-starter-kit/ui/checkbox'
import FormDialogContent from '@api-starter-kit/ui/common/FormDialogContent.vue'
import FormDialogFooter from '@api-starter-kit/ui/common/FormDialogFooter.vue'
import { Input } from '@api-starter-kit/ui/input'
import { Label } from '@api-starter-kit/ui/label'
import { KeyRound } from '@lucide/vue'

import type { SystemRoleOption, SystemUser } from '@/features/access-control/api'

const props = defineProps<{
  user: SystemUser | null
  roles: SystemRoleOption[]
  saving: boolean
  currentUserId?: number
}>()

const open = defineModel<boolean>('open', { required: true })
const emit = defineEmits<{
  save: [
    payload: {
      fullName: string
      email: string
      roleIds: number[]
      monthlyAiTokenLimit: number | null
      monthlyAiBudgetUsd: number | null
    },
  ]
  resetPassword: []
}>()
const { t } = useI18n()
const form = ref({
  fullName: '',
  email: '',
  roleIds: [] as number[],
  monthlyAiTokenLimit: '',
  monthlyAiBudgetUsd: '',
})

const isSuperAdmin = computed(
  () => props.user?.roles.some((role) => role.code === 'super-admin') ?? false
)
const editableRoles = computed(() =>
  isSuperAdmin.value
    ? props.roles.filter((role) => role.code === 'super-admin')
    : props.roles.filter((role) => role.code !== 'super-admin')
)

watch(
  () => [open.value, props.user] as const,
  ([isOpen, user]) => {
    if (!isOpen) return
    form.value = {
      fullName: user?.fullName ?? '',
      email: user?.email ?? '',
      roleIds: user?.roles.map((role) => role.id) ?? [],
      monthlyAiTokenLimit:
        user?.monthlyAiTokenLimit !== null && user?.monthlyAiTokenLimit !== undefined
          ? String(user.monthlyAiTokenLimit)
          : '',
      monthlyAiBudgetUsd:
        user?.monthlyAiBudgetUsd !== null && user?.monthlyAiBudgetUsd !== undefined
          ? String(user.monthlyAiBudgetUsd)
          : '',
    }
  },
  { immediate: true }
)

function toggleRole(roleId: number, checked: boolean) {
  form.value.roleIds = checked
    ? [...new Set([...form.value.roleIds, roleId])]
    : form.value.roleIds.filter((id) => id !== roleId)
}

function submit() {
  const tokenRaw = form.value.monthlyAiTokenLimit.trim()
  const budgetRaw = form.value.monthlyAiBudgetUsd.trim()
  emit('save', {
    fullName: form.value.fullName,
    email: form.value.email,
    roleIds: form.value.roleIds,
    monthlyAiTokenLimit: tokenRaw ? Number(tokenRaw) : null,
    monthlyAiBudgetUsd: budgetRaw ? Number(budgetRaw) : null,
  })
}
</script>

<template>
  <FormDialogContent
    :title="user ? t('rbac.users.edit') : t('rbac.users.create')"
    :description="user ? t('rbac.users.form_desc') : t('rbac.users.create_desc')"
    class="sm:max-w-130"
  >
    <form @submit.prevent="submit">
      <div class="grid gap-4 px-6 pb-6">
        <div class="grid gap-2">
          <Label for="managed-user-full-name">{{ t('rbac.users.name') }}</Label>
          <Input
            id="managed-user-full-name"
            v-model="form.fullName"
            :placeholder="t('rbac.users.name_placeholder')"
          />
        </div>
        <div class="grid gap-2">
          <Label for="managed-user-email">{{ t('auth.email') }}</Label>
          <Input
            id="managed-user-email"
            v-model="form.email"
            type="email"
            :placeholder="t('rbac.users.email_placeholder')"
          />
        </div>
        <div class="grid gap-4 sm:grid-cols-2">
          <div class="grid gap-2">
            <Label for="managed-user-ai-token-limit">AI 月度 Token 上限</Label>
            <Input
              id="managed-user-ai-token-limit"
              v-model="form.monthlyAiTokenLimit"
              type="number"
              min="1"
              step="1"
              placeholder="留空不限制"
            />
          </div>
          <div class="grid gap-2">
            <Label for="managed-user-ai-budget-usd">AI 月度费用上限（USD）</Label>
            <Input
              id="managed-user-ai-budget-usd"
              v-model="form.monthlyAiBudgetUsd"
              type="number"
              min="0.01"
              step="0.01"
              placeholder="留空不限制"
            />
          </div>
        </div>
        <div class="grid gap-2">
          <p class="text-sm font-medium">{{ t('rbac.users.assign_roles') }}</p>
          <div class="space-y-3">
            <label
              v-for="role in editableRoles"
              :key="role.id"
              class="flex items-center gap-3 rounded-md border p-3"
              :class="{ 'cursor-pointer': !isSuperAdmin }"
            >
              <Checkbox
                :model-value="form.roleIds.includes(role.id)"
                :disabled="isSuperAdmin"
                @update:model-value="toggleRole(role.id, Boolean($event))"
              />
              <span>
                <span class="block text-sm font-medium">{{ role.name }}</span>
                <span class="block text-xs text-muted-foreground">{{ role.code }}</span>
              </span>
            </label>
          </div>
        </div>
      </div>
      <FormDialogFooter>
        <template #start>
          <Button
            v-if="user && currentUserId !== user.id"
            type="button"
            variant="outline"
            :disabled="saving"
            @click="emit('resetPassword')"
          >
            <KeyRound class="size-4" />
            {{ t('rbac.users.reset_password') }}
          </Button>
        </template>
        <Button type="button" variant="outline" @click="open = false">{{
          t('common.cancel')
        }}</Button>
        <Button type="submit" :disabled="saving || !form.fullName.trim() || !form.email.trim()">
          {{ t('common.save') }}
        </Button>
      </FormDialogFooter>
    </form>
  </FormDialogContent>
</template>
