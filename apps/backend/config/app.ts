import { defineConfig } from '@adonisjs/core/http'
import app from '@adonisjs/core/services/app'

import env from '#start/env'

export const appName = env.get('APP_NAME')?.trim() || 'Application'

/**
 * The app URL can be used in various places where you want to create absolute
 * URLs to your application. For example, when sending emails, images should
 * use absolute URLs.
 */
export const appUrl = env.get('APP_URL')

export function resolveTrustProxy(raw?: string): boolean | string {
  const normalized = raw?.trim()
  if (!normalized) {
    return 'loopback'
  }
  const lowered = normalized.toLowerCase()
  if (lowered === 'true') {
    return true
  }
  if (lowered === 'false') {
    return false
  }
  return normalized
}

/**
 * The configuration settings used by the HTTP server
 */
export const http = defineConfig({
  /**
   * Controls which reverse proxies are trusted when reading X-Forwarded-* headers.
   * Defaults to loopback only; set TRUST_PROXY (e.g. "loopback,linklocal,uniquelocal")
   * when deployed behind Nginx/Caddy or private network load balancers.
   */
  trustProxy: resolveTrustProxy(env.get('TRUST_PROXY')),

  /**
   * Generate a unique request id for each incoming request.
   * Useful to correlate logs and debug a request flow.
   */
  generateRequestId: true,

  /**
   * Allow HTTP method spoofing via the "_method" form/query parameter.
   * This lets HTML forms target PUT/PATCH/DELETE routes while still
   * submitting with POST.
   */
  allowMethodSpoofing: false,

  /**
   * Enabling async local storage will let you access HTTP context
   * from anywhere inside your application.
   */
  useAsyncLocalStorage: false,

  /**
   * Redirect configuration controls the behavior of
   * response.redirect().back() and query string forwarding.
   */
  redirect: {
    /**
     * When enabled, all redirects automatically carry over the current
     * request's query string parameters to the redirect destination.
     * Use withQs(false) to opt out for a specific redirect.
     */
    // Never forward callback query parameters such as OAuth codes or state
    // values when redirecting to another application route.
    forwardQueryString: false,
  },

  /**
   * Manage cookies configuration. The settings for the session id cookie are
   * defined inside the "config/session.ts" file.
   */
  cookie: {
    /**
     * Restrict the cookie to a specific domain.
     * Keep empty to use the current host.
     */
    domain: '',

    /**
     * Restrict the cookie to a URL path. '/' means all routes.
     */
    path: '/',

    /**
     * Default lifetime for cookies managed by the HTTP layer.
     */
    maxAge: '2h',

    /**
     * Prevent JavaScript access to the cookie in the browser.
     */
    httpOnly: true,

    /**
     * Send cookies only over HTTPS in production.
     */
    secure: app.inProduction,

    /**
     * Cross-site policy for cookie sending.
     */
    sameSite: 'lax',
  },
})
