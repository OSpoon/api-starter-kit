<script setup lang="ts">
import {
  beginGithubLink,
  bindChannelIdentity,
  disable2fa,
  enable2fa,
  generate2fa,
  unbindDingtalkChannelIdentity,
  unbindFeishuChannelIdentity,
  unbindWecomChannelIdentity,
  unlinkGithub,
} from '@api-starter-kit/api-client/account'
import { PASSWORD_EXPIRY_DAYS, passwordDaysRemaining } from '@api-starter-kit/api-client/password'
import { useAuthStore } from '@api-starter-kit/api-client/stores/auth'
import { Badge } from '@api-starter-kit/ui/badge'
import { Button } from '@api-starter-kit/ui/button'
import { Card, CardContent, CardFooter, CardHeader, CardTitle } from '@api-starter-kit/ui/card'
import FormDialogContent from '@api-starter-kit/ui/common/FormDialogContent.vue'
import FormDialogFooter from '@api-starter-kit/ui/common/FormDialogFooter.vue'
import SegmentedCodeInput from '@api-starter-kit/ui/common/SegmentedCodeInput.vue'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@api-starter-kit/ui/dialog'
import { FormControl, FormField, FormItem, FormLabel, FormMessage } from '@api-starter-kit/ui/form'
import { Input } from '@api-starter-kit/ui/input'
import { Label } from '@api-starter-kit/ui/label'
import { useCopyText } from '@api-starter-kit/ui/lib/clipboard'
import { firstFormError } from '@api-starter-kit/ui/lib/form-validation'
import { formatDateValue } from '@api-starter-kit/ui/lib/format'
import { cn } from '@api-starter-kit/ui/lib/utils'
import { Separator } from '@api-starter-kit/ui/separator'
import { BrainCircuit, Copy, MessageSquare, ShieldCheck, UserRound } from '@lucide/vue'
import { toTypedSchema } from '@vee-validate/zod'
import { useForm } from 'vee-validate'
import { toast } from 'vue-sonner'
import { z } from 'zod'

import DescriptionActionRow from '@/components/common/DescriptionActionRow.vue'
import DingtalkIcon from '@/components/common/DingtalkIcon.vue'
import FeishuIcon from '@/components/common/FeishuIcon.vue'
import SettingsSectionNavigation from '@/components/common/SettingsSectionNavigation.vue'
import WecomIcon from '@/components/common/WecomIcon.vue'
import AiUserMemoriesCard from '@/components/profile/AiUserMemoriesCard.vue'
import SettingsPageTemplate from '@/components/templates/SettingsPageTemplate.vue'
import { sendEmailVerification } from '@/features/mail/api'

const auth = useAuthStore()
const { copy: copyText } = useCopyText()
const router = useRouter()
const route = useRoute()
const { t, locale } = useI18n()

type ProfileSection = 'basic' | 'security' | 'channels' | 'memory'
const activeSection = ref<ProfileSection>('basic')
const profileSections = computed(() => [
  { value: 'basic' as const, label: t('profile.basic_info'), icon: UserRound },
  { value: 'security' as const, label: t('profile.security'), icon: ShieldCheck },
  { value: 'channels' as const, label: t('profile.channel_binding.title'), icon: MessageSquare },
  { value: 'memory' as const, label: t('profile.ai_memory.title'), icon: BrainCircuit },
])
const userInitials = computed(() => {
  const source = auth.user?.fullName?.trim() || auth.user?.email?.trim() || 'U'
  const parts = source.split(/\s+/)
  if (parts.length >= 2) return `${parts[0]!.charAt(0)}${parts[1]!.charAt(0)}`.toUpperCase()
  return source.slice(0, 2).toUpperCase()
})
const boundChannelCount = computed(
  () => [isWecomBound.value, isFeishuBound.value, isDingtalkBound.value].filter(Boolean).length
)

const isLoading = ref(false)
const disablePassword = ref('')
const showEnableDialog = ref(false)
const showDisableDialog = ref(false)
const qrCodeUrl = ref('')
const secret = ref('')
const enableCode = ref('')
const recoveryCodes = ref<string[]>([])
const showRecoveryCodes = ref(false)
const isLinkingGithub = ref(false)
const isGithubLinked = ref(false)
const isSendingVerification = ref(false)
const isEmailVerified = computed(() =>
  Boolean((auth.user as { emailVerifiedAt?: string | null } | null)?.emailVerifiedAt)
)

