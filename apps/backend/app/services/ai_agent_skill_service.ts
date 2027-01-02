import { execFile as nodeExecFile } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import {
  link,
  lstat,
  mkdir,
  mkdtemp,
  open,
  readdir,
  readFile,
  realpath,
  rename,
  rm,
  writeFile,
} from 'node:fs/promises'
import { extname, isAbsolute, join, relative, resolve, sep } from 'node:path'
import { promisify } from 'node:util'

import { parseFrontmatter } from '@earendil-works/pi-coding-agent'

import { getPiAgentPath } from '#ai/agent/pi/paths'
import type {
  AiAgentSkillCapability,
  AiAgentSkillRuntimeContext,
} from '#services/ai_agent_skill_context_service'
import {
  executeAiAgentSkillScript,
  getAiAgentSkillScriptPaths,
} from '#services/ai_agent_skill_execution_service'
import { AiAgentSkillZipError, extractAiAgentSkillZip } from '#services/ai_agent_skill_zip'
import { paginateItems } from '#support/pagination'

const execFile = promisify(nodeExecFile)
const skillScriptExtensions = new Set(['.js', '.mjs', '.cjs', '.py', '.sh', '.bash'])
const supportedSkillCapabilities = new Set<AiAgentSkillCapability>(['system-status'])
const maxSkillFileReadBytes = 512 * 1024

const skillsCliEnvAllowlist = [
  'PATH',
  'HOME',
  'USER',
  'LOGNAME',
  'TMPDIR',
  'TEMP',
  'TMP',
  'LANG',
  'LC_ALL',
  'HTTP_PROXY',
  'HTTPS_PROXY',
  'NO_PROXY',
  'http_proxy',
  'https_proxy',
  'no_proxy',
  'NODE_EXTRA_CA_CERTS',
  'SSL_CERT_FILE',
  'SSL_CERT_DIR',
  'GIT_SSH_COMMAND',
  'SSH_AUTH_SOCK',
  'XDG_CACHE_HOME',
  'XDG_CONFIG_HOME',
] as const

export function buildSkillsCliEnv(sourceEnv: NodeJS.ProcessEnv = process.env): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {
    DISABLE_TELEMETRY: '1',
    DO_NOT_TRACK: '1',
  }
  for (const key of skillsCliEnvAllowlist) {
    if (sourceEnv[key] !== undefined) env[key] = sourceEnv[key]
  }
  return env
}

export type AiAgentSkill = {
  code: string
  name: string
  description: string
  enabled: boolean
  updatedAt: string
}

export class AiAgentSkillNotFoundError extends Error {
  code = 'E_ROW_NOT_FOUND'
  status = 404

  constructor() {
    super('技能不存在')
    this.name = 'AiAgentSkillNotFoundError'
  }
}

function getSkillsWorkspace(workspace = getPiAgentPath('skills')) {
  return resolve(workspace)
}

function getSkillsDirectory(workspace: string) {
  return join(workspace, '.agents', 'skills')
}

function getStatePath(workspace: string) {
  return join(workspace, '.assistant-skills.json')
}

async function readState(workspace: string): Promise<Record<string, boolean>> {
  try {
    const value: unknown = JSON.parse(await readFile(getStatePath(workspace), 'utf8'))
    if (!value || typeof value !== 'object' || Array.isArray(value)) return {}
    return Object.fromEntries(
      Object.entries(value).filter(
        (entry): entry is [string, boolean] => typeof entry[1] === 'boolean'
      )
    )
  } catch {
    return {}
  }
}

async function writeState(workspace: string, state: Record<string, boolean>) {
  await mkdir(workspace, { recursive: true, mode: 0o700 })
  const path = getStatePath(workspace)
  const temporaryPath = `${path}.${randomUUID()}.tmp`
  try {
    await writeFile(temporaryPath, JSON.stringify(state), { mode: 0o600 })
    await rename(temporaryPath, path)
  } finally {
    await rm(temporaryPath, { force: true })
  }
}

