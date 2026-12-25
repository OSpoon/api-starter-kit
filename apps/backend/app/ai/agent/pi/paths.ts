import { resolve } from 'node:path'

import app from '@adonisjs/core/services/app'

import env from '#start/env'

export function getPiAgentPath(...segments: string[]) {
  return resolve(env.get('PI_AGENT_HOME') ?? app.makePath('storage/pi'), ...segments)
}