async function handleSendVerification() {
  isSendingVerification.value = true
  try {
    await sendEmailVerification(auth.token)
    toast.success('验证邮件已发送，请前往邮箱查收')
  } catch (error) {
    toast.error(error instanceof Error ? error.message : '发送验证邮件失败')
  } finally {
    isSendingVerification.value = false
  }
}
const showUnlinkGithubDialog = ref(false)
const unlinkGithubPassword = ref('')
const isBindingChannel = ref(false)
const showBindChannelDialog = ref(false)
const bindChannel = ref<'wecom' | 'feishu' | 'dingtalk'>('wecom')
const showUnbindChannelDialog = ref(false)
const unbindChannelPassword = ref('')
const unbindChannel = ref<'wecom' | 'feishu' | 'dingtalk'>('wecom')

const channelBindingSchema = computed(() =>
  toTypedSchema(
    z.object({
      code: z
        .string()
        .trim()
        .regex(/^[A-Z0-9]{8}$/, t('profile.channel_binding.validation')),
    })
  )
)
const channelBindingForm = useForm({
  validationSchema: channelBindingSchema,
  initialValues: { code: '' },
})

const displayName = computed(() => auth.user?.fullName || auth.user?.email || t('profile.no_name'))
const boundChannelIdentities = computed(() => auth.user?.channelIdentities ?? [])
const isWecomBound = computed(() =>
  boundChannelIdentities.value.some((identity) => identity.channel === 'wecom')
)
const isFeishuBound = computed(() =>
  boundChannelIdentities.value.some((identity) => identity.channel === 'feishu')
)
const isDingtalkBound = computed(() =>
  boundChannelIdentities.value.some((identity) => identity.channel === 'dingtalk')
)
const channelBindingCopy = computed(() => {
  const channel = bindChannel.value
  return {
    bindTitle: t(`profile.channel_binding.${channel}_bind_title`),
    bindDescription: t(`profile.channel_binding.${channel}_bind_desc`),
    unbind: t(`profile.channel_binding.${channel}_unbind`),
    unbindTitle: t(`profile.channel_binding.${channel}_unbind_title`),
    unbindDescription: t(`profile.channel_binding.${channel}_unbind_desc`),
    unbound: t(`profile.channel_binding.${channel}_unbound`),
    unbindFailed: t(`profile.channel_binding.${channel}_unbind_failed`),
  }
})
const passwordBaseDate = computed(() => auth.user?.passwordChangedAt || auth.user?.createdAt)
const passwordExpiresAt = computed(() =>
  passwordBaseDate.value
    ? new Date(
        new Date(passwordBaseDate.value).getTime() + PASSWORD_EXPIRY_DAYS * 24 * 60 * 60 * 1000
      )
    : null
)
const passwordDaysLeft = computed(() =>
  passwordDaysRemaining(auth.user?.passwordChangedAt, auth.user?.createdAt)
)

function formatDate(value?: string | Date | null) {
  if (!value) {
    return '-'
  }
  return formatDateValue(value instanceof Date ? value.toISOString() : value, 'datetime', '-', {
    locale: locale.value,
  })
}

async function copyEmail() {
  if (!auth.user?.email) {
    return
  }

  try {
    await copyText(auth.user.email)
    toast.success(t('profile.toast.email_copied'))
  } catch {
    toast.error(t('profile.toast.email_copy_failed'))
  }
}

async function startEnable2FA() {
  isLoading.value = true
  try {
    const payload = await generate2fa(auth.token)
    qrCodeUrl.value = payload.qrCode
    secret.value = payload.secret
    enableCode.value = ''
    showEnableDialog.value = true
  } catch (error) {
    toast.error(error instanceof Error ? error.message : t('profile.toast.gen_secret_failed'))
  } finally {
    isLoading.value = false
  }
}

async function confirmEnable2FA() {
  if (!enableCode.value) {
    toast.error(t('profile.toast.enter_code'))
    return
  }

  isLoading.value = true
  try {
    const payload = await enable2fa(auth.token, secret.value, enableCode.value)
    auth.user = payload.user
    recoveryCodes.value = payload.recoveryCodes
    showEnableDialog.value = false
    showRecoveryCodes.value = true
    toast.success(t('profile.toast.2fa_enabled'))
  } catch (error) {
    toast.error(error instanceof Error ? error.message : t('profile.toast.invalid_code'))
  } finally {
    isLoading.value = false
  }
}

