import type { ApiSchema } from '../../openapi/response_schemas.js'

export const backendLogsSchemas: { live: ApiSchema } = {
  live: { type: 'string' },
}
