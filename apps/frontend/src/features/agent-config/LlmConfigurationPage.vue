<script setup lang="ts">
import { usePermission } from '@api-starter-kit/api-client/permission'
import { useAuthStore } from '@api-starter-kit/api-client/stores/auth'
import { Button } from '@api-starter-kit/ui/button'
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from '@api-starter-kit/ui/card'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@api-starter-kit/ui/dialog'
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
import { Textarea } from '@api-starter-kit/ui/textarea'
import {
  BrainCircuit,
  Calculator,
  LoaderCircle,
  PlugZap,
  Puzzle,
  Save,
  Sparkles,
  TestTube,
  Wrench,
} from '@lucide/vue'
import { toTypedSchema } from '@vee-validate/zod'
import { useForm } from 'vee-validate'
import { nextTick, onBeforeUnmount } from 'vue'
import { toast } from 'vue-sonner'
import { z } from 'zod'

import SettingsSectionNavigation from '@/components/common/SettingsSectionNavigation.vue'
import SettingsPageTemplate from '@/components/templates/SettingsPageTemplate.vue'

import AgentMcpCard from './AgentMcpCard.vue'
import AgentPiExtensionsCard from './AgentPiExtensionsCard.vue'
import AgentSkillsCard from './AgentSkillsCard.vue'
import AgentToolsCard from './AgentToolsCard.vue'
import {
  getLlmConfiguration,
  getTtsReferenceAudio,
  type LlmConfiguration,
  type LlmServiceName,
  testLlmConfiguration,
  updateLlmConfiguration,
  updateTtsConfiguration,
} from './api'
import {
  buildLlmConfigurationUpdate,
  convertModelTokenAmount,
  hasUnsavedLlmConfiguration,
  type LlmConfigurationDraft,
} from './form-state'

const { t, locale } = useI18n()
const route = useRoute()
const auth = useAuthStore()
const { can } = usePermission()
const activeModule = ref('models')
watch(
  () => route.query.module,
  (module) => {
    activeModule.value =
      module === 'skills' || module === 'tools' || module === 'mcp' || module === 'extensions'
        ? module
        : 'models'
  },
  { immediate: true }
)
const sections = computed(() => [
  { value: 'models', label: t('agent_config.module_models'), icon: BrainCircuit },
  { value: 'tools', label: t('agent_config.module_tools'), icon: Wrench },
  { value: 'skills', label: t('agent_config.module_skills'), icon: Sparkles },
  { value: 'extensions', label: t('agent_config.module_extensions'), icon: Puzzle },
  { value: 'mcp', label: t('agent_config.module_mcp'), icon: PlugZap },
])
const loading = ref(true)
const saving = ref(false)
const savingService = ref<LlmServiceName | null>(null)
const testingService = ref<LlmServiceName | null>(null)
const testing = computed(() => testingService.value !== null)
const validationService = ref<LlmServiceName>('chat')
const savedConfiguration = ref<LlmConfiguration | null>(null)
const unitConverterOpen = ref(false)
const unitConverterAmount = ref(1)
const unitConverterUnit = ref<'k' | 'm' | 'b' | 't'>('k')
const unitConverterTokens = computed(() => {
  const tokens = convertModelTokenAmount(unitConverterAmount.value, unitConverterUnit.value)
  return tokens === null ? null : tokens.toLocaleString(locale.value)
})
const initialValues = {
  chatApiKey: '',
  chatBaseUrl: '',
  chatModel: '',
  chatContextWindow: 128000,
  chatMaxTokens: 16384,
  chatReasoningLevel: 'medium' as const,
  asrApiKey: '',
  asrBaseUrl: '',
  asrModel: '',
  ttsApiKey: '',
  ttsBaseUrl: '',
  ttsModel: '',
  ttsReferenceText: '',
  embeddingApiKey: '',
  embeddingBaseUrl: '',
  embeddingModel: '',
  embeddingDimensions: 1024,
}
const optionalUrl = () =>
  z
    .string()
    .trim()
    .refine((value) => !value || URL.canParse(value), t('llm_config.validation_url'))
const requiredModel = (maxLength = 160, maxMessage = 'validation_model_max') =>
  z
    .string()
    .trim()
    .min(1, t('llm_config.validation_model_required'))
    .max(maxLength, t(`llm_config.${maxMessage}`))
