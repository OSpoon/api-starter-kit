import app from '@adonisjs/core/services/app'
import { Disk } from '@adonisjs/drive'
import { FSDriver } from '@adonisjs/drive/drivers/fs'

let cachedMediaDisk: Disk | null = null

export function createLocalMediaDisk(rootPath: string): Disk {
  return new Disk(
    new FSDriver({
      location: rootPath,
      visibility: 'private',
    })
  )
}

export function getMediaDisk(): Disk {
  if (!cachedMediaDisk) {
    cachedMediaDisk = createLocalMediaDisk(app.makePath('storage', 'media'))
  }
  return cachedMediaDisk
}

export function isStorageNotFoundError(error: unknown): boolean {
  if (!(error instanceof Error)) {
    return false
  }
  if ('code' in error && error.code !== 'E_CANNOT_READ_FILE') {
    return false
  }
  const cause = error.cause
  if (typeof cause === 'object' && cause !== null && 'code' in cause) {
    return cause.code === 'ENOENT' || cause.code === 'NoSuchKey' || cause.code === 'NotFound'
  }
  return false
}
