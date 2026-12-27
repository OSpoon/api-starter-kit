import type { App } from 'vue'

export interface ClientErrorReport {
  source: 'vue' | 'error-boundary' | 'window.error' | 'unhandledrejection' | 'resource'
  message: string
  name?: string
  stack?: string
  info?: string
  pathname: string
  timestamp: string
}

const MAX_REPORTS_PER_WINDOW = 10
const WINDOW_MS = 60_000
let reportTimestamps: number[] = []
let sendDiagnostic: ((report: ClientErrorReport) => void) | undefined
let customReporter: ((report: ClientErrorReport) => void) | null = null

export function setClientErrorReporter(reporter: ((report: ClientErrorReport) => void) | null) {
  customReporter = reporter
  reportTimestamps = []
}

function normalizeError(error: unknown): { name?: string; message: string; stack?: string } {
  if (error instanceof Error) {
    return {
      name: error.name,
      message: error.message || 'Unknown error',
      stack: error.stack?.slice(0, 2_000),
    }
  }
  if (typeof error === 'string') {
    return { message: error.slice(0, 500) }
  }
  try {
    return { message: JSON.stringify(error).slice(0, 500) }
  } catch {
    return { message: 'Unknown non-serializable error' }
  }
}

function canEmitReport(now: number) {
  reportTimestamps = reportTimestamps.filter((ts) => now - ts < WINDOW_MS)
  if (reportTimestamps.length >= MAX_REPORTS_PER_WINDOW) {
    return false
  }
  reportTimestamps.push(now)
  return true
}

function getReportEndpoint() {
  const configured = (import.meta.env?.VITE_ERROR_REPORT_URL as string | undefined)?.trim()
  return configured || null
}

export function reportClientError(
  error: unknown,
  source: ClientErrorReport['source'],
  info?: string
) {
  const now = Date.now()
  if (!canEmitReport(now)) {
    return
  }

  const normalized = normalizeError(error)
  const report: ClientErrorReport = {
    source,
    name: normalized.name,
    message: normalized.message,
    stack: normalized.stack,
    ...(info ? { info: info.slice(0, 200) } : {}),
    // Record pathname only to avoid leaking OAuth codes, tokens, or embed keys in query/hash.
    pathname: typeof window !== 'undefined' ? window.location.pathname : '/',
    timestamp: new Date(now).toISOString(),
  }

  if (customReporter) {
    customReporter(report)
    return
  }

  console.error(`[ClientError:${source}]`, report.message, error)

  const endpoint = getReportEndpoint()
  if (typeof window === 'undefined') return
  if (!endpoint) {
    try {
      sendDiagnostic?.(report)
    } catch {
      /* An unavailable session must not cause another report. */
    }
    return
  }

  const payload = JSON.stringify(report)
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.sendBeacon === 'function') {
      const blob = new Blob([payload], { type: 'application/json' })
      navigator.sendBeacon(endpoint, blob)
      return
    }
    void fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: payload,
      keepalive: true,
      credentials: 'omit',
    }).catch(() => undefined)
  } catch {
    // Never throw from the global error reporter.
  }
}

export function installGlobalErrorMonitoring(
  app: App,
  diagnostic?: (report: ClientErrorReport) => void
) {
  sendDiagnostic = diagnostic
  app.config.errorHandler = (err, _instance, info) => {
    reportClientError(err, 'vue', info)
  }

  if (typeof window === 'undefined') {
    return () => undefined
  }

  const onWindowError = (event: ErrorEvent) => {
    if (event.target instanceof Element) {
      if (['SCRIPT', 'LINK', 'IMG'].includes(event.target.tagName))
        reportClientError('Resource unavailable', 'resource', event.target.tagName)
      return
    }
    reportClientError(event.error ?? event.message, 'window.error', String(event.lineno))
  }
  const onUnhandledRejection = (event: PromiseRejectionEvent) => {
    reportClientError(event.reason, 'unhandledrejection')
  }

  window.addEventListener('error', onWindowError, true)
  window.addEventListener('unhandledrejection', onUnhandledRejection)

  return () => {
    sendDiagnostic = undefined
    window.removeEventListener('error', onWindowError, true)
    window.removeEventListener('unhandledrejection', onUnhandledRejection)
  }
}
