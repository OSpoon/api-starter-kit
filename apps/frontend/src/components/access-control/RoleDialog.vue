<script setup lang="ts">
import { Button } from '@api-starter-kit/ui/button'
import FormDialogContent from '@api-starter-kit/ui/common/FormDialogContent.vue'
import FormDialogFooter from '@api-starter-kit/ui/common/FormDialogFooter.vue'
import { Input } from '@api-starter-kit/ui/input'
import { Label } from '@api-starter-kit/ui/label'
import { Textarea } from '@api-starter-kit/ui/textarea'

import PermissionTransfer from '@/components/common/PermissionTransfer.vue'
import type { SystemPermissionOption, SystemRole } from '@/features/access-control/api'

const props = defineProps<{
  role: SystemRole | null
  permissions: SystemPermissionOption[]
  saving: boolean
}>()
const open = defineModel<boolean>('open', { required: true })
const emit = defineEmits<{
  save: [payload: { code: string; name: string; description: string; permissionIds: number[] }]
}>()
const { t } = useI18n()
const form = ref({ code: '', name: '', description: '', permissionIds: [] as number[] })

watch(
  () => [open.value, props.role] as const,
  ([isOpen, role]) => {
    if (!isOpen) return
    form.value = {
      code: role?.code ?? '',
      name: role?.name ?? '',
      description: role?.description ?? '',
      permissionIds: role?.permissionIds ?? [],
    }
  },
  { immediate: true }
)
</script>

<template>
  <FormDialogContent
    :title="role ? t('rbac.roles.edit') : t('rbac.roles.create')"
    :description="t('rbac.roles.form_desc')"
    class="sm:max-w-225"
  >
    <form
      class="flex min-h-0 flex-1 flex-col overflow-hidden"
      @submit.prevent="emit('save', { ...form })"
    >
      <div class="grid min-h-0 flex-1 gap-4 overflow-y-auto px-6 pb-6">
        <div v-if="!role" class="grid gap-2">
          <Label for="role-code">{{ t('rbac.roles.code') }}</Label>
          <Input
            id="role-code"
            v-model="form.code"
            :placeholder="t('rbac.roles.code_placeholder')"
          />
        </div>
        <div class="grid gap-2">
          <Label for="role-name">{{ t('rbac.roles.name') }}</Label>
          <Input
            id="role-name"
            v-model="form.name"
            :placeholder="t('rbac.roles.name_placeholder')"
          />
        </div>
        <div class="grid gap-2">
          <Label for="role-description">{{ t('rbac.roles.description') }}</Label>
          <Textarea
            id="role-description"
            v-model="form.description"
            aria-required="true"
            :placeholder="t('rbac.roles.description_placeholder')"
          />
        </div>
        <div class="grid gap-2">
          <p class="text-sm font-medium">{{ t('rbac.roles.permissions') }}</p>
          <PermissionTransfer v-model="form.permissionIds" :permissions="permissions" />
        </div>
      </div>
      <FormDialogFooter class="shrink-0 justify-end">
        <Button type="button" variant="outline" @click="open = false">{{
          t('common.cancel')
        }}</Button>
        <Button
          type="submit"
          :disabled="
            saving || !form.name.trim() || !form.description.trim() || (!role && !form.code.trim())
          "
        >
          {{ t('common.save') }}
        </Button>
      </FormDialogFooter>
    </form>
  </FormDialogContent>
</template>
