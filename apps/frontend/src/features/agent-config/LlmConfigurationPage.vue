<script setup lang="ts">
import { usePermission } from '@api-starter-kit/api-client/permission'
import { useAuthStore } from '@api-starter-kit/api-client/stores/auth'
import { Button } from '@api-starter-kit/ui/button'
import { Card, CardContent, CardFooter, CardHeader, CardTitle } from '@api-starter-kit/ui/card'
import FormDialogContent from '@api-starter-kit/ui/common/FormDialogContent.vue'
import FormDialogFooter from '@api-starter-kit/ui/common/FormDialogFooter.vue'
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
import { Switch } from '@api-starter-kit/ui/switch'
import { Textarea } from '@api-starter-kit/ui/textarea'
import {
  AudioLines,
  BrainCircuit,
  Calculator,
  ChevronDown,
  LoaderCircle,
  Mic,
  Network,
  PlugZap,
  Save,
  Settings2,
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
import AgentSkillsCard from './AgentSkillsCard.vue'
import AgentToolsCard from './AgentToolsCard.vue'
import AiAdvancedSettingsCard from './AiAdvancedSettingsCard.vue'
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
      module === 'skills' || module === 'tools' || module === 'mcp' ? module : 'models'
  },
  { immediate: true }
)
const sections = computed(() => [
  { value: 'models', label: t('agent_config.module_models'), icon: BrainCircuit },
  { value: 'tools', label: t('agent_config.module_tools'), icon: Wrench },
  { value: 'skills', label: t('agent_config.module_skills'), icon: Sparkles },
  { value: 'mcp', label: t('agent_config.module_mcp'), icon: PlugZap },
])
const loading = ref(true)
const saving = ref(false)
const editing = ref(false)
const advanced = ref(false)
const services = ['chat', 'embedding', 'asr', 'tts'] as const
const icons = { chat: BrainCircuit, asr: Mic, tts: AudioLines, embedding: Network }
const failed = ref<Partial<Record<LlmServiceName, boolean>>>({})
const savedConfiguration = ref<LlmConfiguration | null>(null)
const cards = computed(() => {
  const config = savedConfiguration.value
  if (!config) return []
  const detail = {
    chat: t('llm_config.token_summary', {
      context: config.chat.contextWindow.toLocaleString(locale.value),
      output: config.chat.maxTokens.toLocaleString(locale.value),
    }),
    asr: t('llm_config.asr_summary'),
    tts: !config.tts.model
      ? t('llm_config.tts_summary')
      : config.tts.voice
        ? t('llm_config.preset_summary', { voice: config.tts.voice })
        : config.tts.cloning
          ? t('llm_config.clone')
          : t('llm_config.default_voice'),
    embedding: t('llm_config.dimension_summary', { count: config.embedding.dimensions }),
  }
  return services.map((service) => {
    const item = config[service]
    const configured = Boolean(
      item.model.trim() &&
      (service === 'chat' || service === 'embedding' || item.baseUrl) &&
      (service !== 'tts' ||
        !config.tts.cloning ||
        (config.tts.referenceAudioConfigured && config.tts.referenceTextConfigured))
    )
    const url = item.baseUrl || (service === 'embedding' ? config.chat.baseUrl : null)
    const host = url && URL.canParse(url) ? new URL(url).host : ''
    return {
      service,
      configured,
      host,
      model: item.model,
      detail: detail[service],
      title: t('llm_config.' + service + '_title'),
    }
  })
})
const testingService = ref<LlmServiceName | null>(null)
const testing = computed(() => testingService.value !== null)
const validationService = ref<LlmServiceName>('chat')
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
  ttsCloning: false,
  ttsVoice: '',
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
  ttsCloning: z.boolean(),
  ttsVoice: z.string().trim().max(128),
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
  keepValuesOnUnmount: true,
})
const cloning = computed(() => 'ttsCloning' in form.values && form.values.ttsCloning)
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
  if (module !== 'models') closeEditor()
})

