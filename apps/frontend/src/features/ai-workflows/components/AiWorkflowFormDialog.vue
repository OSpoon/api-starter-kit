<script setup lang="ts">
import { Button } from '@api-starter-kit/ui/button'
import FormDialogContent from '@api-starter-kit/ui/common/FormDialogContent.vue'
import FormDialogFooter from '@api-starter-kit/ui/common/FormDialogFooter.vue'
import { Dialog } from '@api-starter-kit/ui/dialog'
import {
  FormControl,
  FormDescription,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from '@api-starter-kit/ui/form'
import { Input } from '@api-starter-kit/ui/input'
import { firstFormError } from '@api-starter-kit/ui/lib/form-validation'
import { Textarea } from '@api-starter-kit/ui/textarea'
import { toTypedSchema } from '@vee-validate/zod'
import { useForm } from 'vee-validate'
import { computed, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { toast } from 'vue-sonner'
import { z } from 'zod'

const props = defineProps<{
  saving: boolean
}>()

const open = defineModel<boolean>('open', { required: true })

const emit = defineEmits<{
  submit: [values: { code: string; name: string; description: string | null }]
}>()

const { t } = useI18n()

type FormValues = {
  code: string
  name: string
  description: string
}

const schema = computed(() =>
  toTypedSchema(
    z.object({
      code: z
        .string()
        .trim()
        .min(2, t('ai_workflows.validation.code_required'))
        .max(80, t('ai_workflows.validation.code_format'))
        .regex(/^[a-z0-9][a-z0-9-_]*$/, t('ai_workflows.validation.code_format')),
      name: z
        .string()
        .trim()
        .min(1, t('ai_workflows.validation.name_required'))
        .max(120, t('ai_workflows.validation.name_max')),
      description: z.string().trim().max(1000, t('ai_workflows.validation.description_max')),
    })
  )
)

const form = useForm<FormValues>({
  validationSchema: schema,
  initialValues: {
    code: '',
    name: '',
    description: '',
  },
})

watch(open, (isOpen) => {
  if (isOpen) {
    form.resetForm({
      values: {
        code: '',
        name: '',
        description: '',
      },
    })
  }
})

function onInvalidSubmit({ errors }: { errors: Record<string, string | undefined> }) {
  toast.error(firstFormError(errors, t('common.form_check_errors')))
}

const onSubmit = form.handleSubmit((values) => {
  emit('submit', {
    code: values.code.trim(),
    name: values.name.trim(),
    description: values.description.trim() || null,
  })
}, onInvalidSubmit)
</script>

<template>
  <Dialog v-model:open="open">
    <FormDialogContent
      :title="t('ai_workflows.create_title')"
      :description="t('ai_workflows.create_description')"
      class="sm:max-w-lg"
    >
      <form class="flex min-h-0 flex-1 flex-col overflow-hidden" novalidate @submit="onSubmit">
        <div class="min-h-0 min-w-0 flex-1 overflow-x-hidden overflow-y-auto">
          <div class="grid gap-4 px-6 pb-6">
            <FormField v-slot="{ componentField }" name="code" :validate-on-blur="false">
              <FormItem>
                <FormLabel>{{ t('ai_workflows.code') }}</FormLabel>
                <FormControl>
                  <Input
                    v-bind="componentField"
                    class="font-mono"
                    autocomplete="off"
                    spellcheck="false"
                    :placeholder="t('ai_workflows.code_placeholder')"
                    :disabled="props.saving"
                  />
                </FormControl>
                <FormDescription>{{ t('ai_workflows.code_hint') }}</FormDescription>
                <FormMessage />
              </FormItem>
            </FormField>

            <FormField v-slot="{ componentField }" name="name" :validate-on-blur="false">
              <FormItem>
                <FormLabel>{{ t('ai_workflows.name') }}</FormLabel>
                <FormControl>
                  <Input
                    v-bind="componentField"
                    :placeholder="t('ai_workflows.name_placeholder')"
                    :disabled="props.saving"
                  />
                </FormControl>
                <FormMessage />
              </FormItem>
            </FormField>

            <FormField v-slot="{ componentField }" name="description" :validate-on-blur="false">
              <FormItem>
                <FormLabel>{{ t('ai_workflows.description_label') }}</FormLabel>
                <FormControl>
                  <Textarea
                    v-bind="componentField"
                    rows="3"
                    :placeholder="t('ai_workflows.description_placeholder')"
                    :disabled="props.saving"
                  />
                </FormControl>
                <FormMessage />
              </FormItem>
            </FormField>
          </div>
        </div>

        <FormDialogFooter>
          <Button type="button" variant="outline" :disabled="props.saving" @click="open = false">
            {{ t('common.cancel') }}
          </Button>
          <Button type="submit" :disabled="props.saving">
            {{ t('ai_workflows.create_submit') }}
          </Button>
        </FormDialogFooter>
      </form>
    </FormDialogContent>
  </Dialog>
</template>
