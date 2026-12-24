import { toast } from 'vue-sonner'

export function notifyWithToast(
  t: (key: string) => string,
  key: string,
  tone: 'success' | 'error' | 'info' = 'info'
): void {
  const message = t(key)
  if (tone === 'success') toast.success(message)
  else if (tone === 'error') toast.error(message)
  else toast.info(message)
}
