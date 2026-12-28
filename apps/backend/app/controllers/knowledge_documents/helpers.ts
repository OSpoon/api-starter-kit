import { randomInt } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import path from 'node:path'

import type { HttpContext } from '@adonisjs/core/http'

import Role from '#models/role'
import { getMineruToken } from '#services/mineru_configuration_service'
import { submitMineruPdf, waitForMineruPdf } from '#services/mineru_pdf_service'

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

async function parseUploadedTextFile(
  file: { isValid: boolean; tmpPath?: string; clientName: string; extname?: string },
  errorPrefix?: string
) {
  if (!file.isValid || !file.tmpPath) {
    throw new Error(
      errorPrefix
        ? `${errorPrefix}无效，请检查文件内容（支持 UTF-8 文本或 PDF）和 20 MB 单次请求总大小。`
        : '请上传有效的 UTF-8 纯文本或 PDF 文件，单次请求总大小不超过 20 MB。'
    )
  }
  const title = path.parse(file.clientName).name.slice(0, 200)
  const ext = (file.extname ?? path.extname(file.clientName).slice(1)).toLowerCase()
  if (ext === 'pdf') {
    const token = await getMineruToken()
    if (!token) {
      throw new Error('知识库解析 PDF 需要先在「助手配置 → 工具」中配置 MinerU API Token')
    }
    const pdfBuffer = await readFile(file.tmpPath)
    const jobId = randomInt(1, 2_147_483_647)
    const signal = AbortSignal.timeout(190_000)
    const batchId = await submitMineruPdf(token, jobId, pdfBuffer, signal)
    const result = await waitForMineruPdf(token, jobId, batchId, signal)
    if (result.state !== 'ready') {
      throw new Error(
        errorPrefix
          ? `${errorPrefix} PDF 解析${result.state === 'failed' ? '失败' : '超时'}，请稍后重试`
          : `PDF 解析${result.state === 'failed' ? '失败' : '超时'}，请稍后重试`
      )
    }
    const content = result.markdown.replace(/^\uFEFF/, '').trim()
    if (!content) {
      throw new Error(errorPrefix ? `${errorPrefix}内容无效` : 'PDF 解析结果为空')
    }
    return { title, content }
  }

  const rawContent = await readFile(file.tmpPath, 'utf8')
  const content = rawContent.replace(/^\uFEFF/, '').trim()
  if (!content || content.includes('\0')) {
    throw new Error(errorPrefix ? `${errorPrefix}内容无效` : '文本文件内容无效')
  }
  return { title, content }
}

const textFileUploadOptions = {
  size: '20mb',
  extnames: ['txt', 'md', 'markdown', 'rst', 'pdf'],
}

export async function readTextFile(ctx: HttpContext, required: boolean) {
  const file = ctx.request.file('file', textFileUploadOptions)
  if (!file && !required) return null
  if (!file) {
    throw new Error('请上传有效的 UTF-8 纯文本文件，单次请求总大小不超过 20 MB。')
  }
  return parseUploadedTextFile(file)
}

export function parseTopics(value: unknown) {
  if (value === undefined || value === null || value === '') return []
  const parsed = typeof value === 'string' ? JSON.parse(value) : value
  if (!Array.isArray(parsed)) throw new Error('可检索主题格式无效')
  return parsed
}

export async function readTextFiles(ctx: HttpContext) {
  const files = ctx.request.files('files', textFileUploadOptions)
  if (!files.length) throw new Error('请至少上传一份纯文本文件')
  return Promise.all(files.map((file) => parseUploadedTextFile(file, `文件「${file.clientName}」`)))
}