function parseSkillFrontmatter(content: string) {
  try {
    const { frontmatter } = parseFrontmatter(content)
    return frontmatter && typeof frontmatter === 'object' && !Array.isArray(frontmatter)
      ? frontmatter
      : {}
  } catch {
    return {}
  }
}

function parseSkillMetadata(content: string, fallbackName: string) {
  const metadata = parseSkillFrontmatter(content)
  return {
    name:
      typeof metadata.name === 'string' && metadata.name.trim()
        ? metadata.name.trim()
        : fallbackName,
    description:
      typeof metadata.description === 'string' && metadata.description.trim()
        ? metadata.description.trim()
        : fallbackName,
  }
}

function getSkillCapabilities(content: string) {
  const declared = parseSkillFrontmatter(content)['assistant-capabilities']
  if (declared === undefined) return []
  if (
    !Array.isArray(declared) ||
    declared.some((capability) => {
      if (typeof capability !== 'string') return true
      return !supportedSkillCapabilities.has(capability as AiAgentSkillCapability)
    })
  ) {
    throw new Error('技能声明了不支持的运行时能力')
  }
  return [...new Set(declared)] as AiAgentSkillCapability[]
}

async function listSkillDirectories(workspace: string) {
  const skillsDirectory = getSkillsDirectory(workspace)
  let entries
  try {
    entries = await readdir(skillsDirectory, { withFileTypes: true })
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return []
    throw error
  }
  const result: Array<{ code: string; path: string; content: string; updatedAt: Date }> = []
  for (const entry of entries) {
    if (!entry.isDirectory()) continue
    const path = join(skillsDirectory, entry.name)
    const skillFilePath = join(path, 'SKILL.md')
    try {
      const fileStat = await lstat(skillFilePath)
      if (!fileStat.isFile()) continue
      result.push({
        code: entry.name,
        path,
        content: await readFile(skillFilePath, 'utf8'),
        updatedAt: fileStat.mtime,
      })
    } catch {
      continue
    }
  }
  return result.sort((left, right) => left.code.localeCompare(right.code))
}

async function listSkillsFromWorkspace(workspace: string) {
  const [directories, state] = await Promise.all([
    listSkillDirectories(workspace),
    readState(workspace),
  ])
  return directories.map(({ code, path: _path, content, updatedAt }) => ({
    code,
    ...parseSkillMetadata(content, code),
    enabled: state[code] ?? false,
    updatedAt: updatedAt.toISOString(),
  })) satisfies AiAgentSkill[]
}

export async function listAiAgentSkills(page = 1, limit = 20, workspace?: string) {
  const root = getSkillsWorkspace(workspace)
  const items = await listSkillsFromWorkspace(root)
  return paginateItems(items, page, limit)
}

export async function listEnabledAiAgentSkills(workspace?: string) {
  const skills = await listSkillsFromWorkspace(getSkillsWorkspace(workspace))
  return skills.filter((skill) => skill.enabled)
}

function validateSkillCode(code: string) {
  if (!code.trim() || code.length > 128 || code === '.' || code === '..' || /[\\/\0]/.test(code)) {
    throw new Error('技能名称无效')
  }
  return code
}

async function getEnabledSkillDirectory(code: string, workspace?: string) {
  validateSkillCode(code)
  const root = getSkillsWorkspace(workspace)
  const skills = await listSkillsFromWorkspace(root)
  if (!skills.some((skill) => skill.code === code && skill.enabled)) {
    throw new AiAgentSkillNotFoundError()
  }
  return realpath(join(getSkillsDirectory(root), code))
}

export async function listAiAgentSkillScripts(code: string, workspace?: string) {
  const skillPath = await getEnabledSkillDirectory(code, workspace)
  return getAiAgentSkillScriptPaths(skillPath)
}

