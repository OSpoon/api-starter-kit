import { apiRequest, apiUrl } from '@api-starter-kit/api-client/api'
import { readItem } from '@api-starter-kit/api-client/api-types'
import { tuyau } from '@api-starter-kit/api-client/tuyau'

interface MediaImageUpload {
  url: string
}

export async function uploadMediaImage(token: string | null, file: File) {
  const body = new FormData()
  body.append('image', file)
  const response = await apiRequest<MediaImageUpload>(tuyau.urlFor('media_images.upload'), {
    token,
    method: 'POST',
    body,
  })
  const image = readItem(response)

  return { ...image, url: apiUrl(image.url) }
}