const chatSchema = z
  .object({
    chatApiKey: z.string(),
    chatBaseUrl: optionalUrl(),
    chatModel: requiredModel(255, 'validation_chat_model_max'),
    chatContextWindow: z.coerce
      .number()
      .int(t('llm_config.validation_integer'))
      .min(1, t('llm_config.validation_context_min'))
      .max(Number.MAX_SAFE_INTEGER),
    chatMaxTokens: z.coerce
      .number()
      .int(t('llm_config.validation_integer'))
      .min(1, t('llm_config.validation_output_min'))
      .max(Number.MAX_SAFE_INTEGER),
    chatReasoningLevel: z.enum(['off', 'minimal', 'low', 'medium', 'high', 'xhigh', 'max']),
  })
  .superRefine((values, context) => {
    if (values.chatMaxTokens >= values.chatContextWindow) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['chatMaxTokens'],
        message: t('llm_config.validation_max_output_below_context'),
      })
    }
  })
const asrSchema = z.object({
  asrApiKey: z.string(),
  asrBaseUrl: optionalUrl(),
  asrModel: requiredModel(),
})
const ttsSchema = z.object({
  ttsApiKey: z.string(),
  ttsBaseUrl: optionalUrl(),
  ttsModel: requiredModel(),
  ttsReferenceText: z.string().trim().max(1000, t('llm_config.validation_reference_text_max')),
})
const embeddingSchema = z.object({
  embeddingApiKey: z.string(),
  embeddingBaseUrl: optionalUrl(),
  embeddingModel: z.string().trim().max(160, t('llm_config.validation_model_max')),
  embeddingDimensions: z.coerce
    .number()
    .int(t('llm_config.validation_integer'))
    .min(64, t('llm_config.validation_dimensions_range'))
    .max(4000, t('llm_config.validation_dimensions_range')),
})
const formSchema = computed(() =>
  toTypedSchema(
    validationService.value === 'chat'
      ? chatSchema
      : validationService.value === 'asr'
        ? asrSchema
        : validationService.value === 'tts'
          ? ttsSchema
          : embeddingSchema
  )
)
const form = useForm({
  validationSchema: formSchema,
  initialValues,
})
const ttsReferenceAudioFile = ref<File | null>(null)
const ttsReferenceAudioDirty = ref(false)
const savedTtsReferenceText = ref('')
const detectedEmbedding = ref<{ nativeDimensions: number; supportedDimensions: number[] } | null>(
  null
)
const supportedEmbeddingDimensions = computed(
  () => detectedEmbedding.value?.supportedDimensions ?? []
)
const ttsReferenceAudioPreviewUrl = ref<string | null>(null)
const ttsReferenceAudioPreviewLoading = ref(false)
const ttsReferenceAudioPreviewFailed = ref(false)
let ttsReferenceAudioPreviewController: AbortController | null = null

function clearTtsReferenceAudioPreview() {
  ttsReferenceAudioPreviewController?.abort()
  ttsReferenceAudioPreviewController = null
  if (ttsReferenceAudioPreviewUrl.value) URL.revokeObjectURL(ttsReferenceAudioPreviewUrl.value)
  ttsReferenceAudioPreviewUrl.value = null
  ttsReferenceAudioPreviewLoading.value = false
  ttsReferenceAudioPreviewFailed.value = false
}

function onTtsReferenceAudioChange(event: Event) {
  const input = event.currentTarget as HTMLInputElement
  clearTtsReferenceAudioPreview()
  ttsReferenceAudioFile.value = input.files?.[0] ?? null
  ttsReferenceAudioDirty.value = ttsReferenceAudioFile.value !== null
  if (ttsReferenceAudioFile.value) {
    ttsReferenceAudioPreviewUrl.value = URL.createObjectURL(ttsReferenceAudioFile.value)
  }
}

async function previewTtsReferenceAudio() {
  if (ttsReferenceAudioPreviewLoading.value || ttsReferenceAudioPreviewUrl.value) return

  const controller = new AbortController()
  ttsReferenceAudioPreviewController = controller
  ttsReferenceAudioPreviewLoading.value = true
  ttsReferenceAudioPreviewFailed.value = false
  try {
    const audio =
      ttsReferenceAudioFile.value ?? (await getTtsReferenceAudio(auth.token, controller.signal))
    if (!controller.signal.aborted) {
      ttsReferenceAudioPreviewUrl.value = URL.createObjectURL(audio)
    }
  } catch {
    if (!controller.signal.aborted) ttsReferenceAudioPreviewFailed.value = true
  } finally {
    if (ttsReferenceAudioPreviewController === controller) {
      ttsReferenceAudioPreviewController = null
      ttsReferenceAudioPreviewLoading.value = false
    }
  }
}

onBeforeUnmount(clearTtsReferenceAudioPreview)