async function resolveSkillFile(skillPath: string, resourcePath: string) {
  if (
    !resourcePath.trim() ||
    isAbsolute(resourcePath) ||
    resourcePath.includes('\0') ||
    resourcePath.includes('\\')
  ) {
    throw new Error('技能资源路径无效')
  }
  const filePath = resolve(skillPath, resourcePath)
  const lexicalPathFromSkill = relative(skillPath, filePath)
  if (lexicalPathFromSkill === '..' || lexicalPathFromSkill.startsWith(`..${sep}`)) {
    throw new Error('技能资源路径无效')
  }
  let realFilePath: string
  try {
    realFilePath = await realpath(filePath)
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
      throw new Error('技能资源不存在')
    }
    throw error
  }
  const pathFromSkill = relative(skillPath, realFilePath)
  if (pathFromSkill === '..' || pathFromSkill.startsWith(`..${sep}`)) {
    throw new Error('技能资源路径无效')
  }
  const fileStat = await lstat(realFilePath)
  if (!fileStat.isFile()) throw new Error('技能资源不存在')
  return realFilePath
}

let skillMutation: Promise<unknown> = Promise.resolve()

function serializeSkillMutation<T>(operation: () => Promise<T>) {
  const result = skillMutation.then(operation)
  skillMutation = result.catch(() => {})
  return result
}

export async function updateAiAgentSkill(code: string, enabled: boolean, workspace?: string) {
  return serializeSkillMutation(async () => {
    validateSkillCode(code)
    const root = getSkillsWorkspace(workspace)
    const skills = await listSkillsFromWorkspace(root)
    const skill = skills.find((item) => item.code === code)
    if (!skill) throw new AiAgentSkillNotFoundError()
    const state = await readState(root)
    state[code] = enabled
    await writeState(root, state)
    return { ...skill, enabled }
  })
}

async function runSkillsCli(args: string[], workspace: string) {
  await mkdir(workspace, { recursive: true, mode: 0o700 })
  const cliPath = join(process.cwd(), 'node_modules', 'skills', 'bin', 'cli.mjs')
  try {
    return await execFile(process.execPath, [cliPath, ...args], {
      cwd: workspace,
      env: buildSkillsCliEnv(),
      timeout: 180_000,
      maxBuffer: 5 * 1024 * 1024,
    })
  } catch {
    throw new Error('skills CLI 执行失败，请检查来源地址、网络连接和仓库权限')
  }
}

export function validateAiAgentSkillSource(source: string) {
  const value = source.trim()
  const shorthand =
    /^[A-Za-z0-9_-][A-Za-z0-9_.-]*\/[A-Za-z0-9_-][A-Za-z0-9_.-]*(?:@[A-Za-z0-9._/-]+)?$/
  const gitSsh = /^git@[A-Za-z0-9.-]+:[^\s]+\.git$/i
  if (shorthand.test(value) || gitSsh.test(value)) return value
  let url: URL
  try {
    url = new URL(value)
  } catch {
    throw new Error('来源必须是 GitHub 仓库地址或以 .git 结尾的 Git 仓库地址')
  }
  const pathSegments = url.pathname.split('/').filter(Boolean)
  const isGithubRepository =
    url.hostname.toLowerCase() === 'github.com' &&
    pathSegments.length >= 2 &&
    pathSegments[2]?.toLowerCase() !== 'archive' &&
    !/\.(?:zip|tar|tgz|gz)$/i.test(url.pathname)
  const isGitRemote = /\.git$/i.test(url.pathname)
  if (
    !['https:', 'ssh:'].includes(url.protocol) ||
    (url.username && !(url.protocol === 'ssh:' && url.username === 'git')) ||
    url.password ||
    url.search ||
    value.includes('\0') ||
    (!isGithubRepository && !isGitRemote)
  ) {
    throw new Error('来源必须是 GitHub 仓库地址或以 .git 结尾的 Git 仓库地址，且不能包含凭据')
  }
  return value
}

function zipOriginPath(workspace: string, code: string) {
  return join(workspace, '.assistant-zip-skills', code)
}