function handleDisableClick() {
  showDisableDialog.value = true
}

async function confirmDisable2FA() {
  if (!disablePassword.value) {
    toast.error(t('profile.toast.enter_password'))
    return
  }

  isLoading.value = true
  try {
    auth.user = await disable2fa(auth.token, disablePassword.value)
    showDisableDialog.value = false
    disablePassword.value = ''
    toast.success(t('profile.toast.2fa_disabled'))
  } catch (error) {
    toast.error(error instanceof Error ? error.message : t('profile.toast.incorrect_password'))
  } finally {
    isLoading.value = false
  }
}

async function linkGithub() {
  isLinkingGithub.value = true
  try {
    window.location.assign(await beginGithubLink(auth.token))
  } catch (error) {
    toast.error(error instanceof Error ? error.message : t('profile.github_link_failed'))
    isLinkingGithub.value = false
  }
}

function handleUnlinkGithubClick() {
  unlinkGithubPassword.value = ''
  showUnlinkGithubDialog.value = true
}

async function confirmUnlinkGithub() {
  if (!unlinkGithubPassword.value) {
    toast.error(t('profile.toast.enter_password'))
    return
  }

  isLoading.value = true
  try {
    const profile = await unlinkGithub(auth.token, unlinkGithubPassword.value)
    auth.user = profile
    isGithubLinked.value = false
    unlinkGithubPassword.value = ''
    showUnlinkGithubDialog.value = false
    toast.success(t('profile.github_unlinked'))
  } catch (error) {
    toast.error(error instanceof Error ? error.message : t('profile.github_unlink_failed'))
  } finally {
    isLoading.value = false
  }
}

function handleUnbindChannelClick(channel: 'wecom' | 'feishu' | 'dingtalk') {
  bindChannel.value = channel
  unbindChannel.value = channel
  unbindChannelPassword.value = ''
  showUnbindChannelDialog.value = true
}

function handleBindChannelClick(channel: 'wecom' | 'feishu' | 'dingtalk') {
  bindChannel.value = channel
  channelBindingForm.resetForm()
  showBindChannelDialog.value = true
}

async function confirmUnbindChannel() {
  if (!unbindChannelPassword.value) {
    toast.error(t('profile.toast.enter_password'))
    return
  }

  isLoading.value = true
  try {
    if (unbindChannel.value === 'wecom') {
      await unbindWecomChannelIdentity(auth.token, unbindChannelPassword.value)
    } else if (unbindChannel.value === 'feishu') {
      await unbindFeishuChannelIdentity(auth.token, unbindChannelPassword.value)
    } else {
      await unbindDingtalkChannelIdentity(auth.token, unbindChannelPassword.value)
    }
    if (auth.user) {
      auth.user = {
        ...auth.user,
        channelIdentities: (auth.user.channelIdentities ?? []).filter(
          (identity) => identity.channel !== unbindChannel.value
        ),
      }
    }
    unbindChannelPassword.value = ''
    showUnbindChannelDialog.value = false
    toast.success(channelBindingCopy.value.unbound)
  } catch (error) {
    toast.error(error instanceof Error ? error.message : channelBindingCopy.value.unbindFailed)
  } finally {
    isLoading.value = false
  }
}

const submitChannelBinding = channelBindingForm.handleSubmit(
  async ({ code }) => {
    isBindingChannel.value = true
    try {
      const binding = await bindChannelIdentity(auth.token, code)
      if (auth.user) {
        auth.user = {
          ...auth.user,
          channelIdentities: [
            ...(auth.user.channelIdentities ?? []).filter(
              (identity) => identity.channel !== binding.channel
            ),
            { channel: binding.channel, boundAt: new Date().toISOString() },
          ],
        }
      }
      channelBindingForm.resetForm()
      showBindChannelDialog.value = false
      toast.success(t('profile.channel_binding.success'))
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t('profile.channel_binding.failed'))
    } finally {
      isBindingChannel.value = false
    }
  },
  ({ errors }) => {
    toast.error(firstFormError(errors, t('common.form_check_errors')))
  }
)

