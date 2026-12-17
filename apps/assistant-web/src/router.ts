import { isPasswordExpired } from '@/lib/password'
import { useAuthStore } from '@/stores/auth'

import { initializeAssistantEmbed } from '@assistant/lib/embed'
import {
  getAssistantApiBaseUrl,
  hasConfiguredAssistantServer,
  isAssistantConnectionRuntime,
  isDesktopRuntime,
  isExtensionRuntime,
} from '@assistant/lib/runtime'
import { createRouter, createWebHashHistory, createWebHistory } from 'vue-router'

async function invokeTauri<T>(cmd: string, args: Record<string, unknown>) {
  const { invoke } = await import('@tauri-apps/api/core')
  return invoke<T>(cmd, args)
}

const credentialStore = isDesktopRuntime()
  ? {
      async load() {
        const origin = getAssistantApiBaseUrl()
        return origin
          ? invokeTauri<{ email: string; password: string } | null>('load_remembered_login', {
              origin,
            })
          : null
      },
      async save(email: string, password: string) {
        const origin = getAssistantApiBaseUrl()
        if (!origin) throw new Error('No assistant server configured')
        await invokeTauri('save_remembered_login', { origin, email, password })
      },
      async clear() {
        const origin = getAssistantApiBaseUrl()
        if (origin) await invokeTauri('clear_remembered_login', { origin })
      },
    }
  : undefined

const router = createRouter({
  history: isExtensionRuntime()
    ? createWebHashHistory()
    : createWebHistory(import.meta.env.BASE_URL),
  routes: [
    {
      path: '/',
      redirect: { name: 'dashboard' },
    },
    {
      path: '/dashboard',
      name: 'dashboard',
      component: () => import('@assistant/views/AssistantView.vue'),
      meta: { requiresAuth: true, title: 'ai_chat.title', pageKind: 'utility' },
    },
    {
      path: '/assistant',
      name: 'assistant',
      component: () => import('@assistant/views/AssistantView.vue'),
      meta: { requiresAuth: true, title: 'ai_chat.title', pageKind: 'utility' },
    },
    {
      path: '/embed',
      name: 'embed',
      component: () => import('@assistant/views/AssistantView.vue'),
      beforeEnter: () => (initializeAssistantEmbed() ? true : { name: 'embed-error' }),
      meta: { title: 'ai_chat.title', pageKind: 'utility' },
    },
    {
      path: '/embed-error',
      name: 'embed-error',
      component: () => import('@assistant/views/EmbedErrorView.vue'),
      meta: { title: 'ai_chat.title', pageKind: 'utility' },
    },
    {
      path: '/login',
      name: 'login',
      component: () => import('@/views/LoginView.vue'),
      props: () => ({
        showConnectionLink: isAssistantConnectionRuntime(),
        hideGithubLogin: isAssistantConnectionRuntime(),
        compact: isDesktopRuntime(),
        credentialStore,
      }),
      meta: { guestOnly: true, title: 'auth.title', pageKind: 'auth' },
    },
    {
      path: '/connection',
      name: 'connection',
      component: () => import('@assistant/views/ConnectionView.vue'),
      meta: { connectionOnly: true, title: 'assistant_connection.title', pageKind: 'auth' },
    },
    {
      path: '/change-password',
      name: 'change-password',
      component: () => import('@/views/ChangePasswordView.vue'),
      meta: { requiresAuth: true, title: 'change_password.title', pageKind: 'settings' },
    },
    {
      path: '/profile',
      name: 'profile',
      component: () => import('@/views/ProfileView.vue'),
      meta: { requiresAuth: true, title: 'sidebar.profile', pageKind: 'settings' },
    },
    {
      path: '/:pathMatch(.*)*',
      redirect: { name: 'dashboard' },
    },
  ],
})

router.beforeEach(async (to) => {
  const auth = useAuthStore()

  if (to.meta.connectionOnly && !isAssistantConnectionRuntime()) {
    return { name: auth.isAuthenticated ? 'dashboard' : 'login' }
  }

  if (
    isAssistantConnectionRuntime() &&
    to.name !== 'connection' &&
    !(await hasConfiguredAssistantServer())
  ) {
    return { name: 'connection' }
  }

  if (to.meta.requiresAuth && !auth.isAuthenticated) {
    return { name: 'login', query: { redirect: to.fullPath } }
  }

  if (auth.isAuthenticated && !auth.user) {
    await auth.fetchProfile().catch(() => auth.clearSession())
  }

  if (to.meta.requiresAuth && !auth.isAuthenticated) {
    return { name: 'login', query: { redirect: to.fullPath } }
  }

  if (
    auth.isAuthenticated &&
    auth.user &&
    isPasswordExpired(auth.user.passwordChangedAt, auth.user.createdAt) &&
    to.name !== 'change-password'
  ) {
    return { name: 'change-password', query: { reason: 'expired' } }
  }

  if (to.meta.guestOnly && auth.isAuthenticated) {
    return { name: 'dashboard' }
  }
})

export default router
