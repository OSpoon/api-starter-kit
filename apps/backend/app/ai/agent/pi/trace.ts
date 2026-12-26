import type { StoredTrace } from '@earendil-works/pi-telemetry'

export function toAgentTrace(trace: StoredTrace): StoredTrace {
  return {
    traceId: trace.traceId,
    spans: trace.spans.filter(
      (span) => span.name !== 'pi.ai.request' && span.name !== 'pi.ai.poll'
    ),
  }
}