function openEditor(service: LlmServiceName) {
  const config = savedConfiguration.value
  if (!config) return
  validationService.value = service
  applySavedConfiguration(config)

  if (
    service === 'embedding' &&
    detectedEmbedding.value &&
    !supportedEmbeddingDimensions.value.includes(config.embedding.dimensions)
  ) {
    form.setFieldValue('embeddingDimensions', detectedEmbedding.value.nativeDimensions)
  }
  editing.value = true
}
watch(
  () => [editing.value, cloning.value],
  () => {
    if (
      editing.value &&
      validationService.value === 'tts' &&
      cloning.value &&
      savedConfiguration.value?.tts.referenceAudioConfigured
    )
      void previewTtsReferenceAudio()
  }
)
function closeEditor() {
  editing.value = false
  advanced.value = false
  unitConverterOpen.value = false
  clearTtsReferenceAudioPreview()
  ttsReferenceAudioFile.value = null
  ttsReferenceAudioDirty.value = false
  if (savedConfiguration.value) applySavedConfiguration(savedConfiguration.value)
}

function applySavedConfiguration(config: LlmConfiguration) {
  const ttsReferenceText = config.tts.referenceText ?? ''
  const values = { ...initialValues } as LlmConfigurationDraft
  values.chatApiKey = ''
  values.chatBaseUrl = config.chat.baseUrl ?? ''
  values.chatModel = config.chat.model
  values.chatContextWindow = config.chat.contextWindow
  values.chatMaxTokens = config.chat.maxTokens
  values.chatReasoningLevel = config.chat.reasoningLevel
  values.asrApiKey = ''
  values.asrBaseUrl = config.asr.baseUrl ?? ''
  values.asrModel = config.asr.model
  values.ttsApiKey = ''
  values.ttsBaseUrl = config.tts.baseUrl ?? ''
  values.ttsModel = config.tts.model
  values.ttsVoice = config.tts.voice ?? ''
  values.ttsCloning = config.tts.cloning ?? false
  values.ttsReferenceText = ttsReferenceText
  values.embeddingApiKey = ''
  values.embeddingBaseUrl = config.embedding.baseUrl ?? ''
  values.embeddingModel = config.embedding.model
  values.embeddingDimensions = config.embedding.dimensions
  form.resetForm({ values })
  savedConfiguration.value = config
  savedTtsReferenceText.value = ttsReferenceText
}