export async function installAiAgentSkillZip(filePath: string, workspace?: string) {
  return serializeSkillMutation(async () => {
    const root = getSkillsWorkspace(workspace)
    const skills = getSkillsDirectory(root)
    await mkdir(skills, { recursive: true, mode: 0o700 })
    const temporary = await mkdtemp(join(root, '.skill-upload-'))
    try {
      await extractAiAgentSkillZip(filePath, temporary)
      const entries = await readdir(temporary, { withFileTypes: true })
      const directory =
        entries.length === 1 && entries[0]?.isDirectory()
          ? join(temporary, entries[0].name)
          : temporary
      const markdown = join(directory, 'SKILL.md')
      const file = await lstat(markdown).catch(() => undefined)
      if (!file?.isFile()) {
        throw new AiAgentSkillZipError('ZIP 必须包含一个有效的 SKILL.md')
      }
      const content = await readFile(markdown, 'utf8')
      const metadata = parseSkillFrontmatter(content)
      const code = metadata.name
      if (
        typeof code !== 'string' ||
        typeof metadata.description !== 'string' ||
        !metadata.description.trim()
      ) {
        throw new AiAgentSkillZipError('SKILL.md 必须声明技能名称和说明')
      }
      try {
        if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(code)) throw new Error('Invalid skill code')
        validateSkillCode(code)
        getSkillCapabilities(content)
      } catch {
        throw new AiAgentSkillZipError('SKILL.md 的技能名称或能力声明无效')
      }
      await getAiAgentSkillScriptPaths(directory).catch((error) => {
        const message =
          error instanceof Error && error.message.includes('符号链接')
            ? '技能目录不能包含符号链接'
            : error instanceof Error && error.message
              ? error.message
              : '技能脚本校验失败'
        throw new AiAgentSkillZipError(message)
      })

      const destination = join(skills, code)
      const origin = zipOriginPath(root, code)
      if (await lstat(destination).catch(ignoreMissing)) {
        throw Object.assign(new Error('技能已存在'), { status: 409 })
      }
      await mkdir(join(root, '.assistant-zip-skills'), { recursive: true, mode: 0o700 })
      await rm(origin, { force: true })
      // Keep provenance outside the archive and bind it to this installed file.
      await link(markdown, origin)
      try {
        const state = await readState(root)
        state[code] = false
        await writeState(root, state)
        await rename(directory, destination)
      } catch (error) {
        await rm(origin, { force: true })
        if (['EEXIST', 'ENOTEMPTY'].includes((error as NodeJS.ErrnoException).code ?? '')) {
          throw Object.assign(new Error('技能已存在'), { status: 409 })
        }
        throw error
      }
      return [{ code, name: code }]
    } finally {
      await rm(temporary, { recursive: true, force: true })
    }
  })
}

function ignoreMissing(error: NodeJS.ErrnoException) {
  if (error.code !== 'ENOENT') throw error
}

export async function installAiAgentSkills(source: string, workspace?: string) {
  return serializeSkillMutation(async () => {
    const validatedSource = validateAiAgentSkillSource(source)
    const root = getSkillsWorkspace(workspace)
    const before = await listSkillsFromWorkspace(root)
    await runSkillsCli(
      ['add', validatedSource, '--skill', '*', '--agent', 'universal', '--copy', '--yes'],
      root
    )
    const after = await listSkillsFromWorkspace(root)
    const state = await readState(root)
    const installed = after.filter(
      (skill) => !before.some((previous) => previous.code === skill.code)
    )
    for (const skill of installed) state[skill.code] = false
    await writeState(root, state)
    return installed.map(({ code, name }) => ({ code, name }))
  })
}

export async function removeAiAgentSkill(code: string, workspace?: string) {
  return serializeSkillMutation(async () => {
    validateSkillCode(code)
    const root = getSkillsWorkspace(workspace)
    const skills = await listSkillsFromWorkspace(root)
    const skill = skills.find((item) => item.code === code)
    if (!skill) throw new AiAgentSkillNotFoundError()
    const origin = zipOriginPath(root, code)
    const marker = await lstat(origin).catch(ignoreMissing)
    const directory = join(getSkillsDirectory(root), code)
    const markdown = await lstat(join(directory, 'SKILL.md'))
    if (marker && marker.dev === markdown.dev && marker.ino === markdown.ino) {
      await rm(directory, { recursive: true })
      await rm(origin, { force: true })
    } else {
      await runSkillsCli(['remove', code, '--yes'], root)
    }
    const remainingSkills = await listSkillsFromWorkspace(root)
    if (remainingSkills.some((item) => item.code === code)) {
      throw new Error('skills CLI 未能移除技能')
    }
    const state = await readState(root)
    delete state[code]
    await writeState(root, state)
    return skill
  })
}

