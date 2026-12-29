<script setup lang="ts">
import assistantLogo from '@api-starter-kit/ai-chat/assets/assistant-logo.svg'
import { ApiError, apiUrl } from '@api-starter-kit/api-client/api'
import { useAuthStore } from '@api-starter-kit/api-client/stores/auth'
import { useSettingsStore } from '@api-starter-kit/api-client/stores/settings'
import { Button } from '@api-starter-kit/ui/button'
import { Checkbox } from '@api-starter-kit/ui/checkbox'
import CardPageShell from '@api-starter-kit/ui/common/CardPageShell.vue'
import SegmentedCodeInput from '@api-starter-kit/ui/common/SegmentedCodeInput.vue'
import { Field, FieldGroup } from '@api-starter-kit/ui/field'
import { Input } from '@api-starter-kit/ui/input'
import { Separator } from '@api-starter-kit/ui/separator'
import { BookOpen, Eye, EyeOff, Server, ShieldCheck, UsersRound } from '@lucide/vue'
import { toast } from 'vue-sonner'

import TurnstileWidget from '@/components/common/TurnstileWidget.vue'

const router = useRouter()
const route = useRoute()
const auth = useAuthStore()
const settingsStore = useSettingsStore()
const { t } = useI18n()

const email = ref('')
const password = ref('')
const rememberCredentials = ref(false)
const passwordVisible = ref(false)
const isTwoFactorStep = ref(false)
const twoFactorCode = ref('')
const tempToken = ref('')
const pendingPasswordChange = ref(false)
const githubBindingCode = ref('')
const githubBindingPending = ref(false)
const turnstileToken = ref('')
const turnstileWidget = ref<InstanceType<typeof TurnstileWidget> | null>(null)
const turnstileSiteKey = import.meta.env.VITE_TURNSTILE_SITE_KEY ?? ''

const props = withDefaults(
  defineProps<{
    showConnectionLink?: boolean
    hideGithubLogin?: boolean
    compact?: boolean
    credentialStore?: {
      load: () => Promise<{ email: string; password: string } | null>
      save: (email: string, password: string) => Promise<void>
      clear: () => Promise<void>
    }
  }>(),
  {
    showConnectionLink: false,
    hideGithubLogin: false,
    compact: false,
  }
)

const loginCapabilities = [
  { icon: ShieldCheck, label: 'auth.capability_account_security' },
  { icon: UsersRound, label: 'auth.capability_access_audit' },
  { icon: BookOpen, label: 'auth.capability_knowledge_ai' },
] as const

function githubLoginUrl() {
  return apiUrl('/api/v1/auth/github')
}

function normalizeGithubCode(value: unknown) {
  return typeof value === 'string' ? value.split('?')[0] : null
}

async function completeGithubLogin() {
  const code = normalizeGithubCode(route.query.github_code)
  const pendingBinding = route.query.github_pending === '1'
  const pendingCode = pendingBinding ? null : normalizeGithubCode(route.query.github_pending)
  const exchangeCode = route.query.github_exchange === '1' ? undefined : (code ?? undefined)
  const githubLinked = route.query.github_linked === '1'
  const error = typeof route.query.github_error === 'string' ? route.query.github_error : null
  const redirect = typeof route.query.redirect === 'string' ? route.query.redirect : '/dashboard'
  if (githubLinked) {
    await router.replace({ name: 'profile', query: { github_linked: '1' } })
    return
  }
  if (pendingBinding || pendingCode) {
    githubBindingCode.value = pendingCode ?? ''
    githubBindingPending.value = true
    toast.info(t('auth.github_bind_prompt'))
    return
  }
  if (!exchangeCode && !error && route.query.github_exchange !== '1') {
    return
  }

  await router.replace({ name: 'login', query: redirect === '/dashboard' ? {} : { redirect } })
  if (error) {
    toast.error(
      error === 'E_GITHUB_OAUTH_ACCOUNT_NOT_LINKED'
        ? t('auth.github_not_bound')
        : t('auth.github_login_failed')
    )
    return
  }

  try {
    const result = await auth.exchangeGithubLogin(exchangeCode)
    if (result.kind === 'two_factor') {
      isTwoFactorStep.value = true
      tempToken.value = result.tempToken
      pendingPasswordChange.value = Boolean(result.requiresPasswordChange)
      toast.info(t('auth.enter_code'))
      return
    }
    toast.success(t('auth.login_success'))
    await router.push(redirect)
  } catch (cause) {
    toast.error(cause instanceof Error ? cause.message : t('auth.github_login_failed'))
  }
}

