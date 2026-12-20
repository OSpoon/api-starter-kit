<script setup lang="ts">
import { Button } from '@api-starter-kit/ui/button'
import FormDialogContent from '@api-starter-kit/ui/common/FormDialogContent.vue'
import FormDialogFooter from '@api-starter-kit/ui/common/FormDialogFooter.vue'
import MarkdownEditor from '@api-starter-kit/ui/common/MarkdownEditor.vue'
import { Dialog } from '@api-starter-kit/ui/dialog'
import { FormControl, FormField, FormItem, FormLabel, FormMessage } from '@api-starter-kit/ui/form'
import { Input } from '@api-starter-kit/ui/input'
import { firstFormError } from '@api-starter-kit/ui/lib/form-validation'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@api-starter-kit/ui/select'
import { toTypedSchema } from '@vee-validate/zod'
import { useForm } from 'vee-validate'
import { computed, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { toast } from 'vue-sonner'
import { z } from 'zod'

import type {
  CreateNl2SqlDataSourceInput,
  Nl2SqlDataSource,
  Nl2SqlDialect,
  UpdateNl2SqlDataSourceInput,
} from './api'

const props = defineProps<{
  open: boolean
  saving: boolean
  editing: Nl2SqlDataSource | null
}>()

const emit = defineEmits<{
  'update:open': [value: boolean]
  submit: [payload: CreateNl2SqlDataSourceInput | UpdateNl2SqlDataSourceInput]
}>()

const { t } = useI18n()
const isEditing = computed(() => Boolean(props.editing))

const formSchema = computed(() =>
  toTypedSchema(
    z.object({
      name: z
        .string()
        .trim()
        .min(1, t('nl2sql.validation.name_required'))
        .max(120, t('nl2sql.validation.name_too_long')),
      dialect: z.enum(['postgres', 'mysql']),
      host: z
        .string()
        .trim()
        .min(1, t('nl2sql.validation.host_required'))
        .max(255, t('nl2sql.validation.host_too_long')),
      port: z.preprocess(
        (value) =>
          value === '' || value === null || value === undefined ? Number.NaN : Number(value),
        z
          .number({ invalid_type_error: t('nl2sql.validation.port_invalid') })
          .int(t('nl2sql.validation.port_invalid'))
          .min(1, t('nl2sql.validation.port_invalid'))
          .max(65535, t('nl2sql.validation.port_invalid'))
      ),
      database: z
        .string()
        .trim()
        .min(1, t('nl2sql.validation.database_required'))
        .max(255, t('nl2sql.validation.database_too_long')),
      username: z
        .string()
        .trim()
        .min(1, t('nl2sql.validation.username_required'))
        .max(255, t('nl2sql.validation.username_too_long')),
      password: z.string().max(2000).optional().default(''),
      businessSchema: z.string().trim().max(120).optional().default(''),
      tableAllowlistText: z.string().trim().max(4000).optional().default(''),
      domainRules: z.string().trim().max(20000).optional().default(''),
    })
  )
)

const form = useForm({
  validationSchema: formSchema,
  initialValues: {
    name: '',
    dialect: 'postgres' as Nl2SqlDialect,
    host: '',
    port: 5432,
    database: '',
    username: '',
    password: '',
    businessSchema: 'public',
    tableAllowlistText: '',
    domainRules: '',
  },
})

const isResetting = { value: false }

watch(
  () => [props.open, props.editing] as const,
  ([open, editing]) => {
    if (!open) return
    isResetting.value = true
    if (editing) {
      form.resetForm({
        values: {
          name: editing.name,
          dialect: editing.dialect,
          host: editing.host ?? '',
          port: editing.port ?? (editing.dialect === 'mysql' ? 3306 : 5432),
          database: editing.database ?? '',
          username: editing.username ?? '',
          password: '',
          businessSchema: editing.businessSchema ?? '',
          tableAllowlistText: editing.tableAllowlist?.join(', ') ?? '',
          domainRules: editing.domainRules ?? '',
        },
      })
    } else {
      form.resetForm({
        values: {
          name: '',
          dialect: 'postgres',
          host: '',
          port: 5432,
          database: '',
          username: '',
          password: '',
          businessSchema: 'public',
          tableAllowlistText: '',
          domainRules: '',
        },
      })
    }
    isResetting.value = false
  },
  { immediate: true }
)

watch(
  () => form.values.dialect,
  (nextDialect, prevDialect) => {
    if (isResetting.value || !prevDialect || nextDialect === prevDialect) return
    const currentPort = Number(form.values.port)
    if (nextDialect === 'mysql') {
      if (!currentPort || currentPort === 5432) {
        form.setFieldValue('port', 3306, false)
      }
      if (form.values.businessSchema === 'public') {
        form.setFieldValue('businessSchema', '', false)
      }
    } else if (nextDialect === 'postgres') {
      if (!currentPort || currentPort === 3306) {
        form.setFieldValue('port', 5432, false)
      }
      if (!form.values.businessSchema) {
        form.setFieldValue('businessSchema', 'public', false)
      }
    }
  }
)

const onSubmit = form.handleSubmit(
  (values) => {
    const allowlist = values.tableAllowlistText
      .split(/[\n,]/)
      .map((item) => item.trim())
      .filter(Boolean)

    if (isEditing.value) {
      const payload: UpdateNl2SqlDataSourceInput = {
        name: values.name,
        dialect: values.dialect,
        host: values.host,
        port: values.port,
        database: values.database,
        username: values.username,
        businessSchema: values.businessSchema || null,
        tableAllowlist: allowlist.length > 0 ? allowlist : null,
        domainRules: values.domainRules || null,
      }
      if (values.password) {
        payload.password = values.password
      }
      emit('submit', payload)
      return
    }

    const payload: CreateNl2SqlDataSourceInput = {
      name: values.name,
      dialect: values.dialect,
      host: values.host,
      port: values.port,
      database: values.database,
      username: values.username,
      password: values.password ?? '',
      businessSchema: values.businessSchema || undefined,
      tableAllowlist: allowlist.length > 0 ? allowlist : undefined,
      domainRules: values.domainRules || undefined,
    }
    emit('submit', payload)
  },
  ({ errors }) => {
    toast.error(firstFormError(errors, t('common.form_invalid')))
  }
)
</script>

<template>
  <Dialog :open="open" @update:open="emit('update:open', $event)">
    <FormDialogContent
      :title="isEditing ? t('nl2sql.edit_data_source') : t('nl2sql.create_data_source')"
      :description="t('nl2sql.form_description')"
    >
      <form class="flex min-h-0 flex-1 flex-col overflow-hidden" @submit.prevent="onSubmit">
        <div class="min-h-0 min-w-0 flex-1 overflow-x-hidden overflow-y-auto px-6 py-4">
          <div class="grid grid-cols-1 items-start gap-4 sm:grid-cols-2">
            <FormField v-slot="{ componentField }" name="name" :validate-on-blur="false">
              <FormItem>
                <FormLabel>{{ t('nl2sql.name') }}</FormLabel>
                <FormControl>
                  <Input v-bind="componentField" :placeholder="t('nl2sql.name_placeholder')" />
                </FormControl>
                <FormMessage />
              </FormItem>
            </FormField>

            <FormField v-slot="{ componentField }" name="dialect" :validate-on-blur="false">
              <FormItem>
                <FormLabel>{{ t('nl2sql.dialect') }}</FormLabel>
                <Select v-bind="componentField">
                  <FormControl>
                    <SelectTrigger class="w-full">
                      <SelectValue />
                    </SelectTrigger>
                  </FormControl>
                  <SelectContent>
                    <SelectItem value="postgres">PostgreSQL</SelectItem>
                    <SelectItem value="mysql">MySQL</SelectItem>
                  </SelectContent>
                </Select>
                <FormMessage />
              </FormItem>
            </FormField>

            <FormField v-slot="{ componentField }" name="host" :validate-on-blur="false">
              <FormItem>
                <FormLabel>{{ t('nl2sql.host') }}</FormLabel>
                <FormControl>
                  <Input v-bind="componentField" placeholder="127.0.0.1" />
                </FormControl>
                <FormMessage />
              </FormItem>
            </FormField>

            <FormField v-slot="{ componentField }" name="port" :validate-on-blur="false">
              <FormItem>
                <FormLabel>{{ t('nl2sql.port') }}</FormLabel>
                <FormControl>
                  <Input
                    v-bind="componentField"
                    type="number"
                    :placeholder="form.values.dialect === 'mysql' ? '3306' : '5432'"
                  />
                </FormControl>
                <FormMessage />
              </FormItem>
            </FormField>

            <FormField v-slot="{ componentField }" name="database" :validate-on-blur="false">
              <FormItem>
                <FormLabel>{{ t('nl2sql.database') }}</FormLabel>
                <FormControl>
                  <Input v-bind="componentField" placeholder="analytics" />
                </FormControl>
                <FormMessage />
              </FormItem>
            </FormField>

            <FormField v-slot="{ componentField }" name="businessSchema" :validate-on-blur="false">
              <FormItem>
                <FormLabel>{{ t('nl2sql.schema') }}</FormLabel>
                <FormControl>
                  <Input
                    v-bind="componentField"
                    :placeholder="
                      form.values.dialect === 'mysql'
                        ? t('nl2sql.schema_mysql_placeholder')
                        : 'public'
                    "
                  />
                </FormControl>
                <FormMessage />
              </FormItem>
            </FormField>

            <FormField v-slot="{ componentField }" name="username" :validate-on-blur="false">
              <FormItem>
                <FormLabel>{{ t('nl2sql.username') }}</FormLabel>
                <FormControl>
                  <Input v-bind="componentField" placeholder="readonly_user" />
                </FormControl>
                <FormMessage />
              </FormItem>
            </FormField>

            <FormField v-slot="{ componentField }" name="password" :validate-on-blur="false">
              <FormItem>
                <FormLabel>{{ t('nl2sql.password') }}</FormLabel>
                <FormControl>
                  <Input
                    v-bind="componentField"
                    type="password"
                    :placeholder="
                      isEditing
                        ? t('nl2sql.password_keep_placeholder')
                        : t('nl2sql.password_placeholder')
                    "
                  />
                </FormControl>
                <FormMessage />
              </FormItem>
            </FormField>

            <div class="sm:col-span-2">
              <FormField
                v-slot="{ componentField }"
                name="tableAllowlistText"
                :validate-on-blur="false"
              >
                <FormItem>
                  <FormLabel>{{ t('nl2sql.table_allowlist') }}</FormLabel>
                  <FormControl>
                    <Input
                      v-bind="componentField"
                      :placeholder="t('nl2sql.table_allowlist_placeholder')"
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              </FormField>
            </div>

            <div class="sm:col-span-2">
              <FormField v-slot="{ componentField }" name="domainRules" :validate-on-blur="false">
                <FormItem>
                  <FormLabel>{{ t('nl2sql.domain_rules') }}</FormLabel>
                  <FormControl>
                    <MarkdownEditor
                      :model-value="String(componentField.modelValue ?? '')"
                      class="h-72"
                      :placeholder="t('nl2sql.domain_rules_placeholder')"
                      :max-length="20000"
                      @update:model-value="componentField['onUpdate:modelValue']"
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              </FormField>
            </div>
          </div>
        </div>

        <FormDialogFooter>
          <Button
            type="button"
            variant="ghost"
            :disabled="saving"
            @click="emit('update:open', false)"
          >
            {{ t('common.cancel') }}
          </Button>
          <Button type="submit" :disabled="saving">
            {{ saving ? t('common.saving') : t('common.save') }}
          </Button>
        </FormDialogFooter>
      </form>
    </FormDialogContent>
  </Dialog>
</template>
