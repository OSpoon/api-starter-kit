import { lstat, mkdir, readdir, rename } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'

import app from '@adonisjs/core/services/app'

import env from '#start/env'

export function getPiAgentPath(...segments: string[]) {
  return resolve(env.get('PI_AGENT_HOME') ?? app.makePath('storage/pi'), ...segments)
}

export async function migrateLegacyPiAgentHome(legacyHome: string, agentHome: string) {
  const legacyStat = await lstat(legacyHome).catch((error: NodeJS.ErrnoException) => {
    if (error.code === 'ENOENT') return undefined
    throw error
  })
  if (!legacyStat) return
  if (!legacyStat.isDirectory()) throw new Error('Legacy Pi agent home must be a directory')

  const agentStat = await lstat(agentHome).catch((error: NodeJS.ErrnoException) => {
    if (error.code === 'ENOENT') return undefined
    throw error
  })
  if (agentStat) {
    throw new Error(
      `Both legacy and current Pi agent directories exist; merge ${legacyHome} into ${agentHome} before starting`
    )
  }

  await mkdir(dirname(agentHome), { recursive: true, mode: 0o700 })
  await rename(legacyHome, agentHome)
}

export async function migrateLegacyPiSkillsDirectory(agentHome: string) {
  const legacyDirectory = join(agentHome, 'skills', '.agents')
  const entries = await readdir(legacyDirectory, { withFileTypes: true }).catch(
    (error: NodeJS.ErrnoException) => {
      if (error.code === 'ENOENT') return []
      throw error
    }
  )
  const skills: string[] = []
  for (const entry of entries) {
    if (!entry.isDirectory()) continue
    const skillDirectory = join(legacyDirectory, entry.name)
    const skillFile = await lstat(join(skillDirectory, 'SKILL.md')).catch(
      (error: NodeJS.ErrnoException) => {
        if (error.code === 'ENOENT') return undefined
        throw error
      }
    )
    if (skillFile?.isFile()) skills.push(entry.name)
  }
  if (!skills.length) return

  const currentDirectory = join(legacyDirectory, 'skills')
  await mkdir(currentDirectory, { recursive: true, mode: 0o700 })
  for (const name of skills) {
    const source = join(legacyDirectory, name)
    const destination = join(currentDirectory, name)
    const destinationStat = await lstat(destination).catch((error: NodeJS.ErrnoException) => {
      if (error.code === 'ENOENT') return undefined
      throw error
    })
    if (destinationStat) {
      throw new Error(
        `Legacy and current Pi skill directories both exist; merge ${source} into ${destination} before starting`
      )
    }
    await rename(source, destination)
  }
}