async function loadRememberedCredentials() {
  if (!props.credentialStore) return

  try {
    const saved = await props.credentialStore.load()
    if (saved && !email.value && !password.value) {
      email.value = saved.email
      password.value = saved.password
      rememberCredentials.value = true
    }
  } catch {
    toast.warning(t('auth.remember_credentials_read_failed'))
  }
}

async function syncRememberedCredentials(allowSave = true) {
  if (!props.credentialStore) return

  try {
    if (allowSave && rememberCredentials.value) {
      await props.credentialStore.save(email.value, password.value)
    } else {
      await props.credentialStore.clear()
    }
  } catch {
    toast.warning(t('auth.remember_credentials_save_failed'))
  }
}

onMounted(() => {
  void completeGithubLogin()
  void loadRememberedCredentials()
})

async function handleSubmit() {
  if (isTwoFactorStep.value) {
    if (!twoFactorCode.value) {
      toast.error(t('auth.enter_code'))
      return
    }

    try {
      await auth.verify2fa(tempToken.value, twoFactorCode.value)
      await syncRememberedCredentials(!pendingPasswordChange.value)
      toast.success(t('auth.login_success'))
      if (pendingPasswordChange.value) {
        toast.warning(t('auth.password_expired'))
        await router.push('/change-password?reason=expired')
        return
      }
      const redirect = (route.query.redirect as string) || '/dashboard'
      await router.push(redirect)
    } catch (cause) {
      toast.error(cause instanceof Error ? cause.message : t('auth.login_failed'))
    }
    return
  }

  if (githubBindingPending.value) {
    if (turnstileSiteKey && !turnstileToken.value) {
      toast.error(t('auth.complete_security_check'))
      return
    }
    try {
      const bindingCode =
        route.query.github_pending === '1'
          ? undefined
          : normalizeGithubCode(route.query.github_pending) || githubBindingCode.value || undefined
      const result = await auth.completeGithubLogin(
        bindingCode,
        email.value,
        password.value,
        turnstileToken.value || undefined
      )
      if (result.kind === 'two_factor') {
        isTwoFactorStep.value = true
        githubBindingPending.value = false
        tempToken.value = result.tempToken
        pendingPasswordChange.value = Boolean(result.requiresPasswordChange)
        toast.info(t('auth.enter_code'))
        return
      }
      githubBindingPending.value = false
      toast.success(t('auth.github_bound_login_success'))
      await router.push((route.query.redirect as string) || '/dashboard')
    } catch (cause) {
      toast.error(cause instanceof Error ? cause.message : t('auth.github_bind_failed'))
    }
    return
  }

  if (turnstileSiteKey && !turnstileToken.value) {
    toast.error(t('auth.complete_security_check'))
    return
  }

  try {
    const result = await auth.login({
      email: email.value,
      password: password.value,
      turnstileToken: turnstileToken.value || undefined,
    })

    if (result.kind === 'two_factor') {
      isTwoFactorStep.value = true
      tempToken.value = result.tempToken
      pendingPasswordChange.value = Boolean(result.requiresPasswordChange)
      toast.info(t('auth.enter_code'))
      return
    }

    toast.success(t('auth.login_success'))
    if (result.requiresPasswordChange) {
      await syncRememberedCredentials(false)
      toast.warning(t('auth.password_expired'))
      await router.push('/change-password?reason=expired')
      return
    }

    await syncRememberedCredentials()
    const redirect = (route.query.redirect as string) || '/dashboard'
    await router.push(redirect)
  } catch (cause) {
    turnstileWidget.value?.reset()
    if (cause instanceof ApiError) {
      if (cause.code === 'E_AUTH_ACCOUNT_DISABLED') {
        toast.error(t('auth.account_disabled'))
        return
      }
      if (cause.code === 'E_AUTH_ACCOUNT_LOCKED') {
        toast.error(t('auth.account_locked'))
        return
      }
      if (cause.code === 'E_AUTH_INVALID_CREDENTIALS') {
        toast.error(t('auth.invalid_credentials'))
        return
      }
      if (cause.status === 403) {
        toast.error(t('auth.security_check_failed'))
        return
      }
    }
    toast.error(cause instanceof Error ? cause.message : t('auth.login_failed'))
  }
}

