import { resolve } from 'node:path'

import app from '@adonisjs/core/services/app'

import env from '#start/env'

export function getStorageRoot(...segments: string[]) {
  return resolve(env.get('STORAGE_ROOT') ?? app.makePath('storage'), ...segments)
}

export function getPiAgentPath(...segments: string[]) {
  return resolve(env.get('PI_AGENT_HOME') ?? getStorageRoot('pi'), ...segments)
}
