<script setup lang="ts">
import { usePermission } from '@api-starter-kit/api-client/permission'
import { useAuthStore } from '@api-starter-kit/api-client/stores/auth'
import { Badge } from '@api-starter-kit/ui/badge'
import { Button } from '@api-starter-kit/ui/button'
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from '@api-starter-kit/ui/card'
import FormDialogContent from '@api-starter-kit/ui/common/FormDialogContent.vue'
import FormDialogFooter from '@api-starter-kit/ui/common/FormDialogFooter.vue'
import MarkdownEditor from '@api-starter-kit/ui/common/MarkdownEditor.vue'
import { Dialog } from '@api-starter-kit/ui/dialog'
import { Input } from '@api-starter-kit/ui/input'
import { Label } from '@api-starter-kit/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@api-starter-kit/ui/select'
import { FileText, LoaderCircle, Mail, Pencil, Plus, Save, Send, Trash2 } from '@lucide/vue'
import { toast } from 'vue-sonner'

import SettingsSectionNavigation from '@/components/common/SettingsSectionNavigation.vue'
import SettingsPageTemplate from '@/components/templates/SettingsPageTemplate.vue'

import {
  createMailTemplate,
  deleteMailTemplate,
  getMailConfiguration,
  listMailTemplates,
  type MailConfiguration,
  type MailTemplateItem,
  sendTestTemplateMail,
  updateMailConfiguration,
  updateMailTemplate,
} from './api'

const auth = useAuthStore()
const { can } = usePermission()
const canUpdate = computed(() => can('mail-config:update'))

const activeSection = ref<'smtp' | 'templates'>('smtp')
const sections = [
  { value: 'smtp', label: 'SMTP 配置', icon: Mail },
  { value: 'templates', label: '邮件模板', icon: FileText },
]

const loading = ref(true)
const savingConfig = ref(false)

const config = ref<MailConfiguration | null>(null)
const form = ref({
  enabled: false,
  host: '',
  port: 465,
  secure: true,
  username: '',
  password: '',
  fromAddress: '',
  fromName: '',
})

const secureMode = computed({
  get: () => (form.value.secure ? 'ssl' : 'starttls'),
  set: (value: string) => {
    const nextSecure = value === 'ssl'
    if (nextSecure && Number(form.value.port) === 587) form.value.port = 465
    if (!nextSecure && Number(form.value.port) === 465) form.value.port = 587
    form.value.secure = nextSecure
  },
})

const templates = ref<MailTemplateItem[]>([])
const showTemplateDialog = ref(false)
const savingTemplate = ref(false)
const editingTemplate = ref<MailTemplateItem | null>(null)
const showTemplateTestDialog = ref(false)
const testingTemplate = ref(false)
const templateToTest = ref<MailTemplateItem | null>(null)
const templateTestRecipient = ref('')
const templateTestVariables = ref<Record<string, string>>({})
const templateDraft = ref({
  code: '',
  name: '',
  description: '',
  subject: '',
  bodyMarkdown: '',
  variablesText: '',
})

async function load() {
  loading.value = true
  try {
    const [cfg, list] = await Promise.all([
      getMailConfiguration(auth.token),
      listMailTemplates(auth.token),
    ])
    config.value = cfg
    form.value = {
      enabled: cfg.enabled,
      host: cfg.host ?? '',
      port: cfg.port,
      secure: cfg.secure,
      username: cfg.username ?? '',
      password: '',
      fromAddress: cfg.fromAddress ?? '',
      fromName: cfg.fromName ?? '',
    }
    templates.value = list
  } catch (error) {
    toast.error(error instanceof Error ? error.message : '加载邮件配置失败')
  } finally {
    loading.value = false
  }
}

async function saveConfig() {
  savingConfig.value = true
  try {
    const updated = await updateMailConfiguration(auth.token, {
      enabled: Boolean(form.value.host.trim() && form.value.fromAddress.trim()),
      host: form.value.host.trim() || null,
      port: Number(form.value.port) || 465,
      secure: form.value.secure,
      username: form.value.username.trim() || null,
      ...(form.value.password.trim() ? { password: form.value.password.trim() } : {}),
      fromAddress: form.value.fromAddress.trim() || null,
      fromName: form.value.fromName.trim() || null,
    })
    config.value = updated
    form.value.password = ''
    toast.success('邮箱配置已保存')
  } catch (error) {
    toast.error(error instanceof Error ? error.message : '保存邮箱配置失败')
  } finally {
    savingConfig.value = false
  }
}

function openCreateTemplate() {
  editingTemplate.value = null
  templateDraft.value = {
    code: '',
    name: '',
    description: '',
    subject: '',
    bodyMarkdown: '',
    variablesText: '',
  }
  showTemplateDialog.value = true
}

