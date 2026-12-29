import { apiRequest } from '@api-starter-kit/api-client/api'
import { readItem } from '@api-starter-kit/api-client/api-types'

export interface MailConfiguration {
  enabled: boolean
  host: string | null
  port: number
  secure: boolean
  username: string | null
  passwordConfigured: boolean
  fromAddress: string | null
  fromName: string | null
  updatedAt: string | null
}

export interface UpdateMailConfigurationInput {
  enabled: boolean
  host: string | null
  port: number
  secure: boolean
  username: string | null
  password?: string | null
  fromAddress: string | null
  fromName: string | null
}

export interface MailTemplateItem {
  id: number
  code: string
  name: string
  description: string | null
  subject: string
  bodyMarkdown: string
  variables: string[]
  isSystem: boolean
  createdAt: string | null
  updatedAt: string | null
}

export interface SaveMailTemplateInput {
  code?: string
  name: string
  description: string | null
  subject: string
  bodyMarkdown: string
  variables: string[]
}

export async function getMailConfiguration(token: string | null) {
  return readItem(await apiRequest<MailConfiguration>('/api/v1/system/mail-config', { token }))
}

export async function updateMailConfiguration(
  token: string | null,
  input: UpdateMailConfigurationInput
) {
  return readItem(
    await apiRequest<MailConfiguration>('/api/v1/system/mail-config', {
      token,
      method: 'PUT',
      body: JSON.stringify(input),
    })
  )
}

export async function sendTestMail(token: string | null, to: string) {
  return readItem(
    await apiRequest<{ sent: boolean }>('/api/v1/system/mail-config/test', {
      token,
      method: 'POST',
      body: JSON.stringify({ to }),
    })
  )
}

export async function listMailTemplates(token: string | null) {
  return readItem(await apiRequest<MailTemplateItem[]>('/api/v1/system/mail-templates', { token }))
}

export async function createMailTemplate(token: string | null, input: SaveMailTemplateInput) {
  return readItem(
    await apiRequest<MailTemplateItem>('/api/v1/system/mail-templates', {
      token,
      method: 'POST',
      body: JSON.stringify(input),
    })
  )
}

export async function updateMailTemplate(
  token: string | null,
  id: number,
  input: SaveMailTemplateInput
) {
  return readItem(
    await apiRequest<MailTemplateItem>(`/api/v1/system/mail-templates/${id}`, {
      token,
      method: 'PUT',
      body: JSON.stringify(input),
    })
  )
}

export async function deleteMailTemplate(token: string | null, id: number) {
  return readItem(
    await apiRequest<{ id: number; deleted: boolean }>(`/api/v1/system/mail-templates/${id}`, {
      token,
      method: 'DELETE',
    })
  )
}

export async function sendTestTemplateMail(
  token: string | null,
  id: number,
  input: { to: string; variables?: Record<string, string> }
) {
  return readItem(
    await apiRequest<{ sent: boolean }>(`/api/v1/system/mail-templates/${id}/test`, {
      token,
      method: 'POST',
      body: JSON.stringify(input),
    })
  )
}

export async function requestPasswordReset(email: string) {
  return readItem(
    await apiRequest<{ accepted: boolean }>('/api/v1/auth/password/forgot', {
      method: 'POST',
      body: JSON.stringify({ email }),
    })
  )
}

export async function confirmPasswordReset(input: {
  token: string
  password: string
  passwordConfirmation: string
}) {
  return readItem(
    await apiRequest<{ reset: boolean }>('/api/v1/auth/password/reset', {
      method: 'POST',
      body: JSON.stringify(input),
    })
  )
}

export async function sendEmailVerification(token: string | null) {
  return readItem(
    await apiRequest<{ sent: boolean }>('/api/v1/account/email/verification', {
      token,
      method: 'POST',
    })
  )
}

export async function verifyEmailToken(token: string) {
  return readItem(
    await apiRequest<{ verified: boolean }>('/api/v1/auth/email/verify', {
      method: 'POST',
      body: JSON.stringify({ token }),
    })
  )
}
