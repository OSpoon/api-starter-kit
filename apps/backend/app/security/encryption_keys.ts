import { Secret } from '@adonisjs/core/helpers'

/**
 * Builds the ordered list of encryption keys for AES-256-GCM.
 * The primary APP_KEY is always first (used for encrypting new payloads),
 * followed by any comma-separated previous keys from APP_PREVIOUS_KEYS
 * (tried in order when decrypting legacy payloads during key rotation).
 */
export function resolveEncryptionKeys(
  primaryKey: Secret<string>,
  previousKeys?: Secret<string>
): Array<Secret<string>> {
  const seen = new Set<string>([primaryKey.release()])
  const keys: Array<Secret<string>> = [primaryKey]

  const rawPrevious = previousKeys?.release() ?? ''
  for (const part of rawPrevious.split(',')) {
    const trimmed = part.trim()
    if (!trimmed || seen.has(trimmed)) {
      continue
    }
    seen.add(trimmed)
    keys.push(new Secret(trimmed))
  }

  return keys
}
