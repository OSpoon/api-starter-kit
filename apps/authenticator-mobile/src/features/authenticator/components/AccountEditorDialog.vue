<script setup lang="ts">
import { Eye, EyeOff } from '@lucide/vue'
import { toTypedSchema } from '@vee-validate/zod'
import { computed, ref, watch } from 'vue'
import { useForm } from 'vee-validate'
import { useI18n } from 'vue-i18n'
import { toast } from 'vue-sonner'
import { z } from 'zod'

import { Button } from '@api-starter-kit/ui/button'
import FormDialogContent from '@api-starter-kit/ui/common/FormDialogContent.vue'
import FormDialogFooter from '@api-starter-kit/ui/common/FormDialogFooter.vue'
import { Dialog } from '@api-starter-kit/ui/dialog'
import { FormControl, FormField, FormItem, FormLabel, FormMessage } from '@api-starter-kit/ui/form'
import { Input } from '@api-starter-kit/ui/input'
import { Spinner } from '@api-starter-kit/ui/spinner'
import { firstFormError } from '@api-starter-kit/ui/lib/form-validation'
import { isValidSecret, normalizeSecret } from '../services/totp'
import type { TotpAccount } from '../services/totp'

type AccountFormValues = {
  issuer: string
  name: string
  secret: string
  group: string
}

const props = defineProps<{
  editingAccount: TotpAccount | null
  groups: string[]
  busy: boolean
  vaultReady: boolean
}>()
const emit = defineEmits<{ save: [account: TotpAccount] }>()
const open = defineModel<boolean>('open', { required: true })
const { t } = useI18n()
const revealSecret = ref(false)

const validationSchema = computed(() =>
  toTypedSchema(
    z
      .object({
        issuer: z.string().trim().min(1, t('issuerRequired')).max(80),
        name: z.string().trim().min(1, t('accountRequired')).max(120),
        secret: z.string().trim(),
        group: z.string().trim().max(60),
      })
      .superRefine((values, context) => {
        if (!values.secret && !props.editingAccount) {
          context.addIssue({ code: 'custom', path: ['secret'], message: t('secretRequired') })
        } else if (values.secret && !isValidSecret(values.secret)) {
          context.addIssue({ code: 'custom', path: ['secret'], message: t('secretInvalid') })
        }
      })
  )
)

const form = useForm<AccountFormValues>({
  validationSchema,
  initialValues: { issuer: '', name: '', secret: '', group: '' },
})

watch([open, () => props.editingAccount], ([isOpen]) => {
  if (!isOpen) return
  const account = props.editingAccount
  revealSecret.value = false
  form.resetForm({
    values: account
      ? {
          issuer: account.issuer || account.name,
          name: account.name,
          secret: '',
          group: account.group ?? '',
        }
      : { issuer: '', name: '', secret: '', group: '' },
  })
})

const submitForm = form.handleSubmit(
  (values) => {
    const existing = props.editingAccount
    const account: TotpAccount = {
      id: existing?.id || crypto.randomUUID(),
      issuer: values.issuer.trim(),
      name: values.name.trim(),
      secret: normalizeSecret(values.secret || existing?.secret || ''),
      algorithm: existing?.algorithm ?? 'SHA1',
      digits: existing?.digits ?? 6,
      period: existing?.period ?? 30,
    }
    if (existing?.type) {
      account.type = existing.type
      account.counter = existing.counter ?? 0
    }
    if (values.group.trim()) account.group = values.group.trim()
    if (existing?.favorite) account.favorite = true
    emit('save', account)
  },
  ({ errors }) => {
    toast.error(firstFormError(errors, t('formInvalid')))
  }
)
</script>

<template>
  <Dialog v-model:open="open">
    <FormDialogContent
      :title="t(editingAccount ? 'edit' : 'manualTitle')"
      :description="t('manualDescription')"
      class="max-h-[90dvh] max-w-[calc(100%-2rem)] overflow-hidden sm:max-w-xl"
    >
      <form
        class="flex min-h-0 flex-1 flex-col overflow-hidden"
        autocomplete="off"
        novalidate
        @submit.prevent="submitForm"
      >
        <div class="min-h-0 min-w-0 flex-1 overflow-x-hidden overflow-y-auto px-6 pb-6">
          <div class="grid items-start gap-4">
            <FormField v-slot="{ componentField }" name="issuer" :validate-on-blur="false">
              <FormItem>
                <FormLabel>{{ t('issuerLabel') }}</FormLabel>
                <FormControl>
                  <Input
                    v-bind="componentField"
                    type="text"
                    maxlength="80"
                    autocomplete="off"
                    :placeholder="t('issuerPlaceholder')"
                  />
                </FormControl>
                <FormMessage />
              </FormItem>
            </FormField>
            <FormField v-slot="{ componentField }" name="name" :validate-on-blur="false">
              <FormItem>
                <FormLabel>{{ t('accountLabel') }}</FormLabel>
                <FormControl>
                  <Input
                    v-bind="componentField"
                    type="text"
                    maxlength="120"
                    autocomplete="off"
                    :placeholder="t('accountPlaceholder')"
                  />
                </FormControl>
                <FormMessage />
              </FormItem>
            </FormField>
            <FormField v-slot="{ componentField }" name="group" :validate-on-blur="false">
              <FormItem>
                <FormLabel>{{ t('groupLabel') }}</FormLabel>
                <FormControl>
                  <Input
                    v-bind="componentField"
                    type="text"
                    maxlength="60"
                    list="authenticator-groups"
                    autocomplete="off"
                    :placeholder="t('groupPlaceholder')"
                  />
                </FormControl>
                <datalist id="authenticator-groups">
                  <option v-for="name in groups" :key="name" :value="name" />
                </datalist>
                <FormMessage />
              </FormItem>
            </FormField>
            <FormField v-slot="{ componentField }" name="secret" :validate-on-blur="false">
              <FormItem>
                <FormLabel>{{ t('secretLabel') }}</FormLabel>
                <div class="relative">
                  <FormControl>
                    <Input
                      v-bind="componentField"
                      :type="revealSecret ? 'text' : 'password'"
                      class="pr-12"
                      autocomplete="off"
                      autocapitalize="characters"
                      spellcheck="false"
                      :placeholder="editingAccount ? t('secretEditHint') : t('secretPlaceholder')"
                    />
                  </FormControl>
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    class="absolute top-1/2 right-1 -translate-y-1/2"
                    type="button"
                    :aria-label="t(revealSecret ? 'hideSecret' : 'showSecret')"
                    :title="t(revealSecret ? 'hideSecret' : 'showSecret')"
                    @click="revealSecret = !revealSecret"
                  >
                    <EyeOff v-if="revealSecret" :size="18" />
                    <Eye v-else :size="18" />
                  </Button>
                </div>
                <FormMessage />
              </FormItem>
            </FormField>
          </div>
        </div>
        <FormDialogFooter class="shrink-0 justify-end">
          <Button variant="outline" type="button" :disabled="busy" @click="open = false">{{
            t('cancel')
          }}</Button>
          <Button type="submit" :disabled="busy || !vaultReady"
            ><Spinner v-if="busy" />{{ busy ? t('loading') : t('save') }}</Button
          >
        </FormDialogFooter>
      </form>
    </FormDialogContent>
  </Dialog>
</template>
