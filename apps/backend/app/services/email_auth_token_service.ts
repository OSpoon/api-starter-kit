import { createHash, randomBytes } from 'node:crypto'

import db from '@adonisjs/lucid/services/db'
import { DateTime } from 'luxon'

import EmailActionToken, { type EmailActionPurpose } from '#models/email_action_token'
import User from '#models/user'

export const PASSWORD_RESET_EXPIRES_MINUTES = 30
export const EMAIL_VERIFICATION_EXPIRES_MINUTES = 24 * 60

export function generateEmailActionToken() {
  return randomBytes(32).toString('base64url')
}

export function hashEmailActionToken(rawToken: string) {
  return createHash('sha256').update(rawToken).digest('hex')
}

export class InvalidEmailActionTokenError extends Error {
  constructor(message = '链接无效、已过期或已被使用，请重新发起请求') {
    super(message)
  }
}

export async function issueEmailActionToken(input: {
  userId: number
  email: string
  purpose: EmailActionPurpose
  expiresMinutes: number
}) {
  const rawToken = generateEmailActionToken()
  const tokenHash = hashEmailActionToken(rawToken)
  const now = DateTime.utc()
  const expiresAt = now.plus({ minutes: input.expiresMinutes })

  await db.transaction(async (trx) => {
    await EmailActionToken.query({ client: trx })
      .where('user_id', input.userId)
      .where('purpose', input.purpose)
      .whereNull('consumed_at')
      .update({ consumedAt: now.toSQL() })

    await EmailActionToken.create(
      {
        userId: input.userId,
        purpose: input.purpose,
        email: input.email.toLowerCase(),
        tokenHash,
        expiresAt,
      },
      { client: trx }
    )
  })

  return { rawToken, expiresAt }
}

export async function consumeEmailActionToken(input: {
  rawToken: string
  purpose: EmailActionPurpose
}) {
  const tokenHash = hashEmailActionToken(input.rawToken.trim())
  const now = DateTime.utc()

  return db.transaction(async (trx) => {
    const record = await EmailActionToken.query({ client: trx })
      .where('token_hash', tokenHash)
      .where('purpose', input.purpose)
      .whereNull('consumed_at')
      .forUpdate()
      .first()

    if (!record || record.expiresAt.toMillis() <= now.toMillis()) {
      throw new InvalidEmailActionTokenError()
    }

    const user = await User.query({ client: trx }).where('id', record.userId).forUpdate().first()

    if (!user || user.disabledAt || user.email.toLowerCase() !== record.email.toLowerCase()) {
      throw new InvalidEmailActionTokenError()
    }

    record.consumedAt = now
    await record.save()
    return { record, user }
  })
}