function openEditTemplate(item: MailTemplateItem) {
  editingTemplate.value = item
  templateDraft.value = {
    code: item.code,
    name: item.name,
    description: item.description ?? '',
    subject: item.subject,
    bodyMarkdown: item.bodyMarkdown,
    variablesText: (item.variables ?? []).join(', '),
  }
  showTemplateDialog.value = true
}

async function saveTemplate() {
  savingTemplate.value = true
  try {
    const variables = templateDraft.value.variablesText
      .split(/[,，]/)
      .map((item) => item.trim())
      .filter(Boolean)
    if (editingTemplate.value) {
      const updated = await updateMailTemplate(auth.token, editingTemplate.value.id, {
        name: templateDraft.value.name.trim(),
        description: templateDraft.value.description.trim() || null,
        subject: templateDraft.value.subject.trim(),
        bodyMarkdown: templateDraft.value.bodyMarkdown,
        variables,
      })
      templates.value = templates.value.map((item) => (item.id === updated.id ? updated : item))
    } else {
      const created = await createMailTemplate(auth.token, {
        code: templateDraft.value.code.trim(),
        name: templateDraft.value.name.trim(),
        description: templateDraft.value.description.trim() || null,
        subject: templateDraft.value.subject.trim(),
        bodyMarkdown: templateDraft.value.bodyMarkdown,
        variables,
      })
      templates.value = [...templates.value, created]
    }
    showTemplateDialog.value = false
    toast.success('邮件模板已保存')
  } catch (error) {
    toast.error(error instanceof Error ? error.message : '保存邮件模板失败')
  } finally {
    savingTemplate.value = false
  }
}

async function handleDeleteTemplate(item: MailTemplateItem) {
  try {
    await deleteMailTemplate(auth.token, item.id)
    templates.value = templates.value.filter((entry) => entry.id !== item.id)
    toast.success('邮件模板已删除')
  } catch (error) {
    toast.error(error instanceof Error ? error.message : '删除邮件模板失败')
  }
}

function openTestTemplate(item: MailTemplateItem) {
  templateToTest.value = item
  templateTestRecipient.value = auth.user?.email ?? ''
  const vars: Record<string, string> = {}
  for (const key of item.variables ?? []) {
    if (key === 'appName') vars[key] = '示例应用'
    else if (key === 'userName') vars[key] = auth.user?.fullName || auth.user?.email || '测试用户'
    else if (key === 'actionUrl') vars[key] = 'https://example.com/action?token=demo'
    else if (key === 'expiresMinutes') vars[key] = '30'
    else vars[key] = `示例_${key}`
  }
  templateTestVariables.value = vars
  showTemplateTestDialog.value = true
}

async function handleSendTemplateTest() {
  if (!templateToTest.value || !templateTestRecipient.value.trim()) return
  testingTemplate.value = true
  try {
    await sendTestTemplateMail(auth.token, templateToTest.value.id, {
      to: templateTestRecipient.value.trim(),
      variables: templateTestVariables.value,
    })
    showTemplateTestDialog.value = false
    toast.success('测试模板邮件已发送，请查收')
  } catch (error) {
    toast.error(error instanceof Error ? error.message : '发送测试模板邮件失败')
  } finally {
    testingTemplate.value = false
  }
}

onMounted(load)
</script>

