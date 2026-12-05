import { readFile } from 'node:fs/promises'
import path from 'node:path'

import type { HttpContext } from '@adonisjs/core/http'

import Role from '#models/role'

export function parseRoleIds(value: unknown) {
  let parsed = value
  if (typeof value === 'string') {
    try {
      parsed = JSON.parse(value)
    } catch {
      throw new Error('角色选择无效')
    }
  }
  if (!Array.isArray(parsed)) throw new Error('角色选择无效')
  return parsed
}

export async function validateRoleIds(roleIds: number[]) {
  const uniqueRoleIds = [...new Set(roleIds)]
  const roles: Role[] = []
  for (let offset = 0; offset < uniqueRoleIds.length; offset += 1_000) {
    roles.push(...(await Role.query().whereIn('id', uniqueRoleIds.slice(offset, offset + 1_000))))
  }
  if (roles.length !== uniqueRoleIds.length) throw new Error('包含不存在的角色')
  return uniqueRoleIds
}

export function parseEnabled(value: unknown, defaultValue: boolean) {
  if (value === undefined || value === null || value === '') return defaultValue
  if (value === true || value === 'true') return true
  if (value === false || value === 'false') return false
  throw new Error('启用状态无效')
}

export async function readTextFile(ctx: HttpContext, required: boolean) {
  const file = ctx.request.file('file', {
    size: '20mb',
    extnames: ['txt', 'md', 'markdown', 'rst'],
  })
  if (!file && !required) return null
  if (!file || !file.isValid || !file.tmpPath) {
    throw new Error('请上传有效的 UTF-8 纯文本文件，单次请求总大小不超过 20 MB。')
  }
  const rawContent = await readFile(file.tmpPath, 'utf8')
  const content = rawContent.replace(/^\uFEFF/, '').trim()
  if (!content || content.includes('\0')) throw new Error('文本文件内容无效')
  return { title: path.parse(file.clientName).name.slice(0, 200), content }
}

export function parseTopics(value: unknown) {
  if (value === undefined || value === null || value === '') return []
  const parsed = typeof value === 'string' ? JSON.parse(value) : value
  if (!Array.isArray(parsed)) throw new Error('可检索主题格式无效')
  return parsed
}

export async function readTextFiles(ctx: HttpContext) {
  const files = ctx.request.files('files', {
    size: '20mb',
    extnames: ['txt', 'md', 'markdown', 'rst'],
  })
  if (!files.length) throw new Error('请至少上传一份纯文本文件')
  return Promise.all(
    files.map(async (file) => {
      if (!file.isValid || !file.tmpPath) {
        throw new Error(
          `文件「${file.clientName}」无效，请检查 UTF-8 内容和 20 MB 单次请求总大小。`
        )
      }
      const rawContent = await readFile(file.tmpPath, 'utf8')
      const content = rawContent.replace(/^\uFEFF/, '').trim()
      if (!content || content.includes('\0')) {
        throw new Error(`文件「${file.clientName}」内容无效`)
      }
      return { title: path.parse(file.clientName).name.slice(0, 200), content }
    })
  )
}