watch(activeModule, (module) => {
  if (module !== 'models') form.resetForm({ values: form.values })
})

function applySavedConfiguration(
  config: LlmConfiguration,
  service?: LlmServiceName,
  ttsReferenceText = config.tts.referenceText ?? ''
) {
  const values = { ...(service ? form.values : initialValues) } as LlmConfigurationDraft
  if (!service || service === 'chat') {
    values.chatApiKey = ''
    values.chatBaseUrl = config.chat.baseUrl ?? ''
    values.chatModel = config.chat.model
    values.chatContextWindow = config.chat.contextWindow
    values.chatMaxTokens = config.chat.maxTokens
    values.chatReasoningLevel = config.chat.reasoningLevel
  }
  if (!service || service === 'asr') {
    values.asrApiKey = ''
    values.asrBaseUrl = config.asr.baseUrl ?? ''
    values.asrModel = config.asr.model
  }
  if (!service || service === 'tts') {
    values.ttsApiKey = ''
    values.ttsBaseUrl = config.tts.baseUrl ?? ''
    values.ttsModel = config.tts.model
    values.ttsReferenceText = ttsReferenceText
  }
  if (!service || service === 'embedding') {
    values.embeddingApiKey = ''
    values.embeddingBaseUrl = config.embedding.baseUrl ?? ''
    values.embeddingModel = config.embedding.model
    values.embeddingDimensions = config.embedding.dimensions
  }
  form.resetForm({ values })
  savedConfiguration.value = config
  if (!service || service === 'tts') savedTtsReferenceText.value = ttsReferenceText
}

async function load() {
  try {
    const config = await getLlmConfiguration(auth.token)
    applySavedConfiguration(config)
    if (config.tts.referenceAudioConfigured) void previewTtsReferenceAudio()
  } catch (error) {
    toast.error(error instanceof Error ? error.message : t('llm_config.load_failed'))
  } finally {
    loading.value = false
  }
}

async function submit() {
  if (!savedConfiguration.value) {
    toast.error(t('llm_config.load_failed'))
    return
  }

  const service = validationService.value
  const draft = form.values as LlmConfigurationDraft
  saving.value = true
  savingService.value = service
  try {
    const ttsReferenceText = draft.ttsReferenceText.trim()
    const config =
      service === 'tts'
        ? await updateTtsConfiguration(auth.token, {
            apiKey: draft.ttsApiKey || undefined,
            baseUrl: draft.ttsBaseUrl.trim(),
            model: draft.ttsModel.trim(),
            referenceText: ttsReferenceText || undefined,
            referenceAudio: ttsReferenceAudioDirty.value
              ? (ttsReferenceAudioFile.value ?? undefined)
              : undefined,
          })
        : await updateLlmConfiguration(
            auth.token,
            buildLlmConfigurationUpdate(form.values, savedConfiguration.value, service)
          )
    const previousEmbeddingModel = savedConfiguration.value.embedding.model
    const previousEmbeddingDimensions = savedConfiguration.value.embedding.dimensions
    applySavedConfiguration(config, service, ttsReferenceText)
    if (service === 'tts') {
      savedTtsReferenceText.value = ttsReferenceText
      ttsReferenceAudioDirty.value = false
    }
    toast.success(t('llm_config.service_saved', { service: t(`llm_config.${service}_title`) }))
    if (
      service === 'embedding' &&
      config.embedding.reindexRequired &&
      (config.embedding.model !== previousEmbeddingModel ||
        config.embedding.dimensions !== previousEmbeddingDimensions)
    ) {
      toast.warning(
        t('llm_config.embedding_reindex_toast', { count: config.embedding.staleDocumentCount ?? 0 })
      )
    }
  } catch (error) {
    toast.error(error instanceof Error ? error.message : t('llm_config.save_failed'))
  } finally {
    saving.value = false
    savingService.value = null
  }
}

const submitForm = form.handleSubmit(submit, ({ errors }) =>
  toast.error(firstFormError(errors, t('common.form_check_errors')))
)

async function saveService(service: LlmServiceName) {
  if (saving.value || testing.value) return
  validationService.value = service
  await nextTick()
  await submitForm()
}