<template>
  <SettingsPageTemplate
    title="邮件服务"
    description="配置 SMTP 发信参数并维护系统及自定义邮件模板。"
    navigation-width="9rem"
  >
    <template #navigation>
      <SettingsSectionNavigation v-model="activeSection" :items="sections" label="邮件服务设置" />
    </template>

    <div v-if="loading" class="text-sm text-muted-foreground">加载中...</div>

    <div v-else class="@container min-h-0 flex-1 overflow-y-auto pr-1 pb-1">
      <div v-show="activeSection === 'smtp'" class="space-y-4">
        <Card class="rounded-xl shadow-none">
          <CardHeader class="space-y-1">
            <CardTitle>SMTP 发信配置</CardTitle>
            <CardDescription
              >密码使用服务端密钥加密保存，留空保存不会覆盖现有密码。</CardDescription
            >
          </CardHeader>
          <CardContent class="space-y-4">
            <div class="grid gap-4 sm:grid-cols-2 sm:items-end">
              <div class="space-y-1.5">
                <Label for="mail-host">SMTP 主机</Label>
                <Input
                  id="mail-host"
                  v-model="form.host"
                  :disabled="!canUpdate"
                  placeholder="smtp.example.com"
                />
              </div>
              <div class="grid grid-cols-2 gap-3">
                <div class="space-y-1.5">
                  <Label for="mail-port">端口</Label>
                  <Input
                    id="mail-port"
                    v-model.number="form.port"
                    type="number"
                    min="1"
                    max="65535"
                    :disabled="!canUpdate"
                  />
                </div>
                <div class="space-y-1.5">
                  <Label for="mail-secure">加密方式</Label>
                  <Select v-model="secureMode" :disabled="!canUpdate">
                    <SelectTrigger id="mail-secure" class="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="ssl">SSL / TLS</SelectItem>
                      <SelectItem value="starttls">STARTTLS</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>
            </div>
            <div class="grid gap-4 sm:grid-cols-2">
              <div class="space-y-1.5">
                <Label for="mail-username">用户名</Label>
                <Input
                  id="mail-username"
                  v-model="form.username"
                  :disabled="!canUpdate"
                  autocomplete="off"
                  placeholder="可选"
                />
              </div>
              <div class="space-y-1.5">
                <Label for="mail-password">密码 / 授权码</Label>
                <Input
                  id="mail-password"
                  v-model="form.password"
                  type="password"
                  :disabled="!canUpdate"
                  autocomplete="new-password"
                  :placeholder="
                    config?.passwordConfigured ? '已配置（留空保持不变）' : '请输入授权码'
                  "
                />
              </div>
              <div class="space-y-1.5">
                <Label for="mail-from-address">发件人邮箱</Label>
                <Input
                  id="mail-from-address"
                  v-model="form.fromAddress"
                  type="email"
                  :disabled="!canUpdate"
                  placeholder="noreply@example.com"
                />
              </div>
              <div class="space-y-1.5">
                <Label for="mail-from-name">发件人名称</Label>
                <Input
                  id="mail-from-name"
                  v-model="form.fromName"
                  :disabled="!canUpdate"
                  placeholder="可选"
                />
              </div>
            </div>
          </CardContent>
          <CardFooter v-if="canUpdate" class="flex-wrap justify-end gap-2 border-t pt-4">
            <Button size="sm" :disabled="savingConfig" @click="saveConfig">
              <LoaderCircle v-if="savingConfig" class="animate-spin" />
              <Save v-else />
              保存配置
            </Button>
          </CardFooter>
        </Card>
      </div>

      <div v-show="activeSection === 'templates'" class="space-y-4">
        <div class="flex items-center justify-between gap-4">
          <div class="space-y-0.5">
            <h3 class="text-base font-semibold">邮件模板</h3>
            <p class="text-sm text-muted-foreground">
              使用 <code>&#123;&#123;变量名&#125;&#125;</code> 插入动态内容，正文支持 Markdown。
            </p>
          </div>
          <Button v-if="canUpdate" size="sm" @click="openCreateTemplate">
            <Plus />
            新建模板
          </Button>
        </div>

        <div class="grid auto-rows-fr gap-4 @2xl:grid-cols-2">
          <Card
            v-for="item in templates"
            :key="item.id"
            class="flex min-w-0 flex-col gap-4 py-5 shadow-none"
          >
            <CardHeader class="flex flex-row items-start justify-between gap-2 px-5">
              <div class="min-w-0 space-y-1">
                <CardTitle class="truncate text-base">{{ item.name }}</CardTitle>
                <p class="truncate font-mono text-xs text-muted-foreground">{{ item.code }}</p>
              </div>
              <Badge v-if="item.isSystem" variant="secondary" class="shrink-0">系统内置</Badge>
            </CardHeader>
            <CardContent class="flex-1 space-y-2 px-5">
              <p class="truncate text-sm font-medium">{{ item.subject }}</p>
              <p v-if="item.description" class="text-xs text-muted-foreground">
                {{ item.description }}
              </p>
              <div v-if="item.variables.length" class="flex flex-wrap gap-1.5 pt-1">
                <Badge v-for="variable in item.variables" :key="variable" variant="outline">
                  {{ variable }}
                </Badge>
              </div>
            </CardContent>
            <CardFooter class="justify-end gap-2 border-t px-5 pt-4">
              <Button
                v-if="canUpdate && !item.isSystem"
                variant="ghost"
                size="sm"
                @click="handleDeleteTemplate(item)"
              >
                <Trash2 class="text-destructive" />
                删除
              </Button>
              <Button v-if="canUpdate" variant="ghost" size="sm" @click="openTestTemplate(item)">
                <Send />
                发送测试
              </Button>
              <Button variant="outline" size="sm" @click="openEditTemplate(item)">
                <Pencil />
                {{ canUpdate ? '编辑' : '查看' }}
              </Button>
            </CardFooter>
          </Card>
        </div>
      </div>
    </div>

    <Dialog v-model:open="showTemplateTestDialog">
      <FormDialogContent
        :title="`测试模板：${templateToTest?.name ?? ''}`"
        description="填写测试收件人与变量示例值，发送真实渲染后的模板邮件。"
        class="sm:max-w-lg"
      >
        <form
          class="flex min-h-0 flex-1 flex-col overflow-hidden"
          @submit.prevent="handleSendTemplateTest"
        >
          <div class="min-h-0 flex-1 space-y-4 overflow-y-auto px-6 py-4">
            <div class="space-y-1.5">
              <Label for="tpl-test-recipient">收件人邮箱</Label>
              <Input
                id="tpl-test-recipient"
                v-model="templateTestRecipient"
                type="email"
                autocomplete="email"
                placeholder="name@example.com"
                required
              />
            </div>
            <div v-if="templateToTest?.variables?.length" class="space-y-3">
              <p class="text-xs font-medium text-muted-foreground">模板变量</p>
              <div v-for="key in templateToTest.variables" :key="key" class="space-y-1">
                <Label :for="`tpl-test-var-${key}`" class="font-mono text-xs">{{ key }}</Label>
                <Input :id="`tpl-test-var-${key}`" v-model="templateTestVariables[key]" />
              </div>
            </div>
          </div>
          <FormDialogFooter>
            <Button
              type="button"
              variant="ghost"
              :disabled="testingTemplate"
              @click="showTemplateTestDialog = false"
            >
              取消
            </Button>
            <Button type="submit" :disabled="testingTemplate || !templateTestRecipient.trim()">
              <LoaderCircle v-if="testingTemplate" class="animate-spin" />
              <Send v-else />
              发送
            </Button>
          </FormDialogFooter>
        </form>
      </FormDialogContent>
    </Dialog>

    <Dialog v-model:open="showTemplateDialog">
      <FormDialogContent
        :title="editingTemplate ? '编辑邮件模板' : '新建邮件模板'"
        description="使用 {{变量名}} 作为占位符，保存后立即对新发送邮件生效。"
        class="sm:max-w-2xl"
      >
        <form class="flex min-h-0 flex-1 flex-col overflow-hidden" @submit.prevent="saveTemplate">
          <div class="min-h-0 flex-1 space-y-4 overflow-y-auto px-6 py-4">
            <div class="grid gap-4 sm:grid-cols-2">
              <div class="space-y-1.5">
                <Label for="tpl-code">模板编码</Label>
                <Input
                  id="tpl-code"
                  v-model="templateDraft.code"
                  :disabled="!canUpdate || Boolean(editingTemplate)"
                  placeholder="例如 order_paid"
                />
              </div>
              <div class="space-y-1.5">
                <Label for="tpl-name">模板名称</Label>
                <Input
                  id="tpl-name"
                  v-model="templateDraft.name"
                  :disabled="!canUpdate"
                  placeholder="例如 订单支付成功"
                />
              </div>
            </div>
            <div class="space-y-1.5">
              <Label for="tpl-subject">邮件主题</Label>
              <Input
                id="tpl-subject"
                v-model="templateDraft.subject"
                :disabled="!canUpdate"
                placeholder="【{{appName}}】..."
              />
            </div>
            <div class="grid gap-4 sm:grid-cols-2">
              <div class="space-y-1.5">
                <Label for="tpl-vars">可用变量（逗号分隔）</Label>
                <Input
                  id="tpl-vars"
                  v-model="templateDraft.variablesText"
                  :disabled="!canUpdate"
                  placeholder="appName, userName, actionUrl"
                />
              </div>
              <div class="space-y-1.5">
                <Label for="tpl-desc">备注说明</Label>
                <Input
                  id="tpl-desc"
                  v-model="templateDraft.description"
                  :disabled="!canUpdate"
                  placeholder="可选"
                />
              </div>
            </div>
            <div class="space-y-1.5">
              <Label>正文内容（Markdown）</Label>
              <MarkdownEditor v-model="templateDraft.bodyMarkdown" mode="tab" class="h-[240px]" />
            </div>
          </div>
          <FormDialogFooter>
            <Button type="button" variant="ghost" @click="showTemplateDialog = false">
              {{ canUpdate ? '取消' : '关闭' }}
            </Button>
            <Button
              v-if="canUpdate"
              type="submit"
              :disabled="
                savingTemplate ||
                !templateDraft.name.trim() ||
                !templateDraft.subject.trim() ||
                !templateDraft.bodyMarkdown.trim()
              "
            >
              <LoaderCircle v-if="savingTemplate" class="animate-spin" />
              <Save v-else />
              保存
            </Button>
          </FormDialogFooter>
        </form>
      </FormDialogContent>
    </Dialog>
  </SettingsPageTemplate>
</template>
