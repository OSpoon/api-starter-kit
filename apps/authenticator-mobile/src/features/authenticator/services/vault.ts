import { Capacitor } from '@capacitor/core'
import { SecureStorage } from '@aparajita/capacitor-secure-storage'

import type { AccountSortMode } from './account-order'
import type { AppSettings } from './settings'
import { DEFAULT_SETTINGS, parseSettings, serializeSettings } from './settings'
import type { TotpAccount } from './totp'
import { parseVault, serializeVault } from './vault-format'

const STORAGE_KEY = 'accounts'
const SORT_MODE_KEY = 'sort-mode'
const STORAGE_PREFIX = 'project-authenticator-v1'
let previewAccounts: TotpAccount[] = []
let previewSortMode: AccountSortMode = 'manual'
let storageReady: Promise<void> | undefined

function initializeNativeStorage(): Promise<void> {
  storageReady ??= (async () => {
    await SecureStorage.setKeyPrefix(STORAGE_PREFIX)
    await SecureStorage.setSynchronize(false)
  })()
  return storageReady
}

export async function loadAccounts(): Promise<TotpAccount[]> {
  if (!Capacitor.isNativePlatform()) return structuredClone(previewAccounts)

  await initializeNativeStorage()
  const raw = await SecureStorage.getItem(STORAGE_KEY)
  if (!raw) return []

  return parseVault(raw)
}

export async function saveAccounts(accounts: TotpAccount[]): Promise<void> {
  if (!Capacitor.isNativePlatform()) {
    previewAccounts = structuredClone(accounts)
    return
  }

  await initializeNativeStorage()
  if (accounts.length === 0) {
    await SecureStorage.remove(STORAGE_KEY)
    return
  }

  await SecureStorage.setItem(STORAGE_KEY, serializeVault(accounts))
}

export async function loadSortMode(): Promise<AccountSortMode> {
  if (!Capacitor.isNativePlatform()) return previewSortMode

  await initializeNativeStorage()
  const value = await SecureStorage.getItem(SORT_MODE_KEY)
  return value === 'ascending' || value === 'descending' ? value : 'manual'
}

export async function saveSortMode(mode: AccountSortMode): Promise<void> {
  if (!Capacitor.isNativePlatform()) {
    previewSortMode = mode
    return
  }

  await initializeNativeStorage()
  await SecureStorage.setItem(SORT_MODE_KEY, mode)
}

const SETTINGS_KEY = 'settings'
let previewSettings: AppSettings = { ...DEFAULT_SETTINGS }

export async function loadSettings(): Promise<AppSettings> {
  if (!Capacitor.isNativePlatform()) return { ...previewSettings }

  await initializeNativeStorage()
  return parseSettings(await SecureStorage.getItem(SETTINGS_KEY))
}

export async function saveSettings(settings: AppSettings): Promise<void> {
  if (!Capacitor.isNativePlatform()) {
    previewSettings = { ...settings }
    return
  }

  await initializeNativeStorage()
  await SecureStorage.setItem(SETTINGS_KEY, serializeSettings(settings))
}