async function load() {
  try {
    const config = await getLlmConfiguration(auth.token)
    applySavedConfiguration(config)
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

  try {
    const ttsReferenceText = draft.ttsReferenceText.trim()
    const config =
      service === 'tts'
        ? await updateTtsConfiguration(auth.token, {
            apiKey: draft.ttsApiKey || undefined,
            baseUrl: draft.ttsBaseUrl.trim(),
            model: draft.ttsModel.trim(),
            cloning: draft.ttsCloning,
            voice: draft.ttsCloning ? undefined : draft.ttsVoice.trim() || undefined,
            referenceText: draft.ttsCloning ? ttsReferenceText || undefined : undefined,
            referenceAudio:
              draft.ttsCloning && ttsReferenceAudioDirty.value
                ? (ttsReferenceAudioFile.value ?? undefined)
                : undefined,
          })
        : await updateLlmConfiguration(
            auth.token,
            buildLlmConfigurationUpdate(form.values, savedConfiguration.value, service)
          )
    const previousEmbeddingModel = savedConfiguration.value.embedding.model
    const previousEmbeddingDimensions = savedConfiguration.value.embedding.dimensions
    savedConfiguration.value = config
    delete failed.value[service]
    if (service === 'embedding' || service === 'chat') detectedEmbedding.value = null
    if (service === 'chat') delete failed.value.embedding
    closeEditor()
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
  }
}

const submitForm = form.handleSubmit(submit, ({ errors }) => {
  if ('chatContextWindow' in errors || 'chatMaxTokens' in errors || 'chatReasoningLevel' in errors)
    advanced.value = true
  toast.error(firstFormError(errors, t('common.form_check_errors')))
})

async function saveService(service: LlmServiceName) {
  if (saving.value || testing.value || !can('agent-config:update')) return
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
    failed.value[service] = !result.ok
    if (!result.ok) {
      const labels = result.failedServices
        .map((service) => t(`llm_config.${service}_title`))
        .join('、')
      toast.error(t('llm_config.test_failed_services', { services: labels }))
    } else {
      if (service === 'embedding' && result.embedding) {
        detectedEmbedding.value = result.embedding
      }
      toast.success(
        t('llm_config.service_test_success', { service: t(`llm_config.${service}_title`) })
      )
    }
  } catch (error) {
    failed.value[service] = true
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
    <div
      v-else
      v-show="activeModule === 'models'"
      class="@container min-h-0 flex-1 overflow-y-auto pr-1 pb-1"
    >
      <div v-if="!savedConfiguration" class="flex items-center gap-3 text-sm text-muted-foreground">
        {{ t('llm_config.load_failed')
        }}<Button variant="outline" @click="load">{{ t('common.refresh') }}</Button>
      </div>
      <div class="grid auto-rows-fr gap-4 @2xl:grid-cols-2">
        <Card v-for="card in cards" :key="card.service" class="min-w-0 gap-5 py-5 shadow-none">
          <CardHeader class="flex flex-wrap items-center justify-between gap-2 px-5">
            <div class="flex items-center gap-3">
              <span class="grid size-9 place-items-center rounded-lg bg-muted"
                ><component :is="icons[card.service]" class="size-5" aria-hidden="true"
              /></span>
              <CardTitle class="font-sans text-base font-semibold">{{ card.title }}</CardTitle>
            </div>
            <span
              role="status"
              class="inline-flex items-center gap-1.5 text-xs"
              :class="
                failed[card.service]
                  ? 'text-destructive'
                  : card.configured
                    ? 'text-emerald-700 dark:text-emerald-400'
                    : 'text-muted-foreground'
              "
            >
              <span class="size-1.5 rounded-full bg-current" />{{
                t(
                  failed[card.service]
                    ? 'llm_config.connection_error'
                    : card.configured
                      ? 'llm_config.configured'
                      : 'llm_config.unconfigured'
                )
              }}</span
            >
          </CardHeader>
          <CardContent class="flex-1 space-y-1 px-5">
            <p class="truncate text-base font-medium" :title="card.model">
              {{ card.model || t('llm_config.no_model') }}
            </p>
            <p class="truncate text-sm text-muted-foreground">
              {{ card.host || t('llm_config.default_endpoint') }}
            </p>
            <p class="pt-2 text-xs text-muted-foreground tabular-nums">{{ card.detail }}</p>
          </CardContent>
          <CardFooter class="flex-wrap justify-end gap-2 border-t px-5 pt-4">
            <Button
              v-if="can('agent-config:update')"
              type="button"
              size="sm"
              variant="ghost"
              :disabled="testing || saving || !card.configured"
              :aria-label="card.title + ' ' + t('llm_config.test')"
              @click="testConnection(card.service)"
            >
              <LoaderCircle v-if="testingService === card.service" class="animate-spin" /><TestTube
                v-else
              />{{ t('llm_config.test') }}</Button
            >
            <Button
              type="button"
              variant="outline"
              size="sm"
              :disabled="testing || saving"
              :aria-label="
                card.title +
                ' ' +
                t(can('agent-config:update') ? 'llm_config.configure' : 'llm_config.details')
              "
              @click="openEditor(card.service)"
            >
              <Settings2 />{{
                t(can('agent-config:update') ? 'llm_config.configure' : 'llm_config.details')
              }}</Button
            >
          </CardFooter>
        </Card>
      </div>
      <Dialog
        :open="editing"
        @update:open="
          (open) => {
            if (!open && !saving) closeEditor()
          }
        "
      >
        <FormDialogContent
          :title="t('llm_config.' + validationService + '_title')"
          :description="t('llm_config.' + validationService + '_description')"
        >
          <form
            class="flex min-h-0 flex-1 flex-col overflow-hidden"
            @submit.prevent="saveService(validationService)"
          >
            <div class="min-h-0 min-w-0 flex-1 overflow-x-hidden overflow-y-auto px-6 py-4">
              <div
                v-if="validationService === 'chat'"
                class="grid items-start gap-4 md:grid-cols-2"
              >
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
                  <FormItem class="md:col-span-2">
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

                <div class="border-t pt-3 md:col-span-2">
                  <div class="flex flex-wrap items-center justify-between gap-2">
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      :aria-expanded="advanced"
                      aria-controls="model-advanced"
                      @click="advanced = !advanced"
                    >
                      <ChevronDown class="size-4" :class="{ 'rotate-180': advanced }" />{{
                        t('llm_config.advanced')
                      }}</Button
                    ><Dialog v-model:open="unitConverterOpen">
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
                                <SelectItem value="b">{{
                                  t('llm_config.unit_billion')
                                }}</SelectItem>
                                <SelectItem value="t">{{
                                  t('llm_config.unit_trillion')
                                }}</SelectItem>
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
                  </div>
                  <div
                    v-show="advanced"
                    id="model-advanced"
                    class="mt-4 grid items-start gap-4 md:grid-cols-2"
                  >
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
                    <FormField
                      v-slot="{ componentField }"
                      name="chatMaxTokens"
                      :validate-on-blur="false"
                    >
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
                  </div>
                </div>
              </div>
              <div v-if="validationService === 'asr'" class="grid items-start gap-4 md:grid-cols-2">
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
                  <FormItem class="md:col-span-2">
                    <FormLabel>{{ t('llm_config.api_key') }}</FormLabel>
                    <FormControl
                      ><Input
                        v-bind="componentField"
                        type="password"
                        :disabled="saving || testing || !can('agent-config:update')"
                        :placeholder="t('llm_config.keep_existing')"
                    /></FormControl>
                    <p class="text-xs text-muted-foreground">
                      {{ t('llm_config.speech_key_hint') }}
                    </p>
                    <FormMessage />
                  </FormItem>
                </FormField>
              </div>
              <div v-if="validationService === 'tts'" class="grid items-start gap-4 md:grid-cols-2">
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
                  <FormItem class="md:col-span-2">
                    <FormLabel>{{ t('llm_config.api_key') }}</FormLabel>
                    <FormControl
                      ><Input
                        v-bind="componentField"
                        type="password"
                        :disabled="saving || testing || !can('agent-config:update')"
                        :placeholder="t('llm_config.keep_existing')"
                    /></FormControl>
                    <p class="text-xs text-muted-foreground">
                      {{ t('llm_config.speech_key_hint') }}
                    </p>
                    <FormMessage />
                  </FormItem>
                </FormField>
                <FormField v-slot="{ componentField }" name="ttsVoice" :validate-on-blur="false">
                  <FormItem class="md:col-span-2">
                    <FormLabel>{{ t('llm_config.voice_id') }}</FormLabel>
                    <FormControl
                      ><Input
                        v-bind="componentField"
                        :disabled="cloning || saving || !can('agent-config:update')"
                        :placeholder="t('llm_config.voice_hint')"
                        maxlength="128"
                    /></FormControl>
                    <FormMessage />
                  </FormItem>
                </FormField>
                <FormField
                  v-slot="{ value, handleChange }"
                  name="ttsCloning"
                  :validate-on-blur="false"
                >
                  <FormItem class="flex items-center justify-between border-t pt-4 md:col-span-2">
                    <FormLabel>{{ t('llm_config.clone') }}</FormLabel>
                    <FormControl
                      ><Switch
                        :model-value="Boolean(value)"
                        :disabled="saving || !can('agent-config:update')"
                        @update:model-value="handleChange"
                    /></FormControl>
                  </FormItem>
                </FormField>
                <template v-if="cloning">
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
                    </FormField></div
                ></template>
              </div>
              <div
                v-if="validationService === 'embedding'"
                class="grid items-start gap-4 md:grid-cols-2"
              >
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
                  <FormItem class="md:col-span-2">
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
                        <SelectTrigger class="w-full min-w-0">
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
                        class="w-full min-w-0"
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
              </div>
            </div>
            <FormDialogFooter>
              <Button type="button" variant="ghost" :disabled="saving" @click="closeEditor">{{
                t(can('agent-config:update') ? 'common.cancel' : 'common.close')
              }}</Button>
              <Button v-if="can('agent-config:update')" type="submit" :disabled="saving"
                ><LoaderCircle v-if="saving" class="animate-spin" /><Save v-else />{{
                  t('common.save')
                }}</Button
              >
            </FormDialogFooter>
          </form>
        </FormDialogContent>
      </Dialog>
      <AiAdvancedSettingsCard
        v-if="savedConfiguration"
        :configuration="savedConfiguration"
        :can-update="can('agent-config:update')"
        @updated="savedConfiguration = $event"
      />
    </div>
    <div v-if="!loading" v-show="activeModule === 'tools'" class="flex min-h-0 flex-1 flex-col">
      <AgentToolsCard />
    </div>
    <div v-if="!loading" v-show="activeModule === 'skills'" class="flex min-h-0 flex-1 flex-col">
      <AgentSkillsCard :active="activeModule === 'skills'" />
    </div>
    <div v-if="!loading && activeModule === 'mcp'" class="flex min-h-0 flex-1 flex-col">
      <AgentMcpCard />
    </div>
  </SettingsPageTemplate>
</template>