async function testConnection(service: LlmServiceName) {
  if (!savedConfiguration.value) {
    toast.error(t('llm_config.test_config_unavailable'))
    return
  }
  if (
    hasUnsavedLlmConfiguration(
      form.values,
      savedConfiguration.value,
      service,
      savedTtsReferenceText.value
    ) ||
    (service === 'tts' && ttsReferenceAudioDirty.value)
  ) {
    toast.info(t('llm_config.save_before_test'))
    return
  }

  testingService.value = service
  try {
    const result = await testLlmConfiguration(auth.token, service)
    if (!result.ok) {
      const labels = result.failedServices
        .map((service) => t(`llm_config.${service}_title`))
        .join('、')
      toast.error(t('llm_config.test_failed_services', { services: labels }))
    } else {
      if (service === 'embedding' && result.embedding) {
        detectedEmbedding.value = result.embedding
        const currentDimensions = Number(
          (form.values as { embeddingDimensions?: unknown }).embeddingDimensions
        )
        if (!result.embedding.supportedDimensions.includes(currentDimensions)) {
          form.setFieldValue('embeddingDimensions', result.embedding.nativeDimensions)
        }
      }
      toast.success(
        t('llm_config.service_test_success', { service: t(`llm_config.${service}_title`) })
      )
    }
  } catch (error) {
    toast.error(error instanceof Error ? error.message : t('llm_config.test_failed'))
  } finally {
    testingService.value = null
  }
}

onMounted(load)
</script>