function backToLogin() {
  isTwoFactorStep.value = false
  twoFactorCode.value = ''
  tempToken.value = ''
  pendingPasswordChange.value = false
  githubBindingCode.value = ''
  githubBindingPending.value = false
  turnstileToken.value = ''
  turnstileWidget.value?.reset()
  void router.replace({ name: 'login', query: {} })
}
</script>

<template>
  <CardPageShell
    :class="['starter-login', { 'starter-login--compact': props.compact }]"
    :title="t('auth.title')"
    :description="
      isTwoFactorStep
        ? t('auth.desc_2fa')
        : githubBindingPending
          ? t('auth.github_bind_desc')
          : undefined
    "
    :max-width-class="props.compact ? 'max-w-md' : 'max-w-sm lg:max-w-5xl'"
    card-class="starter-login__card"
    muted
  >
    <template #aside>
      <div class="starter-login__brand-content">
        <div class="starter-login__brand-lockup">
          <img class="starter-login__logo" :src="assistantLogo" alt="" aria-hidden="true" />
          <div>
            <p class="starter-login__brand-name">{{ settingsStore.platformName }}</p>
            <p class="starter-login__brand-tagline">{{ t('auth.brand_tagline') }}</p>
          </div>
        </div>
        <div class="starter-login__hero">
          <p class="starter-login__eyebrow">{{ t('auth.brand_eyebrow') }}</p>
          <h2 class="starter-login__hero-title">{{ t('auth.brand_headline') }}</h2>
          <p class="starter-login__hero-description">{{ t('auth.brand_description') }}</p>
        </div>
      </div>
    </template>

    <div class="starter-login__content">
      <form class="starter-login__form" @submit.prevent="handleSubmit">
        <FieldGroup v-if="!isTwoFactorStep" class="starter-login__fields">
          <Field>
            <Input
              id="email"
              v-model="email"
              class="starter-login__input"
              type="email"
              :placeholder="t('auth.email_placeholder')"
              :aria-label="t('auth.email')"
              autocomplete="email"
              required
              :disabled="auth.loading"
            />
          </Field>
          <Field>
            <div class="relative">
              <Input
                id="password"
                v-model="password"
                :type="passwordVisible ? 'text' : 'password'"
                class="starter-login__input pr-11"
                :placeholder="t('auth.password_placeholder')"
                :aria-label="t('auth.password')"
                autocomplete="current-password"
                required
                :disabled="auth.loading"
              />
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                class="absolute top-1/2 right-2 -translate-y-1/2 text-muted-foreground"
                :aria-label="passwordVisible ? t('auth.hide_password') : t('auth.show_password')"
                :title="passwordVisible ? t('auth.hide_password') : t('auth.show_password')"
                :disabled="auth.loading"
                @click="passwordVisible = !passwordVisible"
              >
                <EyeOff v-if="passwordVisible" class="size-4" />
                <Eye v-else class="size-4" />
              </Button>
            </div>
            <div class="flex justify-end">
              <router-link
                to="/forgot-password"
                class="text-xs text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
              >
                忘记密码？
              </router-link>
            </div>
          </Field>
          <Field v-if="turnstileSiteKey" class="w-full min-w-0">
            <TurnstileWidget
              ref="turnstileWidget"
              :site-key="turnstileSiteKey"
              @token="turnstileToken = $event"
              @expired="turnstileToken = ''"
              @error="turnstileToken = ''"
            />
          </Field>
        </FieldGroup>

        <FieldGroup v-else class="starter-login__fields">
          <Field class="flex flex-col items-center justify-center space-y-2 text-center *:w-auto">
            <SegmentedCodeInput
              id="code"
              v-model="twoFactorCode"
              :aria-label="t('auth.2fa_code')"
            />
          </Field>
        </FieldGroup>

        <label
          v-if="props.credentialStore && !isTwoFactorStep && !githubBindingPending"
          class="mt-3 flex cursor-pointer items-start gap-2.5 text-sm"
        >
          <Checkbox
            :model-value="rememberCredentials"
            :disabled="auth.loading"
            @update:model-value="rememberCredentials = Boolean($event)"
          />
          <span class="grid gap-1">
            <span>{{ t('auth.remember_credentials') }}</span>
            <span class="text-xs text-muted-foreground">{{
              t('auth.remember_credentials_hint')
            }}</span>
          </span>
        </label>

        <Button
          type="submit"
          class="starter-login__submit w-full"
          :disabled="auth.loading || Boolean(turnstileSiteKey && !turnstileToken)"
        >
          {{
            auth.loading
              ? t('auth.logging_in')
              : isTwoFactorStep
                ? t('auth.verify')
                : githubBindingPending
                  ? t('auth.github_bind_login')
                  : t('auth.login')
          }}
        </Button>

        <template v-if="!props.hideGithubLogin && !isTwoFactorStep && !githubBindingPending">
          <div class="starter-login__oauth-divider">
            <Separator />
            <span>{{ t('auth.or_continue_with') }}</span>
            <Separator />
          </div>
          <Button
            as-child
            type="button"
            variant="outline"
            class="starter-login__github-button w-full"
            :disabled="auth.loading"
          >
            <a :href="githubLoginUrl()">
              <svg
                aria-hidden="true"
                class="size-4 fill-current"
                viewBox="0 0 24 24"
                xmlns="http://www.w3.org/2000/svg"
              >
                <path
                  d="M12 .3a12 12 0 0 0-3.8 23.4c.6.1.8-.3.8-.6v-2.2c-3.3.7-4-1.4-4-1.4-.5-1.4-1.3-1.8-1.3-1.8-1.1-.7.1-.7.1-.7 1.2.1 1.8 1.2 1.8 1.2 1.1 1.8 2.8 1.3 3.5 1 .1-.8.4-1.3.8-1.6-2.6-.3-5.3-1.3-5.3-5.8 0-1.3.5-2.3 1.2-3.1-.1-.3-.5-1.5.1-3.1 0 0 1-.3 3.2 1.2a11 11 0 0 1 5.8 0c2.2-1.5 3.2-1.2 3.2-1.2.6 1.6.2 2.8.1 3.1.8.8 1.2 1.8 1.2 3.1 0 4.5-2.7 5.5-5.3 5.8.4.4.8 1.1.8 2.2v3.3c0 .3.2.7.8.6A12 12 0 0 0 12 .3Z"
                />
              </svg>
              {{ t('auth.continue_with_github') }}
            </a>
          </Button>
        </template>

        <div v-if="isTwoFactorStep" class="starter-login__back-link">
          <Button type="button" variant="link" size="sm" @click="backToLogin">
            {{ t('auth.back_to_login') }}
          </Button>
        </div>

        <div v-if="props.showConnectionLink" class="starter-login__connection-link">
          <Button as-child type="button" variant="link" size="sm">
            <RouterLink :to="{ name: 'connection' }">
              <Server class="size-4" aria-hidden="true" />
              {{ t('assistant_connection.change_connection') }}
            </RouterLink>
          </Button>
        </div>
      </form>
      <footer class="starter-login__capabilities">
        <Separator class="starter-login__capabilities-rule" />
        <p class="starter-login__capabilities-title">{{ t('auth.capabilities_title') }}</p>
        <ul class="starter-login__capability-list">
          <li v-for="capability in loginCapabilities" :key="capability.label">
            <span class="starter-login__capability-icon">
              <component :is="capability.icon" class="size-4" aria-hidden="true" />
            </span>
            <span class="starter-login__capability-label">{{ t(capability.label) }}</span>
          </li>
        </ul>
      </footer>
    </div>
  </CardPageShell>
</template>
