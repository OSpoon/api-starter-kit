import vine from '@vinejs/vine'

import {
  ADMIN_PASSWORD_MIN_LENGTH,
  isStrongPassword,
  PASSWORD_MAX_LENGTH,
} from '#security/password_strength'

const passwordStrength = vine.createRule((value: unknown, _options, field) => {
  if (typeof value !== 'string') return
  if (!isStrongPassword(value)) {
    field.report('密码强度不足，请使用更长且更难猜测的密码', 'password.strength', field)
  }
})

export const updateMailConfigurationValidator = vine.compile(
  vine.object({
    enabled: vine.boolean(),
    host: vine.string().trim().maxLength(255).optional().nullable(),
    port: vine.number().withoutDecimals().min(1).max(65535),
    secure: vine.boolean(),
    username: vine.string().trim().maxLength(255).optional().nullable(),
    password: vine.string().trim().maxLength(500).optional().nullable(),
    fromAddress: vine.string().trim().email().maxLength(254).optional().nullable(),
    fromName: vine.string().trim().maxLength(120).optional().nullable(),
  })
)

export const sendTestMailValidator = vine.compile(
  vine.object({
    to: vine.string().trim().email().maxLength(254),
  })
)

export const sendTestTemplateMailValidator = vine.compile(
  vine.object({
    to: vine.string().trim().email().maxLength(254),
    variables: vine.record(vine.string().maxLength(2000)).optional(),
  })
)

export const createMailTemplateValidator = vine.compile(
  vine.object({
    code: vine
      .string()
      .trim()
      .minLength(2)
      .maxLength(64)
      .regex(/^[a-z0-9_]+$/),
    name: vine.string().trim().minLength(1).maxLength(120),
    description: vine.string().trim().maxLength(500).optional().nullable(),
    subject: vine.string().trim().minLength(1).maxLength(255),
    bodyMarkdown: vine.string().trim().minLength(1).maxLength(20_000),
    variables: vine.array(vine.string().trim().minLength(1).maxLength(64)).maxLength(30).optional(),
  })
)

export const updateMailTemplateValidator = vine.compile(
  vine.object({
    name: vine.string().trim().minLength(1).maxLength(120),
    description: vine.string().trim().maxLength(500).optional().nullable(),
    subject: vine.string().trim().minLength(1).maxLength(255),
    bodyMarkdown: vine.string().trim().minLength(1).maxLength(20_000),
    variables: vine.array(vine.string().trim().minLength(1).maxLength(64)).maxLength(30).optional(),
  })
)

export const forgotPasswordValidator = vine.compile(
  vine.object({
    email: vine.string().trim().email().maxLength(254),
  })
)

export const resetPasswordValidator = vine.compile(
  vine.object({
    token: vine.string().trim().minLength(16).maxLength(256),
    password: vine
      .string()
      .minLength(ADMIN_PASSWORD_MIN_LENGTH)
      .maxLength(PASSWORD_MAX_LENGTH)
      .use(passwordStrength()),
    passwordConfirmation: vine.string().sameAs('password'),
  })
)

export const verifyEmailValidator = vine.compile(
  vine.object({
    token: vine.string().trim().minLength(16).maxLength(256),
  })
)
