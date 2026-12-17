import { apiRequest, apiUrl } from '@/lib/api'
import { readItem } from '@/lib/api-types'
import { tuyau } from '@/lib/tuyau'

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
