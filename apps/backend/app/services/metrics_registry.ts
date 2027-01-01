const DURATION_BUCKETS = [0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5, 10] as const
export const MAX_METRIC_SERIES = 1000

interface HistogramState {
  buckets: number[]
  sum: number
  count: number
}

const requestCounters = new Map<string, number>()
const errorCounters = new Map<string, number>()
const durationHistograms = new Map<string, HistogramState>()
let inFlightRequests = 0

function escapeLabelValue(value: string) {
  return value.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\n/g, '\\n')
}

function formatLabels(labels: Record<string, string>) {
  const entries = Object.entries(labels)
  if (entries.length === 0) return ''
  return `{${entries.map(([k, v]) => `${k}="${escapeLabelValue(v)}"`).join(',')}}`
}

function statusClass(status: number) {
  if (status >= 500) return '5xx'
  if (status >= 400) return '4xx'
  if (status >= 300) return '3xx'
  if (status >= 200) return '2xx'
  return '1xx'
}

export function incrementInFlightRequests() {
  inFlightRequests += 1
}

export function decrementInFlightRequests() {
  inFlightRequests = Math.max(0, inFlightRequests - 1)
}

export function recordHttpRequestMetric(
  method: string,
  route: string | null,
  status: number,
  durationSeconds: number
) {
  const normalizedRoute = route || 'unmatched'
  if (normalizedRoute === '/api/v1/metrics') return

  const normalizedMethod = method.toUpperCase()
  const sClass = statusClass(status)
  let counterKey = `${normalizedMethod}|${normalizedRoute}|${sClass}`
  if (!requestCounters.has(counterKey) && requestCounters.size >= MAX_METRIC_SERIES) {
    counterKey = `${normalizedMethod}|other|${sClass}`
  }
  requestCounters.set(counterKey, (requestCounters.get(counterKey) ?? 0) + 1)

  let histKey = `${normalizedMethod}|${normalizedRoute}`
  if (!durationHistograms.has(histKey) && durationHistograms.size >= MAX_METRIC_SERIES) {
    histKey = `${normalizedMethod}|other`
  }
  let hist = durationHistograms.get(histKey)
  if (!hist) {
    hist = {
      buckets: new Array(DURATION_BUCKETS.length).fill(0),
      sum: 0,
      count: 0,
    }
    durationHistograms.set(histKey, hist)
  }
  const safeDuration =
    Number.isFinite(durationSeconds) && durationSeconds >= 0 ? durationSeconds : 0
  hist.sum += safeDuration
  hist.count += 1
  for (const [i, DURATION_BUCKET] of DURATION_BUCKETS.entries()) {
    if (safeDuration <= DURATION_BUCKET!) {
      hist.buckets[i] = (hist.buckets[i] ?? 0) + 1
    }
  }
}

export function recordHttpErrorMetric(code: string, status: number) {
  let key = `${code}|${status}`
  if (!errorCounters.has(key) && errorCounters.size >= MAX_METRIC_SERIES) {
    key = `other|${status}`
  }
  errorCounters.set(key, (errorCounters.get(key) ?? 0) + 1)
}

export function resetMetricsForTesting() {
  requestCounters.clear()
  errorCounters.clear()
  durationHistograms.clear()
  inFlightRequests = 0
}

export function renderPrometheusMetrics(): string {
  const lines: string[] = []
  const mem = process.memoryUsage()

  lines.push('# HELP process_uptime_seconds Node.js process uptime in seconds.')
  lines.push('# TYPE process_uptime_seconds gauge')
  lines.push(`process_uptime_seconds ${process.uptime().toFixed(3)}`)

  lines.push('# HELP nodejs_heap_used_bytes Process heap used in bytes.')
  lines.push('# TYPE nodejs_heap_used_bytes gauge')
  lines.push(`nodejs_heap_used_bytes ${mem.heapUsed}`)

  lines.push('# HELP nodejs_heap_total_bytes Process heap total in bytes.')
  lines.push('# TYPE nodejs_heap_total_bytes gauge')
  lines.push(`nodejs_heap_total_bytes ${mem.heapTotal}`)

  lines.push('# HELP nodejs_rss_bytes Resident set size in bytes.')
  lines.push('# TYPE nodejs_rss_bytes gauge')
  lines.push(`nodejs_rss_bytes ${mem.rss}`)

  lines.push('# HELP http_requests_in_flight Current number of in-flight HTTP requests.')
  lines.push('# TYPE http_requests_in_flight gauge')
  lines.push(`http_requests_in_flight ${inFlightRequests}`)

  lines.push('# HELP http_requests_total Total number of HTTP requests processed.')
  lines.push('# TYPE http_requests_total counter')
  for (const [key, count] of requestCounters.entries()) {
    const [method, route, sClass] = key.split('|')
    lines.push(
      `http_requests_total${formatLabels({ method: method!, route: route!, status_class: sClass! })} ${count}`
    )
  }

  lines.push('# HELP http_errors_total Total number of HTTP error responses by error code.')
  lines.push('# TYPE http_errors_total counter')
  for (const [key, count] of errorCounters.entries()) {
    const [code, status] = key.split('|')
    lines.push(`http_errors_total${formatLabels({ code: code!, status: status! })} ${count}`)
  }

  lines.push('# HELP http_request_duration_seconds HTTP request latency histogram in seconds.')
  lines.push('# TYPE http_request_duration_seconds histogram')
  for (const [key, hist] of durationHistograms.entries()) {
    const [method, route] = key.split('|')
    for (const [i, DURATION_BUCKET] of DURATION_BUCKETS.entries()) {
      lines.push(
        `http_request_duration_seconds_bucket${formatLabels({ method: method!, route: route!, le: String(DURATION_BUCKET) })} ${hist.buckets[i]}`
      )
    }
    lines.push(
      `http_request_duration_seconds_bucket${formatLabels({ method: method!, route: route!, le: '+Inf' })} ${hist.count}`
    )
    lines.push(
      `http_request_duration_seconds_sum${formatLabels({ method: method!, route: route! })} ${hist.sum.toFixed(6)}`
    )
    lines.push(
      `http_request_duration_seconds_count${formatLabels({ method: method!, route: route! })} ${hist.count}`
    )
  }

  return `${lines.join('\n')}\n`
}
