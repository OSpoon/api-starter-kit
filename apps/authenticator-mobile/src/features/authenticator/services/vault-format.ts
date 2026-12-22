import type { TotpAccount } from './totp.ts'
import { isTotpAccount } from './totp.ts'

export const VAULT_VERSION = 1

export class InvalidVaultError extends Error {
  constructor() {
    super('invalid account vault')
    this.name = 'InvalidVaultError'
  }
}

export function serializeVault(accounts: TotpAccount[]): string {
  return JSON.stringify({ version: VAULT_VERSION, accounts })
}

/**
 * Parses the stored vault. Accepts the current versioned envelope and the
 * legacy bare array (rewritten in the current format on the next save).
 * Anything else throws; callers must keep the vault locked instead of
 * overwriting data they could not read.
 */
export function parseVault(raw: string): TotpAccount[] {
  let value: unknown
  try {
    value = JSON.parse(raw)
  } catch {
    throw new InvalidVaultError()
  }

  const accounts = Array.isArray(value)
    ? value
    : value &&
        typeof value === 'object' &&
        (value as { version?: unknown }).version === VAULT_VERSION
      ? (value as { accounts?: unknown }).accounts
      : undefined

  if (!Array.isArray(accounts) || !accounts.every(isTotpAccount)) throw new InvalidVaultError()
  return accounts
}