onMounted(async () => {
  const profile = await auth.fetchProfile()
  isGithubLinked.value = Boolean(profile?.githubLinked)
  if (route.query.github_linked === '1') {
    toast.success(t('profile.github_linked'))
    await router.replace({ query: {} })
  }
})
</script>

<template>
  <SettingsPageTemplate
    :title="t('profile.title')"
    :description="t('profile.desc')"
    navigation-width="9rem"
  >
    <template #navigation>
      <SettingsSectionNavigation
        v-model="activeSection"
        :items="profileSections"
        :label="t('profile.title')"
      />
    </template>

    <div class="@container min-h-0 flex-1 overflow-y-auto pr-1 pb-1">
      <!-- 基本信息 -->
      <div v-show="activeSection === 'basic'" class="space-y-6">
        <div
          class="flex flex-col gap-5 rounded-xl border bg-gradient-to-br from-primary/[0.06] via-background to-muted/40 p-6 sm:flex-row sm:items-center sm:justify-between"
        >
          <div class="flex min-w-0 items-center gap-4">
            <div
              class="grid size-16 shrink-0 place-items-center rounded-full border-2 border-background bg-primary text-lg font-semibold text-primary-foreground shadow-sm"
            >
              {{ userInitials }}
            </div>
            <div class="min-w-0 space-y-1">
              <div class="flex flex-wrap items-center gap-2">
                <h2 class="truncate text-xl font-semibold tracking-tight">{{ displayName }}</h2>
                <Badge v-for="role in auth.user?.roles ?? []" :key="role.id" variant="secondary">
                  {{ role.name }}
                </Badge>
              </div>
              <div class="flex min-w-0 items-center gap-1.5 text-sm text-muted-foreground">
                <span class="truncate">{{ auth.user?.email || '-' }}</span>
                <Button
                  v-if="auth.user?.email"
                  variant="ghost"
                  size="icon"
                  class="size-7 shrink-0"
                  :aria-label="t('profile.copy_email')"
                  :title="t('profile.copy_email')"
                  @click="copyEmail"
                >
                  <Copy class="size-3.5" />
                </Button>
              </div>
            </div>
          </div>

          <div class="flex flex-wrap items-center gap-4 text-xs sm:justify-end">
            <span
              class="inline-flex items-center gap-1.5"
              :class="
                auth.user?.twoFactorEnabled
                  ? 'text-emerald-700 dark:text-emerald-400'
                  : 'text-muted-foreground'
              "
            >
              <span class="size-1.5 rounded-full bg-current" />
              {{
                auth.user?.twoFactorEnabled
                  ? t('profile.two_factor_enabled')
                  : t('profile.two_factor_disabled')
              }}
            </span>
            <span
              class="inline-flex items-center gap-1.5"
              :class="
                isGithubLinked ? 'text-emerald-700 dark:text-emerald-400' : 'text-muted-foreground'
              "
            >
              <span class="size-1.5 rounded-full bg-current" />
              GitHub {{ isGithubLinked ? '已绑定' : '未绑定' }}
            </span>
            <span
              class="inline-flex items-center gap-1.5"
              :class="
                boundChannelCount > 0
                  ? 'text-emerald-700 dark:text-emerald-400'
                  : 'text-muted-foreground'
              "
            >
              <span class="size-1.5 rounded-full bg-current" />
              IM {{ boundChannelCount }} / 3
            </span>
          </div>
        </div>

        <div class="space-y-1">
          <h3 class="text-sm font-semibold">{{ t('profile.basic_info') }}</h3>
          <p class="text-sm text-muted-foreground">{{ t('profile.basic_desc') }}</p>
        </div>

        <dl class="divide-y border-y text-sm">
          <div class="grid gap-1 py-4 sm:grid-cols-3 sm:gap-4">
            <dt class="font-medium text-muted-foreground">{{ t('profile.account_id') }}</dt>
            <dd class="font-mono sm:col-span-2">{{ auth.user?.id ?? '-' }}</dd>
          </div>
          <div class="grid gap-1 py-4 sm:grid-cols-3 sm:gap-4">
            <dt class="font-medium text-muted-foreground">{{ t('profile.full_name') }}</dt>
            <dd class="break-words sm:col-span-2">{{ displayName }}</dd>
          </div>
          <div class="grid gap-1 py-4 sm:grid-cols-3 sm:gap-4">
            <dt class="font-medium text-muted-foreground">{{ t('profile.email') }}</dt>
            <dd class="truncate sm:col-span-2">{{ auth.user?.email || '-' }}</dd>
          </div>
          <div class="grid gap-1 py-4 sm:grid-cols-3 sm:gap-4">
            <dt class="font-medium text-muted-foreground">{{ t('profile.roles') }}</dt>
            <dd class="flex flex-wrap gap-2 sm:col-span-2">
              <Badge v-for="role in auth.user?.roles ?? []" :key="role.id" variant="outline">
                {{ role.name }}
              </Badge>
              <span v-if="!auth.user?.roles.length">-</span>
            </dd>
          </div>
          <div class="grid gap-1 py-4 sm:grid-cols-3 sm:gap-4">
            <dt class="font-medium text-muted-foreground">{{ t('profile.created_at') }}</dt>
            <dd class="sm:col-span-2">{{ formatDate(auth.user?.createdAt) }}</dd>
          </div>
          <div class="grid gap-1 py-4 sm:grid-cols-3 sm:gap-4">
            <dt class="font-medium text-muted-foreground">{{ t('profile.updated_at') }}</dt>
            <dd class="sm:col-span-2">{{ formatDate(auth.user?.updatedAt) }}</dd>
          </div>
        </dl>
      </div>

      <!-- 安全设置 -->
      <div v-show="activeSection === 'security'" class="space-y-6">
        <div class="space-y-1">
          <h3 class="text-base font-semibold">{{ t('profile.security_title') }}</h3>
          <p class="text-sm text-muted-foreground">{{ t('profile.security_desc') }}</p>
        </div>

        <div class="space-y-5 border-t pt-6">
          <DescriptionActionRow
            :title="t('profile.password_title')"
            :description="t('profile.password_hint')"
          >
            <template #action>
              <Button variant="outline" @click="router.push('/change-password')">
                {{ t('profile.change_password') }}
              </Button>
            </template>
          </DescriptionActionRow>

          <div class="space-y-2 rounded-lg bg-muted/40 px-4 py-3.5 text-sm">
            <div class="flex flex-wrap items-center justify-between gap-2">
              <span class="font-medium">{{ t('profile.password_expiry_title') }}</span>
              <span
                :class="
                  cn(
                    'font-semibold tabular-nums',
                    passwordDaysLeft < 14
                      ? 'text-destructive'
                      : 'text-emerald-700 dark:text-emerald-400'
                  )
                "
              >
                {{ t('profile.password_days_left', { days: passwordDaysLeft }) }}
              </span>
            </div>
            <div class="h-1.5 w-full overflow-hidden rounded-full bg-border/70">
              <div
                class="h-full rounded-full transition-all"
                :class="passwordDaysLeft < 14 ? 'bg-destructive' : 'bg-emerald-600'"
                :style="{
                  width: `${Math.min(100, Math.max(4, (passwordDaysLeft / PASSWORD_EXPIRY_DAYS) * 100))}%`,
                }"
              />
            </div>
            <div class="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
              <span>{{
                t('profile.password_last_changed', { date: formatDate(passwordBaseDate) })
              }}</span>
              <span>{{
                t('profile.password_expires_at', { date: formatDate(passwordExpiresAt) })
              }}</span>
            </div>
          </div>

          <Separator />

          <DescriptionActionRow
            :title="t('profile.two_factor_title')"
            :description="t('profile.two_factor_hint')"
          >
            <template #action>
              <Button
                v-if="!auth.user?.twoFactorEnabled"
                :disabled="isLoading"
                @click="startEnable2FA"
              >
                {{ t('profile.two_factor_enable') }}
              </Button>
              <Button
                v-else
                variant="destructive"
                :disabled="isLoading"
                @click="handleDisableClick"
              >
                {{ t('profile.disable_2fa') }}
              </Button>
            </template>
          </DescriptionActionRow>

          <Separator />

          <DescriptionActionRow
            :title="t('profile.github_title')"
            :description="t('profile.github_hint')"
          >
            <template #action>
              <Button v-if="!isGithubLinked" :disabled="isLinkingGithub" @click="linkGithub">
                {{ isLinkingGithub ? t('profile.github_linking') : t('profile.github_link') }}
              </Button>
              <Button
                v-else
                variant="destructive"
                :disabled="isLoading"
                @click="handleUnlinkGithubClick"
              >
                {{ t('profile.github_unlink') }}
              </Button>
            </template>
          </DescriptionActionRow>

          <Separator />

          <DescriptionActionRow
            title="邮箱验证"
            :description="
              isEmailVerified
                ? '您的邮箱已完成验证。'
                : '验证您的邮箱地址，以便用于安全通知和账号恢复。'
            "
          >
            <template #action>
              <Badge
                v-if="isEmailVerified"
                variant="secondary"
                class="text-emerald-700 dark:text-emerald-400"
              >
                已验证
              </Badge>
              <Button
                v-else
                variant="outline"
                :disabled="isSendingVerification"
                @click="handleSendVerification"
              >
                {{ isSendingVerification ? '发送中...' : '发送验证邮件' }}
              </Button>
            </template>
          </DescriptionActionRow>
        </div>
      </div>

      <!-- IM 渠道 -->
      <div v-show="activeSection === 'channels'" class="space-y-6">
        <div class="space-y-1">
          <h3 class="text-base font-semibold">{{ t('profile.channel_binding.title') }}</h3>
          <p class="text-sm text-muted-foreground">{{ t('profile.channel_binding.hint') }}</p>
        </div>

        <div class="grid auto-rows-fr gap-4 @2xl:grid-cols-3">
          <Card class="min-w-0 gap-5 py-5 shadow-none">
            <CardHeader class="flex flex-wrap items-center justify-between gap-2 px-5">
              <div class="flex items-center gap-3">
                <span class="grid size-9 place-items-center rounded-lg bg-muted">
                  <WecomIcon />
                </span>
                <CardTitle class="font-sans text-base font-semibold">
                  {{ t('profile.channel_binding.wecom_title') }}
                </CardTitle>
              </div>
              <span
                class="inline-flex items-center gap-1.5 text-xs"
                :class="
                  isWecomBound ? 'text-emerald-700 dark:text-emerald-400' : 'text-muted-foreground'
                "
              >
                <span class="size-1.5 rounded-full bg-current" />
                {{ isWecomBound ? '已绑定' : '未绑定' }}
              </span>
            </CardHeader>
            <CardContent class="flex-1 px-5">
              <p class="text-sm text-muted-foreground">
                {{ t('profile.channel_binding.wecom_hint') }}
              </p>
            </CardContent>
            <CardFooter class="justify-end border-t px-5 pt-4">
              <Button
                v-if="isWecomBound"
                size="sm"
                variant="destructive"
                :disabled="isLoading"
                @click="handleUnbindChannelClick('wecom')"
                >{{ t('profile.channel_binding.unbind') }}</Button
              >
              <Button v-else size="sm" type="button" @click="handleBindChannelClick('wecom')">{{
                t('profile.channel_binding.submit')
              }}</Button>
            </CardFooter>
          </Card>

          <Card class="min-w-0 gap-5 py-5 shadow-none">
            <CardHeader class="flex flex-wrap items-center justify-between gap-2 px-5">
              <div class="flex items-center gap-3">
                <span class="grid size-9 place-items-center rounded-lg bg-muted">
                  <FeishuIcon />
                </span>
                <CardTitle class="font-sans text-base font-semibold">
                  {{ t('profile.channel_binding.feishu_title') }}
                </CardTitle>
              </div>
              <span
                class="inline-flex items-center gap-1.5 text-xs"
                :class="
                  isFeishuBound ? 'text-emerald-700 dark:text-emerald-400' : 'text-muted-foreground'
                "
              >
                <span class="size-1.5 rounded-full bg-current" />
                {{ isFeishuBound ? '已绑定' : '未绑定' }}
              </span>
            </CardHeader>
            <CardContent class="flex-1 px-5">
              <p class="text-sm text-muted-foreground">
                {{ t('profile.channel_binding.feishu_hint') }}
              </p>
            </CardContent>
            <CardFooter class="justify-end border-t px-5 pt-4">
              <Button
                v-if="isFeishuBound"
                size="sm"
                variant="destructive"
                :disabled="isLoading"
                @click="handleUnbindChannelClick('feishu')"
                >{{ t('profile.channel_binding.unbind') }}</Button
              >
              <Button v-else size="sm" type="button" @click="handleBindChannelClick('feishu')">{{
                t('profile.channel_binding.submit')
              }}</Button>
            </CardFooter>
          </Card>

          <Card class="min-w-0 gap-5 py-5 shadow-none">
            <CardHeader class="flex flex-wrap items-center justify-between gap-2 px-5">
              <div class="flex items-center gap-3">
                <span class="grid size-9 place-items-center rounded-lg bg-muted">
                  <DingtalkIcon />
                </span>
                <CardTitle class="font-sans text-base font-semibold">
                  {{ t('profile.channel_binding.dingtalk_title') }}
                </CardTitle>
              </div>
              <span
                class="inline-flex items-center gap-1.5 text-xs"
                :class="
                  isDingtalkBound
                    ? 'text-emerald-700 dark:text-emerald-400'
                    : 'text-muted-foreground'
                "
              >
                <span class="size-1.5 rounded-full bg-current" />
                {{ isDingtalkBound ? '已绑定' : '未绑定' }}
              </span>
            </CardHeader>
            <CardContent class="flex-1 px-5">
              <p class="text-sm text-muted-foreground">
                {{ t('profile.channel_binding.dingtalk_hint') }}
              </p>
            </CardContent>
            <CardFooter class="justify-end border-t px-5 pt-4">
              <Button
                v-if="isDingtalkBound"
                size="sm"
                variant="destructive"
                :disabled="isLoading"
                @click="handleUnbindChannelClick('dingtalk')"
                >{{ t('profile.channel_binding.unbind') }}</Button
              >
              <Button v-else size="sm" type="button" @click="handleBindChannelClick('dingtalk')">{{
                t('profile.channel_binding.submit')
              }}</Button>
            </CardFooter>
          </Card>
        </div>
      </div>

      <!-- AI 长期记忆 -->
      <div v-show="activeSection === 'memory'">
        <AiUserMemoriesCard />
      </div>
    </div>

    <Dialog v-model:open="showBindChannelDialog">
      <FormDialogContent
        :title="channelBindingCopy.bindTitle"
        :description="channelBindingCopy.bindDescription"
        class="sm:max-w-106.25"
      >
        <form class="flex min-h-0 flex-1 flex-col" @submit="submitChannelBinding">
          <div class="min-h-0 min-w-0 flex-1 overflow-x-hidden overflow-y-auto px-6 pt-4 pb-6">
            <FormField v-slot="{ value, handleChange }" name="code" :validate-on-blur="false">
              <FormItem class="items-center">
                <FormLabel class="sr-only">{{ t('profile.channel_binding.code_label') }}</FormLabel>
                <FormControl>
                  <div class="flex justify-center">
                    <SegmentedCodeInput
                      autocomplete="one-time-code"
                      :model-value="value"
                      :maxlength="8"
                      @update:model-value="(nextValue) => handleChange(nextValue.toUpperCase())"
                    />
                  </div>
                </FormControl>
                <FormMessage />
              </FormItem>
            </FormField>
          </div>
          <FormDialogFooter class="shrink-0 justify-end">
            <Button type="button" variant="outline" @click="showBindChannelDialog = false">
              {{ t('common.cancel') }}
            </Button>
            <Button type="submit" :disabled="isBindingChannel">
              {{
                isBindingChannel
                  ? t('profile.channel_binding.binding')
                  : t('profile.channel_binding.submit')
              }}
            </Button>
          </FormDialogFooter>
        </form>
      </FormDialogContent>
    </Dialog>

    <Dialog v-model:open="showUnbindChannelDialog">
      <FormDialogContent
        :title="channelBindingCopy.unbindTitle"
        :description="channelBindingCopy.unbindDescription"
        class="sm:max-w-106.25"
      >
        <div class="grid gap-2 p-6 pt-4">
          <Label for="unbind-channel-password">{{ t('profile.current_password') }}</Label>
          <Input
            id="unbind-channel-password"
            v-model="unbindChannelPassword"
            type="password"
            autocomplete="current-password"
            :placeholder="t('profile.current_password_placeholder')"
          />
        </div>
        <FormDialogFooter class="justify-end">
          <Button variant="outline" @click="showUnbindChannelDialog = false">
            {{ t('common.cancel') }}
          </Button>
          <Button variant="destructive" :disabled="isLoading" @click="confirmUnbindChannel">
            {{ channelBindingCopy.unbind }}
          </Button>
        </FormDialogFooter>
      </FormDialogContent>
    </Dialog>

    <Dialog v-model:open="showUnlinkGithubDialog">
      <FormDialogContent
        :title="t('profile.github_unlink_title')"
        :description="t('profile.github_unlink_desc')"
        class="sm:max-w-106.25"
      >
        <div class="grid gap-2 p-6 pt-4">
          <Label for="unlink-github-password">{{ t('profile.current_password') }}</Label>
          <Input
            id="unlink-github-password"
            v-model="unlinkGithubPassword"
            type="password"
            :placeholder="t('profile.current_password_placeholder')"
          />
        </div>
        <FormDialogFooter class="justify-end">
          <Button variant="outline" @click="showUnlinkGithubDialog = false">
            {{ t('common.cancel') }}
          </Button>
          <Button variant="destructive" :disabled="isLoading" @click="confirmUnlinkGithub">
            {{ t('profile.github_unlink') }}
          </Button>
        </FormDialogFooter>
      </FormDialogContent>
    </Dialog>

    <Dialog v-model:open="showDisableDialog">
      <FormDialogContent
        :title="t('profile.disable_2fa_title')"
        :description="t('profile.two_factor_confirm_desc')"
        class="sm:max-w-106.25"
      >
        <div class="grid gap-2 p-6 pt-4">
          <Label for="disable-password">{{ t('profile.current_password') }}</Label>
          <Input
            id="disable-password"
            v-model="disablePassword"
            type="password"
            :placeholder="t('profile.current_password_placeholder')"
          />
        </div>
        <FormDialogFooter class="justify-end">
          <Button variant="outline" @click="showDisableDialog = false">
            {{ t('common.cancel') }}
          </Button>
          <Button variant="destructive" :disabled="isLoading" @click="confirmDisable2FA">
            {{ t('profile.disable_2fa') }}
          </Button>
        </FormDialogFooter>
      </FormDialogContent>
    </Dialog>

    <Dialog v-model:open="showEnableDialog">
      <FormDialogContent
        :title="t('profile.enable_2fa_title')"
        :description="t('profile.dialog_enable_desc')"
        class="sm:max-w-106.25"
      >
        <form class="flex min-h-0 flex-1 flex-col" @submit.prevent="confirmEnable2FA">
          <div
            class="flex min-h-0 flex-1 flex-col items-center gap-4 overflow-y-auto px-6 pt-4 pb-6"
          >
            <div v-if="qrCodeUrl" class="rounded-sm bg-white p-2">
              <img :src="qrCodeUrl" alt="2FA QR Code" class="size-48" />
            </div>
            <div class="flex w-full max-w-xs flex-col items-center gap-2">
              <Label for="enable-code">{{ t('auth.2fa_code') }}</Label>
              <SegmentedCodeInput id="enable-code" v-model="enableCode" />
            </div>
          </div>
          <FormDialogFooter class="shrink-0 justify-end">
            <Button type="button" variant="outline" @click="showEnableDialog = false">
              {{ t('common.cancel') }}
            </Button>
            <Button type="submit" :disabled="isLoading">
              {{ t('profile.verify_enable') }}
            </Button>
          </FormDialogFooter>
        </form>
      </FormDialogContent>
    </Dialog>

    <Dialog v-model:open="showRecoveryCodes">
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{{ t('profile.recovery_codes') }}</DialogTitle>
          <DialogDescription class="text-destructive">
            {{ t('profile.recovery_desc') }}
          </DialogDescription>
        </DialogHeader>
        <div class="grid grid-cols-2 gap-4 py-4">
          <div
            v-for="code in recoveryCodes"
            :key="code"
            class="rounded-sm bg-muted p-2 text-center font-mono text-sm"
          >
            {{ code }}
          </div>
        </div>
        <DialogFooter>
          <Button @click="showRecoveryCodes = false">{{ t('profile.saved_codes') }}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  </SettingsPageTemplate>
</template>
