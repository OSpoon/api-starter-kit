export function imageExtensionFromMime(mimeType: string | undefined, fallback = 'png'): string {
  const normalized = mimeType?.toLowerCase() ?? ''
  if (normalized.includes('jpeg') || normalized.includes('jpg')) return 'jpg'
  if (normalized.includes('png')) return 'png'
  if (normalized.includes('webp')) return 'webp'
  return fallback
}
