import type { Router } from 'vue-router'

import { setUnauthorizedHandler } from '@/lib/api'

interface SessionStore {
  isAuthenticated: boolean
  clearSession: () => void
}

const SKIP_REDIRECT_ROUTE_NAMES = new Set(['login', 'embed', 'embed-error', 'connection'])

export function installUnauthorizedSessionHandler(router: Router, auth: SessionStore) {
  let redirecting = false

  setUnauthorizedHandler(() => {
    if (!auth.isAuthenticated) {
      return
    }

    auth.clearSession()

    const currentRoute = router.currentRoute.value
    const routeName = typeof currentRoute.name === 'string' ? currentRoute.name : ''
    if (redirecting || currentRoute.meta?.guestOnly || SKIP_REDIRECT_ROUTE_NAMES.has(routeName)) {
      return
    }

    redirecting = true
    const redirect =
      currentRoute.fullPath && currentRoute.fullPath !== '/' ? currentRoute.fullPath : undefined
    void router
      .replace({
        name: 'login',
        ...(redirect ? { query: { redirect } } : {}),
      })
      .finally(() => {
        redirecting = false
      })
  })
}
