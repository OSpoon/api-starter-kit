import encryption from '@adonisjs/core/services/encryption'
import { SMTPTransport } from '@adonisjs/mail/transports/smtp'

import { appName } from '#config/app'
import MailConfiguration from '#models/mail_configuration'
import MailTemplate from '#models/mail_template'

export class MailNotConfiguredError extends Error {
  constructor(message = '邮件服务尚未启用或配置不完整，请联系管理员在「邮件配置」中设置') {
    super(message)
  }
}

export class MailTemplateProtectedError extends Error {
  constructor(message = '系统内置邮件模板不可删除') {
    super(message)
  }
}

function escapeHtml(value: string) {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;')
}

function sanitizeHref(raw: string) {
  try {
    const parsed = new URL(raw)
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') return parsed.toString()
  } catch {
    // Reject non-HTTP(S) links.
  }
  return '#'
}

function renderInlineMarkdown(escapedLine: string) {
  return escapedLine
    .replace(
      /\[([^\]]+)\]\(([^)\s]+)\)/g,
      (_match, label: string, rawUrl: string) =>
        `<a href="${escapeHtml(sanitizeHref(rawUrl.replaceAll('&amp;', '&')))}" style="color:#18181b;font-weight:600;text-decoration:underline;">${label}</a>`
    )
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(
      /`([^`]+)`/g,
      '<code style="background:#f4f4f5;padding:2px 4px;border-radius:4px;">$1</code>'
    )
}

export function renderMailMarkdownToHtml(markdown: string) {
  const blocks = markdown
    .replace(/\r\n?/g, '\n')
    .trim()
    .split(/\n{2,}/)
    .map((block) => {
      const escaped = escapeHtml(block.trim())
      const lines = escaped.split('\n').map(renderInlineMarkdown).join('<br />')
      return `<p style="margin:0 0 14px;line-height:1.7;color:#27272a;">${lines}</p>`
    })
    .join('\n')

  return `<div style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;max-width:560px;margin:0 auto;padding:28px 24px;background:#ffffff;border:1px solid #e4e4e7;border-radius:10px;">
${blocks}
</div>`
}

export function interpolateMailTemplate(
  template: string,
  variables: Record<string, string | number>
) {
  return template.replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, (_match, key: string) => {
    const value = variables[key]
    return value === undefined || value === null ? '' : String(value)
  })
}

export function renderMailTemplate(
  template: { subject: string; bodyMarkdown: string },
  variables: Record<string, string | number>
) {
  const subject = interpolateMailTemplate(template.subject, variables)
    .replace(/[\r\n]+/g, ' ')
    .trim()
  const text = interpolateMailTemplate(template.bodyMarkdown, variables)
  const html = renderMailMarkdownToHtml(text)
  return { subject, text, html }
}

export async function getMailConfiguration() {
  const existing = await MailConfiguration.find(1)
  if (existing) return existing
  return MailConfiguration.create({
    id: 1,
    enabled: false,
    port: 465,
    secure: true,
  })
}

export function serializeMailConfiguration(config: MailConfiguration) {
  return {
    enabled: config.enabled,
    host: config.host,
    port: Number(config.port),
    secure: config.secure,
    username: config.username,
    passwordConfigured: Boolean(config.encryptedPassword),
    fromAddress: config.fromAddress,
    fromName: config.fromName,
    updatedAt: config.updatedAt?.toISO() ?? null,
  }
}

export function serializeMailTemplate(template: MailTemplate) {
  return {
    id: template.id,
    code: template.code,
    name: template.name,
    description: template.description,
    subject: template.subject,
    bodyMarkdown: template.bodyMarkdown,
    variables: template.variables ?? [],
    isSystem: template.isSystem,
    createdAt: template.createdAt?.toISO() ?? null,
    updatedAt: template.updatedAt?.toISO() ?? null,
  }
}

export async function updateMailConfiguration(input: {
  enabled: boolean
  host?: string | null
  port: number
  secure: boolean
  username?: string | null
  password?: string | null
  fromAddress?: string | null
  fromName?: string | null
}) {
  const config = await getMailConfiguration()
  config.host = input.host?.trim() || null
  config.port = input.port
  config.secure = input.secure
  config.username = input.username?.trim() || null
  config.fromAddress = input.fromAddress?.trim() || null
  config.fromName = input.fromName?.trim() || null
  config.enabled = Boolean(config.host && config.fromAddress)
  if (input.password === null) {
    config.encryptedPassword = null
  } else if (input.password?.trim()) {
    config.encryptedPassword = encryption.encrypt(input.password.trim())
  }
  await config.save()
  return config
}

function decryptPassword(value: string | null) {
  if (!value) return undefined
  return encryption.decrypt<string>(value)
}

async function sendRawMail(input: {
  to: string
  subject: string
  text: string
  html: string
  requireEnabled?: boolean
}) {
  const config = await getMailConfiguration()
  if ((input.requireEnabled !== false && !config.enabled) || !config.host || !config.fromAddress) {
    throw new MailNotConfiguredError()
  }

  const password = decryptPassword(config.encryptedPassword)
  const transport = new SMTPTransport({
    host: config.host,
    port: Number(config.port),
    secure: config.secure,
    ...(config.username
      ? {
          auth: {
            type: 'login',
            user: config.username,
            pass: password ?? '',
          },
        }
      : {}),
  })

  try {
    await transport.send({
      from: config.fromName
        ? { address: config.fromAddress, name: config.fromName }
        : config.fromAddress,
      to: [input.to],
      subject: input.subject,
      text: input.text,
      html: input.html,
    })
  } finally {
    await transport.close().catch(() => undefined)
  }
}

export async function sendTestMail(to: string) {
  const rendered = renderMailTemplate(
    {
      subject: '【{{appName}}】邮件配置测试',
      bodyMarkdown:
        '您好！\n\n这是一封来自 **{{appName}}** 的测试邮件，说明您的 SMTP 邮箱配置已生效。',
    },
    { appName }
  )
  await sendRawMail({
    to,
    subject: rendered.subject,
    text: rendered.text,
    html: rendered.html,
    requireEnabled: false,
  })
}

export async function sendTemplatedMail(input: {
  to: string
  templateCode: string
  variables: Record<string, string | number>
}) {
  const template = await MailTemplate.findBy('code', input.templateCode)
  if (!template) {
    throw new Error(`未找到邮件模板：${input.templateCode}`)
  }
  const rendered = renderMailTemplate(template, input.variables)
  await sendRawMail({
    to: input.to,
    subject: rendered.subject,
    text: rendered.text,
    html: rendered.html,
  })
}