export async function loadAiAgentSkill(
  code: string,
  resourcePath = 'SKILL.md',
  workspace?: string
) {
  const skillPath = await getEnabledSkillDirectory(code, workspace)
  const filePath = await resolveSkillFile(skillPath, resourcePath)
  const fileHandle = await open(filePath, 'r')
  try {
    const fileStat = await fileHandle.stat()
    if (!fileStat.isFile()) throw new Error('技能资源无效')
    if (fileStat.size > maxSkillFileReadBytes) {
      throw new Error(`技能资源超过读取上限（最大 ${maxSkillFileReadBytes / 1024} KiB）`)
    }
    const buffer = Buffer.alloc(maxSkillFileReadBytes + 1)
    let totalBytes = 0
    while (totalBytes <= maxSkillFileReadBytes) {
      const { bytesRead } = await fileHandle.read(
        buffer,
        totalBytes,
        buffer.length - totalBytes,
        null
      )
      if (bytesRead === 0) break
      totalBytes += bytesRead
    }
    if (totalBytes > maxSkillFileReadBytes) {
      throw new Error(`技能资源超过读取上限（最大 ${maxSkillFileReadBytes / 1024} KiB）`)
    }
    return buffer.subarray(0, totalBytes).toString('utf8')
  } finally {
    await fileHandle.close()
  }
}

export async function getAiAgentSkillCapabilities(
  code: string,
  workspace?: string
): Promise<AiAgentSkillCapability[]> {
  const skillPath = await getEnabledSkillDirectory(code, workspace)
  const skillMarkdownPath = await resolveSkillFile(skillPath, 'SKILL.md')
  return getSkillCapabilities(await readFile(skillMarkdownPath, 'utf8'))
}

export async function runAiAgentSkillCommand(
  code: string,
  scriptPath: string,
  args: string[],
  workspace?: string,
  signal?: AbortSignal,
  context: AiAgentSkillRuntimeContext = {}
) {
  const skillPath = await getEnabledSkillDirectory(code, workspace)
  const skillMarkdownPath = await resolveSkillFile(skillPath, 'SKILL.md')
  const declaredCapabilities = getSkillCapabilities(
    await readFile(skillMarkdownPath, 'utf8')
  ).sort()
  const contextCapabilities = Object.keys(context).sort()
  if (
    declaredCapabilities.length !== contextCapabilities.length ||
    declaredCapabilities.some((capability, index) => capability !== contextCapabilities[index])
  ) {
    throw new Error('技能运行时能力上下文不匹配')
  }
  if (args.some((arg) => arg.includes('\0'))) {
    throw new Error('技能脚本参数无效')
  }
  const skillRelativeScriptPath = isAbsolute(scriptPath)
    ? relative(skillPath, await realpath(scriptPath))
    : scriptPath
  const resolvedScript = await resolveSkillFile(skillPath, skillRelativeScriptPath)
  const extension = extname(resolvedScript).toLowerCase()
  const runtime =
    extension === '.py'
      ? 'python'
      : extension === '.sh' || extension === '.bash'
        ? 'bash'
        : skillScriptExtensions.has(extension)
          ? 'node'
          : undefined
  if (!runtime) {
    throw new Error(
      '技能脚本类型不受支持。读取 JSON、Markdown 等技能资源时，请使用 read 工具读取对应文件。'
    )
  }
  if (signal?.aborted) throw new DOMException('AI request was cancelled', 'AbortError')
  const canonicalScriptPath = relative(skillPath, resolvedScript).split(sep).join('/')
  const result = await executeAiAgentSkillScript({
    skillDirectory: skillPath,
    scriptPath: canonicalScriptPath,
    runtime,
    args,
    context,
    signal,
  })
  return { ...result, scriptPath: canonicalScriptPath }
}
