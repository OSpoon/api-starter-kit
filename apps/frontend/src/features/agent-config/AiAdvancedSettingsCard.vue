<script setup lang="ts">
import { useAuthStore } from '@api-starter-kit/api-client/stores/auth'
import { Button } from '@api-starter-kit/ui/button'
import { Card, CardContent, CardFooter, CardHeader, CardTitle } from '@api-starter-kit/ui/card'
import FormDialogContent from '@api-starter-kit/ui/common/FormDialogContent.vue'
import FormDialogFooter from '@api-starter-kit/ui/common/FormDialogFooter.vue'
import { Dialog } from '@api-starter-kit/ui/dialog'
import { Input } from '@api-starter-kit/ui/input'
import { Label } from '@api-starter-kit/ui/label'
import { ListOrdered, LoaderCircle, Route, Save, Settings2, TestTube } from '@lucide/vue'
import { computed, ref } from 'vue'
import { toast } from 'vue-sonner'

import { type LlmConfiguration, testLlmConfiguration, updateLlmConfiguration } from './api'

type AdvancedService = 'lightweight' | 'rerank'

const props = defineProps<{
  configuration: LlmConfiguration
  canUpdate: boolean
}>()

const emit = defineEmits<{
  updated: [configuration: LlmConfiguration]
}>()

const auth = useAuthStore()

const editingService = ref<AdvancedService | null>(null)
const saving = ref(false)
const testingService = ref<AdvancedService | null>(null)
const failed = ref<Record<AdvancedService, boolean>>({ lightweight: false, rerank: false })
const draftModel = ref('')
const draftBaseUrl = ref('')
const draftApiKey = ref('')

function displayHost(rawUrl: string | null | undefined, fallback: string) {
  if (!rawUrl) return fallback
  try {
    return new URL(rawUrl).host
  } catch {
    return rawUrl
  }
}

const cards = computed(() => [
  {
    service: 'lightweight' as const,
    title: '轻量模型路由',
    icon: Route,
    configured: Boolean(props.configuration.lightweight?.model),
    model: props.configuration.lightweight?.model || '未配置（回退主模型）',
    host: displayHost(props.configuration.lightweight?.baseUrl, '默认沿用主聊天地址'),
    detail: '用于标题生成、知识库元数据提取等轻量任务',
  },
  {
    service: 'rerank' as const,
    title: '知识库重排（Rerank）',
    icon: ListOrdered,
    configured: Boolean(props.configuration.rerank?.baseUrl),
    model: props.configuration.rerank?.model || '未配置',
    host: displayHost(props.configuration.rerank?.baseUrl, '未设置接口地址'),
    detail: '双路 RRF 融合后调用兼容 /rerank 接口精排',
  },
])

const activeCard = computed(
  () => cards.value.find((card) => card.service === editingService.value) ?? null
)

function openEditor(service: AdvancedService) {
  editingService.value = service
  draftApiKey.value = ''
  if (service === 'lightweight') {
    draftModel.value = props.configuration.lightweight?.model ?? ''
    draftBaseUrl.value = props.configuration.lightweight?.baseUrl ?? ''
  } else {
    draftModel.value = props.configuration.rerank?.model ?? ''
    draftBaseUrl.value = props.configuration.rerank?.baseUrl ?? ''
  }
}

function closeEditor() {
  editingService.value = null
}

async function testConnection(service: AdvancedService) {
  testingService.value = service
  try {
    const result = await testLlmConfiguration(auth.token, service)
    const isFailed = !result.ok || result.failedServices.includes(service)
    failed.value = { ...failed.value, [service]: isFailed }
    if (isFailed) {
      toast.error('连接测试失败')
    } else {
      toast.success('连接测试成功')
    }
  } catch (error) {
    failed.value = { ...failed.value, [service]: true }
    toast.error(error instanceof Error ? error.message : '连接测试失败')
  } finally {
    testingService.value = null
  }
}

