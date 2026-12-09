import { defineStore } from 'pinia'

export const useSettingsStore = defineStore('settings', () => {
  const platformName = computed(() => import.meta.env.VITE_PLATFORM_NAME?.trim() || 'Application')
  const platformTagline = computed(
    () => import.meta.env.VITE_PLATFORM_TAGLINE || 'Full-stack Starter Template'
  )

  return {
    platformName,
    platformTagline,
  }
})
