import { test } from '@japa/runner'

import {
  decrementInFlightRequests,
  incrementInFlightRequests,
  MAX_METRIC_SERIES,
  recordHttpErrorMetric,
  recordHttpRequestMetric,
  renderPrometheusMetrics,
  resetMetricsForTesting,
} from '#services/metrics_registry'

test.group('metrics registry', (group) => {
  group.each.setup(() => {
    resetMetricsForTesting()
  })

  test('renders HTTP RED counters, latency histograms, errors, and process gauges', ({
    assert,
  }) => {
    incrementInFlightRequests()
    recordHttpRequestMetric('get', '/api/v1/health', 200, 0.012)
    recordHttpRequestMetric('POST', '/api/v1/auth/login', 401, 0.085)
    recordHttpRequestMetric('GET', '/api/v1/metrics', 200, 0.002)
    recordHttpErrorMetric('E_AUTH_INVALID_CREDENTIALS', 401)
    decrementInFlightRequests()

    const output = renderPrometheusMetrics()
    assert.include(output, 'process_uptime_seconds ')
    assert.include(output, 'nodejs_heap_used_bytes ')
    assert.include(output, 'http_requests_in_flight 0')
    assert.include(
      output,
      'http_requests_total{method="GET",route="/api/v1/health",status_class="2xx"} 1'
    )
    assert.include(
      output,
      'http_requests_total{method="POST",route="/api/v1/auth/login",status_class="4xx"} 1'
    )
    assert.notInclude(output, 'route="/api/v1/metrics"')
    assert.include(output, 'http_errors_total{code="E_AUTH_INVALID_CREDENTIALS",status="401"} 1')
    assert.include(
      output,
      'http_request_duration_seconds_bucket{method="GET",route="/api/v1/health",le="0.025"} 1'
    )
    assert.include(
      output,
      'http_request_duration_seconds_count{method="GET",route="/api/v1/health"} 1'
    )
  })

  test('bounds high-cardinality route and error series using overflow buckets', ({ assert }) => {
    for (let i = 0; i < MAX_METRIC_SERIES + 5; i++) {
      recordHttpRequestMetric('GET', `/api/v1/items/${i}`, 200, 0.01)
      recordHttpErrorMetric(`E_DYNAMIC_${i}`, 400)
    }

    const output = renderPrometheusMetrics()
    assert.include(output, 'http_requests_total{method="GET",route="other",status_class="2xx"} 5')
    assert.include(output, 'http_request_duration_seconds_count{method="GET",route="other"} 5')
    assert.include(output, 'http_errors_total{code="other",status="400"} 5')
    assert.notInclude(output, `/api/v1/items/${MAX_METRIC_SERIES + 4}`)
    assert.notInclude(output, `E_DYNAMIC_${MAX_METRIC_SERIES + 4}`)
  })
})
