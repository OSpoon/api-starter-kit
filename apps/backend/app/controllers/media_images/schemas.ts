import type { ApiBodySchema, ApiSchema } from '../../openapi/response_schemas.js'

export const mediaImagesSchemas: { uploadBody: ApiBodySchema; upload: ApiSchema; show: ApiSchema } =
  {
    uploadBody: {
      type: 'object',
      required: ['image'],
      properties: { image: { type: 'string', format: 'binary' } },
    },
    upload: {
      type: 'object',
      required: ['url'],
      properties: { url: { type: 'string', format: 'uri-reference' } },
    },
    show: {
      type: 'string',
      format: 'binary',
    },
  }
