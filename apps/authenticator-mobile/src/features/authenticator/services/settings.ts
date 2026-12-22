export const LOCK_DELAYS = [0, 30, 60, 300] as const
export type LockDelay = (typeof LOCK_DELAYS)[number]

export type AppSettings = {
  /** Seconds the app may stay in the background before device authentication is required. */
  lockDelaySeconds: LockDelay
  /** Manual clock correction applied to TOTP codes, in seconds. */
  timeOffsetSeconds: number
}

export const MAX_TIME_OFFSET_SECONDS = 120
export const DEFAULT_SETTINGS: AppSettings = { lockDelaySeconds: 0, timeOffsetSeconds: 0 }

/** Reads stored settings, falling back to defaults for anything missing or invalid. */
export function parseSettings(raw: string | null | undefined): AppSettings {
  if (!raw) return { ...DEFAULT_SETTINGS }
  try {
    const value = JSON.parse(raw) as Partial<AppSettings> | null
    const lock = value?.lockDelaySeconds
    const offset = value?.timeOffsetSeconds
    return {
      lockDelaySeconds: LOCK_DELAYS.includes(lock as LockDelay) ? (lock as LockDelay) : 0,
      timeOffsetSeconds:
        typeof offset === 'number' &&
        Number.isInteger(offset) &&
        Math.abs(offset) <= MAX_TIME_OFFSET_SECONDS
          ? offset
          : 0,
    }
  } catch {
    return { ...DEFAULT_SETTINGS }
  }
}

export function serializeSettings(settings: AppSettings): string {
  return JSON.stringify(settings)
}