async function save() {
  if (!editingService.value) return
  saving.value = true
  try {
    const service = editingService.value
    const payload =
      service === 'lightweight'
        ? {
            service: 'lightweight' as const,
            lightweightModel: draftModel.value.trim() || null,
            lightweightBaseUrl: draftBaseUrl.value.trim() || null,
            ...(draftApiKey.value.trim() ? { lightweightApiKey: draftApiKey.value.trim() } : {}),
          }
        : {
            service: 'rerank' as const,
            rerankModel: draftModel.value.trim() || null,
            rerankBaseUrl: draftBaseUrl.value.trim() || null,
            ...(draftApiKey.value.trim() ? { rerankApiKey: draftApiKey.value.trim() } : {}),
          }
    const updated = await updateLlmConfiguration(auth.token, payload)
    failed.value = { ...failed.value, [service]: false }
    emit('updated', updated)
    toast.success(service === 'lightweight' ? '轻量模型配置已保存' : '重排模型配置已保存')
    closeEditor()
  } catch (error) {
    toast.error(error instanceof Error ? error.message : '保存配置失败')
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <div class="mt-4 grid auto-rows-fr gap-4 @2xl:grid-cols-2">
    <Card v-for="card in cards" :key="card.service" class="min-w-0 gap-5 py-5 shadow-none">
      <CardHeader class="flex flex-wrap items-center justify-between gap-2 px-5">
        <div class="flex items-center gap-3">
          <span class="grid size-9 place-items-center rounded-lg bg-muted">
            <component :is="card.icon" class="size-5" aria-hidden="true" />
          </span>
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
            failed[card.service] ? '连接失败' : card.configured ? '已配置' : '未配置'
          }}
        </span>
      </CardHeader>
      <CardContent class="flex-1 space-y-1 px-5">
        <p class="truncate text-base font-medium" :title="card.model">
          {{ card.model }}
        </p>
        <p class="truncate text-sm text-muted-foreground">
          {{ card.host }}
        </p>
        <p class="pt-2 text-xs text-muted-foreground tabular-nums">{{ card.detail }}</p>
      </CardContent>
      <CardFooter class="flex-wrap justify-end gap-2 border-t px-5 pt-4">
        <Button
          v-if="canUpdate"
          type="button"
          size="sm"
          variant="ghost"
          :disabled="testingService !== null || saving || !card.configured"
          :aria-label="`${card.title} 测试连接`"
          @click="testConnection(card.service)"
        >
          <LoaderCircle v-if="testingService === card.service" class="animate-spin" />
          <TestTube v-else />
          测试连接
        </Button>
        <Button
          type="button"
          variant="outline"
          size="sm"
          :disabled="testingService !== null || saving"
          :aria-label="`${card.title} ${canUpdate ? '配置' : '详情'}`"
          @click="openEditor(card.service)"
        >
          <Settings2 />{{ canUpdate ? '配置' : '详情' }}
        </Button>
      </CardFooter>
    </Card>

    <Dialog :open="editingService !== null" @update:open="!$event && closeEditor()">
      <FormDialogContent
        v-if="activeCard"
        :title="activeCard.title"
        :description="activeCard.detail"
        class="sm:max-w-lg"
      >
        <form class="flex min-h-0 flex-1 flex-col overflow-hidden" @submit.prevent="save">
          <div class="min-h-0 flex-1 space-y-4 overflow-y-auto px-6 py-4">
            <div class="space-y-1.5">
              <Label for="advanced-model">模型名称</Label>
              <Input
                id="advanced-model"
                v-model="draftModel"
                :disabled="!canUpdate"
                :placeholder="
                  editingService === 'lightweight'
                    ? '留空则使用主聊天模型'
                    : '例如 bge-reranker-v2-m3'
                "
              />
            </div>
            <div class="space-y-1.5">
              <Label for="advanced-base-url">
                {{ editingService === 'lightweight' ? '服务地址' : 'Rerank 接口地址' }}
              </Label>
              <Input
                id="advanced-base-url"
                v-model="draftBaseUrl"
                :disabled="!canUpdate"
                type="url"
                :placeholder="
                  editingService === 'lightweight'
                    ? '留空则沿用主聊天地址'
                    : 'https://api.example.com/v1/rerank'
                "
              />
            </div>
            <div class="space-y-1.5">
              <Label for="advanced-api-key">API Key</Label>
              <Input
                id="advanced-api-key"
                v-model="draftApiKey"
                :disabled="!canUpdate"
                type="password"
                autocomplete="new-password"
                :placeholder="
                  editingService === 'lightweight'
                    ? configuration.lightweight?.apiKeyConfigured
                      ? '已配置（留空保持不变）'
                      : '留空则沿用主聊天 Key'
                    : configuration.rerank?.apiKeyConfigured
                      ? '已配置（留空保持不变）'
                      : '可选'
                "
              />
            </div>
          </div>
          <FormDialogFooter>
            <Button type="button" variant="ghost" :disabled="saving" @click="closeEditor">
              {{ canUpdate ? '取消' : '关闭' }}
            </Button>
            <Button v-if="canUpdate" type="submit" :disabled="saving">
              <LoaderCircle v-if="saving" class="animate-spin" />
              <Save v-else />
              保存
            </Button>
          </FormDialogFooter>
        </form>
      </FormDialogContent>
    </Dialog>
  </div>
</template>