<template>
  <SettingsPageTemplate
    :title="t('agent_config.title')"
    :description="t('agent_config.description')"
    navigation-width="8rem"
  >
    <template #navigation>
      <SettingsSectionNavigation
        v-if="!loading"
        v-model="activeModule"
        :items="sections"
        :label="t('agent_config.sections_label')"
      />
    </template>
    <div v-if="loading" class="text-sm text-muted-foreground">{{ t('common.loading') }}</div>
    <div v-else v-show="activeModule === 'models'" class="space-y-4">
      <div class="space-y-4">
        <form class="space-y-4" @submit.prevent="saveService('chat')">
          <Card>
            <CardHeader class="flex flex-row items-start justify-between gap-4">
              <div class="space-y-1.5">
                <CardTitle>{{ t('llm_config.chat_title') }}</CardTitle>
                <CardDescription>{{ t('llm_config.chat_description') }}</CardDescription>
              </div>
              <Dialog v-model:open="unitConverterOpen">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  :aria-label="t('llm_config.unit_converter')"
                  @click="unitConverterOpen = true"
                >
                  <Calculator class="size-4" />
                  {{ t('llm_config.unit_converter') }}
                </Button>
                <DialogContent class="overflow-visible sm:max-w-md">
                  <DialogHeader>
                    <DialogTitle>{{ t('llm_config.unit_converter') }}</DialogTitle>
                    <DialogDescription>
                      {{ t('llm_config.unit_converter_hint') }}
                    </DialogDescription>
                  </DialogHeader>
                  <div class="grid min-w-0 gap-4 sm:grid-cols-[minmax(0,1fr)_9rem]">
                    <div class="min-w-0 space-y-2">
                      <label for="unit-converter-amount" class="text-sm font-medium">
                        {{ t('llm_config.unit_converter_amount') }}
                      </label>
                      <Input
                        id="unit-converter-amount"
                        type="number"
                        :model-value="unitConverterAmount"
                        min="0"
                        step="0.1"
                        @update:model-value="(value) => (unitConverterAmount = Number(value))"
                      />
                    </div>
                    <div class="min-w-0 space-y-2">
                      <label for="unit-converter-unit" class="text-sm font-medium">
                        {{ t('llm_config.unit_converter_unit') }}
                      </label>
                      <Select v-model="unitConverterUnit">
                        <SelectTrigger id="unit-converter-unit" class="w-full">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="k">K</SelectItem>
                          <SelectItem value="m">M</SelectItem>
                          <SelectItem value="b">{{ t('llm_config.unit_billion') }}</SelectItem>
                          <SelectItem value="t">{{ t('llm_config.unit_trillion') }}</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                  </div>
                  <div
                    class="max-w-full min-w-0 overflow-hidden rounded-md bg-muted px-4 py-3"
                    role="status"
                    aria-live="polite"
                  >
                    <div class="text-sm text-muted-foreground">
                      {{ t('llm_config.unit_converter_result') }}
                    </div>
                    <div class="mt-1 min-w-0 text-lg font-semibold break-all">
                      <template v-if="unitConverterTokens !== null">
                        {{ unitConverterTokens }} tokens
                      </template>
                      <span v-else class="text-sm font-normal text-destructive">
                        {{ t('llm_config.unit_converter_too_large') }}
                      </span>
                    </div>
                  </div>
                </DialogContent>
              </Dialog>
            </CardHeader>
            <CardContent class="grid items-start gap-4 md:grid-cols-2">
              <FormField v-slot="{ componentField }" name="chatBaseUrl" :validate-on-blur="false">
                <FormItem>
                  <FormLabel>{{ t('llm_config.chat_base_url_label') }}</FormLabel>
                  <FormControl
                    ><Input
                      v-bind="componentField"
                      :disabled="saving || testing || !can('agent-config:update')"
                      :placeholder="t('llm_config.chat_base_url_placeholder')"
                  /></FormControl>
                  <FormMessage />
                </FormItem>
              </FormField>
              <FormField v-slot="{ componentField }" name="chatModel" :validate-on-blur="false">
                <FormItem>
                  <FormLabel>{{ t('llm_config.model') }}</FormLabel>
                  <FormControl
                    ><Input
                      v-bind="componentField"
                      :disabled="saving || testing || !can('agent-config:update')"
                      :placeholder="t('llm_config.chat_model_placeholder')"
                  /></FormControl>
                  <FormMessage />
                </FormItem>
              </FormField>
              <FormField v-slot="{ componentField }" name="chatApiKey" :validate-on-blur="false">
                <FormItem>
                  <FormLabel>{{ t('llm_config.api_key') }}</FormLabel>
                  <FormControl
                    ><Input
                      v-bind="componentField"
                      type="password"
                      :disabled="saving || testing || !can('agent-config:update')"
                      :placeholder="t('llm_config.keep_existing')"
                  /></FormControl>
                  <FormMessage />
                </FormItem>
              </FormField>

              <FormField
                v-slot="{ componentField }"
                name="chatContextWindow"
                :validate-on-blur="false"
              >
                <FormItem>
                  <FormLabel for="chat-context-window">
                    {{ t('llm_config.context_window') }}
                  </FormLabel>
                  <FormControl>
                    <Input
                      id="chat-context-window"
                      v-bind="componentField"
                      type="number"
                      min="1"
                      step="1"
                      :disabled="saving || testing || !can('agent-config:update')"
                    />
                  </FormControl>
                  <p class="text-xs text-muted-foreground">
                    {{ t('llm_config.context_window_hint') }}
                  </p>
                  <FormMessage />
                </FormItem>
              </FormField>
              <FormField v-slot="{ componentField }" name="chatMaxTokens" :validate-on-blur="false">
                <FormItem>
                  <FormLabel for="chat-max-output-tokens">
                    {{ t('llm_config.max_output_tokens') }}
                  </FormLabel>
                  <FormControl>
                    <Input
                      id="chat-max-output-tokens"
                      v-bind="componentField"
                      type="number"
                      min="1"
                      step="1"
                      :disabled="saving || testing || !can('agent-config:update')"
                    />
                  </FormControl>
                  <p class="text-xs text-muted-foreground">
                    {{ t('llm_config.max_output_tokens_hint') }}
                  </p>
                  <FormMessage />
                </FormItem>
              </FormField>
              <FormField
                v-slot="{ value, handleChange }"
                name="chatReasoningLevel"
                :validate-on-blur="false"
              >
                <FormItem>
                  <FormLabel for="chat-reasoning-level">
                    {{ t('llm_config.reasoning_level') }}
                  </FormLabel>
                  <Select :model-value="value ?? 'medium'" @update:model-value="handleChange">
                    <FormControl>
                      <SelectTrigger
                        id="chat-reasoning-level"
                        class="w-full"
                        :disabled="saving || testing || !can('agent-config:update')"
                      >
                        <SelectValue :placeholder="t('llm_config.reasoning_level')" />
                      </SelectTrigger>
                    </FormControl>
                    <SelectContent>
                      <SelectItem value="off">{{ t('llm_config.reasoning_off') }}</SelectItem>
                      <SelectItem value="minimal">
                        {{ t('llm_config.reasoning_minimal') }}
                      </SelectItem>
                      <SelectItem value="low">{{ t('llm_config.reasoning_low') }}</SelectItem>
                      <SelectItem value="medium">
                        {{ t('llm_config.reasoning_medium') }}
                      </SelectItem>
                      <SelectItem value="high">
                        {{ t('llm_config.reasoning_high') }}
                      </SelectItem>
                      <SelectItem value="xhigh">
                        {{ t('llm_config.reasoning_xhigh') }}
                      </SelectItem>
                      <SelectItem value="max">{{ t('llm_config.reasoning_max') }}</SelectItem>
                    </SelectContent>
                  </Select>
                  <FormMessage />
                </FormItem>
              </FormField>
            </CardContent>
            <CardFooter class="justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                :disabled="saving || testing || !can('agent-config:update') || !savedConfiguration"
                @click="testConnection('chat')"
              >
                <LoaderCircle v-if="testingService === 'chat'" class="size-4 animate-spin" />
                <TestTube v-else class="size-4" />{{ t('llm_config.test') }}
              </Button>
              <Button
                type="submit"
                :disabled="saving || testing || !can('agent-config:update') || !savedConfiguration"
              >
                <LoaderCircle v-if="savingService === 'chat'" class="size-4 animate-spin" />
                <Save v-else class="size-4" />{{ t('common.save') }}
              </Button>
            </CardFooter>
          </Card>
        </form>

        <form class="space-y-4" @submit.prevent="saveService('asr')">
          <Card>
            <CardHeader>
              <CardTitle>{{ t('llm_config.asr_title') }}</CardTitle>
              <CardDescription>{{ t('llm_config.asr_description') }}</CardDescription>
            </CardHeader>
            <CardContent class="grid items-start gap-4 md:grid-cols-2">
              <FormField
                v-slot="{ componentField }"
                name="asrBaseUrl"
                :validate-on-blur="false"
                class="md:col-span-2"
              >
                <FormItem>
                  <FormLabel>{{ t('llm_config.base_url') }}</FormLabel>
                  <FormControl
                    ><Input
                      v-bind="componentField"
                      :disabled="saving || testing || !can('agent-config:update')"
                      :placeholder="t('llm_config.asr_base_url_placeholder')"
                  /></FormControl>
                  <FormMessage />
                </FormItem>
              </FormField>
              <FormField v-slot="{ componentField }" name="asrModel" :validate-on-blur="false">
                <FormItem>
                  <FormLabel>{{ t('llm_config.model') }}</FormLabel>
                  <FormControl
                    ><Input
                      v-bind="componentField"
                      :disabled="saving || testing || !can('agent-config:update')"
                      :placeholder="t('llm_config.asr_model_placeholder')"
                  /></FormControl>
                  <FormMessage />
                </FormItem>
              </FormField>
              <FormField v-slot="{ componentField }" name="asrApiKey" :validate-on-blur="false">
                <FormItem>
                  <FormLabel>{{ t('llm_config.api_key') }}</FormLabel>
                  <FormControl
                    ><Input
                      v-bind="componentField"
                      type="password"
                      :disabled="saving || testing || !can('agent-config:update')"
                      :placeholder="t('llm_config.keep_existing')"
                  /></FormControl>
                  <FormMessage />
                </FormItem>
              </FormField>
            </CardContent>
            <CardFooter class="justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                :disabled="saving || testing || !can('agent-config:update') || !savedConfiguration"
                @click="testConnection('asr')"
              >
                <LoaderCircle v-if="testingService === 'asr'" class="size-4 animate-spin" />
                <TestTube v-else class="size-4" />{{ t('llm_config.test') }}
              </Button>
              <Button
                type="submit"
                :disabled="saving || testing || !can('agent-config:update') || !savedConfiguration"
              >
                <LoaderCircle v-if="savingService === 'asr'" class="size-4 animate-spin" />
                <Save v-else class="size-4" />{{ t('common.save') }}
              </Button>
            </CardFooter>
          </Card>
        </form>

        <form class="space-y-4" @submit.prevent="saveService('tts')">
          <Card>
            <CardHeader>
              <CardTitle>{{ t('llm_config.tts_title') }}</CardTitle>
              <CardDescription>{{ t('llm_config.tts_description') }}</CardDescription>
            </CardHeader>
            <CardContent class="grid items-start gap-4 md:grid-cols-2">
              <FormField
                v-slot="{ componentField }"
                name="ttsBaseUrl"
                :validate-on-blur="false"
                class="md:col-span-2"
              >
                <FormItem>
                  <FormLabel>{{ t('llm_config.base_url') }}</FormLabel>
                  <FormControl
                    ><Input
                      v-bind="componentField"
                      :disabled="saving || testing || !can('agent-config:update')"
                      :placeholder="t('llm_config.tts_base_url_placeholder')"
                  /></FormControl>
                  <FormMessage />
                </FormItem>
              </FormField>
              <FormField v-slot="{ componentField }" name="ttsModel" :validate-on-blur="false">
                <FormItem>
                  <FormLabel>{{ t('llm_config.model') }}</FormLabel>
                  <FormControl
                    ><Input
                      v-bind="componentField"
                      :disabled="saving || testing || !can('agent-config:update')"
                      :placeholder="t('llm_config.tts_model_placeholder')"
                  /></FormControl>
                  <FormMessage />
                </FormItem>
              </FormField>
              <FormField v-slot="{ componentField }" name="ttsApiKey" :validate-on-blur="false">
                <FormItem>
                  <FormLabel>{{ t('llm_config.api_key') }}</FormLabel>
                  <FormControl
                    ><Input
                      v-bind="componentField"
                      type="password"
                      :disabled="saving || testing || !can('agent-config:update')"
                      :placeholder="t('llm_config.keep_existing')"
                  /></FormControl>
                  <FormMessage />
                </FormItem>
              </FormField>
              <div class="space-y-2 md:col-span-2">
                <div class="flex flex-wrap items-center gap-2">
                  <label for="tts-reference-audio" class="text-sm font-medium">
                    {{ t('llm_config.tts_reference_audio') }}
                  </label>
                  <LoaderCircle
                    v-if="ttsReferenceAudioPreviewLoading"
                    class="size-4 shrink-0 animate-spin text-muted-foreground"
                    role="status"
                    :aria-label="t('llm_config.tts_reference_audio_loading')"
                  />
                  <audio
                    v-else-if="ttsReferenceAudioPreviewUrl"
                    :src="ttsReferenceAudioPreviewUrl"
                    controls
                    preload="metadata"
                    class="h-8 w-64 max-w-full"
                    :aria-label="t('llm_config.tts_reference_audio_player')"
                  />
                </div>
                <input
                  id="tts-reference-audio"
                  type="file"
                  class="h-9 w-full min-w-0 rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-xs outline-none file:inline-flex file:h-7 file:border-0 file:bg-transparent file:text-sm file:font-medium file:text-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:pointer-events-none disabled:opacity-50"
                  accept=".wav,.mp3,.m4a,.ogg,.flac,audio/wav,audio/mpeg,audio/mp4,audio/ogg,audio/flac"
                  :disabled="saving || testing || !can('agent-config:update')"
                  @change="onTtsReferenceAudioChange"
                />
                <p class="text-xs text-muted-foreground">
                  {{ t('llm_config.tts_reference_audio_help') }}
                </p>
                <p
                  v-if="ttsReferenceAudioPreviewFailed"
                  class="text-xs text-destructive"
                  role="status"
                >
                  {{ t('llm_config.tts_reference_audio_preview_failed') }}
                </p>
              </div>
              <div class="w-full min-w-0 md:col-span-2">
                <FormField
                  v-slot="{ componentField }"
                  name="ttsReferenceText"
                  :validate-on-blur="false"
                >
                  <FormItem class="w-full min-w-0">
                    <FormLabel>{{ t('llm_config.tts_reference_text') }}</FormLabel>
                    <FormControl
                      ><Textarea
                        v-bind="componentField"
                        class="w-full min-w-0"
                        rows="4"
                        :disabled="saving || testing || !can('agent-config:update')"
                        :placeholder="t('llm_config.tts_reference_text_placeholder')"
                    /></FormControl>
                    <FormMessage />
                  </FormItem>
                </FormField>
              </div>
            </CardContent>
            <CardFooter class="justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                :disabled="saving || testing || !can('agent-config:update') || !savedConfiguration"
                @click="testConnection('tts')"
              >
                <LoaderCircle v-if="testingService === 'tts'" class="size-4 animate-spin" />
                <TestTube v-else class="size-4" />{{ t('llm_config.test') }}
              </Button>
              <Button
                type="submit"
                :disabled="saving || testing || !can('agent-config:update') || !savedConfiguration"
              >
                <LoaderCircle v-if="savingService === 'tts'" class="size-4 animate-spin" />
                <Save v-else class="size-4" />{{ t('common.save') }}
              </Button>
            </CardFooter>
          </Card>
        </form>

        <form class="space-y-4" @submit.prevent="saveService('embedding')">
          <Card>
            <CardHeader>
              <CardTitle>{{ t('llm_config.embedding_title') }}</CardTitle>
              <CardDescription>{{ t('llm_config.embedding_description') }}</CardDescription>
            </CardHeader>
            <CardContent class="grid items-start gap-4 md:grid-cols-2">
              <FormField
                v-slot="{ componentField }"
                name="embeddingBaseUrl"
                :validate-on-blur="false"
                class="md:col-span-2"
              >
                <FormItem>
                  <FormLabel>{{ t('llm_config.base_url') }}</FormLabel>
                  <FormControl
                    ><Input
                      v-bind="componentField"
                      :disabled="saving || testing || !can('agent-config:update')"
                      :placeholder="t('llm_config.embedding_base_url_placeholder')"
                  /></FormControl>
                  <FormMessage />
                </FormItem>
              </FormField>
              <FormField
                v-slot="{ componentField }"
                name="embeddingModel"
                :validate-on-blur="false"
              >
                <FormItem>
                  <FormLabel>{{ t('llm_config.model') }}</FormLabel>
                  <FormControl
                    ><Input
                      v-bind="componentField"
                      :disabled="saving || testing || !can('agent-config:update')"
                      :placeholder="t('llm_config.embedding_model_placeholder')"
                  /></FormControl>
                  <FormMessage />
                </FormItem>
              </FormField>
              <FormField
                v-slot="{ componentField }"
                name="embeddingApiKey"
                :validate-on-blur="false"
              >
                <FormItem>
                  <FormLabel>{{ t('llm_config.api_key') }}</FormLabel>
                  <FormControl
                    ><Input
                      v-bind="componentField"
                      type="password"
                      :disabled="saving || testing || !can('agent-config:update')"
                      :placeholder="t('llm_config.keep_existing')"
                  /></FormControl>
                  <FormMessage />
                </FormItem>
              </FormField>
              <FormField
                v-slot="{ componentField, value, handleChange }"
                name="embeddingDimensions"
                :validate-on-blur="false"
                class="md:col-span-2"
              >
                <FormItem>
                  <FormLabel>{{ t('llm_config.dimensions') }}</FormLabel>
                  <FormControl>
                    <Select
                      v-if="supportedEmbeddingDimensions.length > 1"
                      :model-value="String(value ?? '')"
                      :disabled="saving || testing || !can('agent-config:update')"
                      @update:model-value="(next) => handleChange(Number(next))"
                    >
                      <SelectTrigger class="w-full md:w-64">
                        <SelectValue :placeholder="t('llm_config.dimensions_placeholder')" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem
                          v-for="dim in supportedEmbeddingDimensions"
                          :key="dim"
                          :value="String(dim)"
                        >
                          {{ dim }}
                          <span
                            v-if="detectedEmbedding?.nativeDimensions === dim"
                            class="ml-1 text-xs text-muted-foreground"
                          >
                            ({{ t('llm_config.dimensions_native') }})
                          </span>
                        </SelectItem>
                      </SelectContent>
                    </Select>
                    <Input
                      v-else
                      v-bind="componentField"
                      type="number"
                      min="64"
                      max="4000"
                      step="1"
                      class="md:w-64"
                      :disabled="saving || testing || !can('agent-config:update')"
                      :placeholder="t('llm_config.dimensions_placeholder')"
                    />
                  </FormControl>
                  <p class="text-xs text-muted-foreground">
                    <template v-if="detectedEmbedding">
                      {{
                        t('llm_config.dimensions_detected', {
                          native: detectedEmbedding.nativeDimensions,
                          supported: supportedEmbeddingDimensions.join(' / '),
                        })
                      }}
                    </template>
                    <template v-else>
                      {{ t('llm_config.dimensions_hint') }}
                    </template>
                  </p>
                  <FormMessage />
                </FormItem>
              </FormField>
            </CardContent>
            <CardFooter class="justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                :disabled="saving || testing || !can('agent-config:update') || !savedConfiguration"
                @click="testConnection('embedding')"
              >
                <LoaderCircle v-if="testingService === 'embedding'" class="size-4 animate-spin" />
                <TestTube v-else class="size-4" />{{ t('llm_config.test') }}
              </Button>
              <Button
                type="submit"
                :disabled="saving || testing || !can('agent-config:update') || !savedConfiguration"
              >
                <LoaderCircle v-if="savingService === 'embedding'" class="size-4 animate-spin" />
                <Save v-else class="size-4" />{{ t('common.save') }}
              </Button>
            </CardFooter>
          </Card>
        </form>
      </div>
    </div>
    <div v-if="!loading" v-show="activeModule === 'tools'" class="flex min-h-0 flex-1 flex-col">
      <AgentToolsCard />
    </div>
    <div v-if="!loading" v-show="activeModule === 'skills'" class="flex min-h-0 flex-1 flex-col">
      <AgentSkillsCard :active="activeModule === 'skills'" />
    </div>
    <div
      v-if="!loading"
      v-show="activeModule === 'extensions'"
      class="flex min-h-0 flex-1 flex-col"
    >
      <AgentPiExtensionsCard :active="activeModule === 'extensions'" />
    </div>
    <div v-if="!loading && activeModule === 'mcp'" class="flex min-h-0 flex-1 flex-col">
      <AgentMcpCard />
    </div>
  </SettingsPageTemplate>
</template>
