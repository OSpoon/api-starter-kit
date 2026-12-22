import { ref } from 'vue'

import type { AppSettings } from '../services/settings'
import { DEFAULT_SETTINGS } from '../services/settings'
import { loadSettings, saveSettings } from '../services/vault'

// Shared by the lock screen (App.vue) and the settings dialog.
const settings = ref<AppSettings>({ ...DEFAULT_SETTINGS })
let loaded: Promise<void> | undefined

export function useAppSettings() {
  function load(): Promise<void> {
    loaded ??= loadSettings()
      .then((value) => {
        settings.value = value
      })
      .catch(() => {
        loaded = undefined
      })
    return loaded
  }

  async function update(next: AppSettings): Promise<void> {
    await saveSettings(next)
    settings.value = next
  }

  return { settings, load, update }
}
