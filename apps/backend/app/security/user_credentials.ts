import crypto from 'node:crypto'

import { errors as authErrors } from '@adonisjs/auth'
import type { HttpContext } from '@adonisjs/core/http'
import db from '@adonisjs/lucid/services/db'
import { DateTime } from 'luxon'

import User from '#models/user'
import { recordAuditEvent } from '#services/audit_log'
import { completeGithubBinding, githubOAuthErrors } from '#services/github_oauth'

export function generateInitialPassword() {
  return `${crypto.randomBytes(8).toString('base64url')}aA1!`
}

export async function verifyUserCredentials(email: string, password: string) {
  try {
    return await User.verifyCredentials(email, password)
  } catch (error) {
    if (error instanceof authErrors.E_INVALID_CREDENTIALS) return null
    throw error
  }
}

const INVALID_CREDENTIALS = { code: 'E_INVALID_CREDENTIALS', status: 401 }
const MAX_FAILED_LOGIN_ATTEMPTS = 5
const LOCKOUT_DURATION_MINUTES = 15

export async function verifyLoginPassword(
  ctx: HttpContext,
  email: string,
  password: string,
  method: 'password' | 'github' = 'password'
) {
  const github = method === 'github'
  const metadata = github ? { authenticationMethod: 'github' } : undefined
  const userRecord = await User.findBy('email', email)

  const locked = userRecord?.lockedUntil && userRecord.lockedUntil > DateTime.now()
  if (userRecord?.disabledAt || locked || (github && !userRecord)) {
    await recordAuditEvent(ctx, {
      actorUserId: null,
      actorType: 'anonymous',
      action: 'auth.login_rejected',
      targetType: userRecord ? 'user' : 'authentication',
      targetId: userRecord?.id ?? null,
      outcome: 'denied',
      reasonCode: locked
        ? 'account_locked'
        : userRecord
          ? 'account_disabled'
          : 'account_not_linked',
      metadata,
    })
    if (locked) throw { code: 'E_ACCOUNT_LOCKED', status: 401 }
    if (github) throw githubOAuthErrors.accountNotLinked
    throw { code: 'E_ACCOUNT_DISABLED', status: 401 }
  }

  const user = await verifyUserCredentials(email, password)
  if (!user) {
    if (userRecord) {
      await db.transaction(async (trx) => {
        const current = await User.query({ client: trx })
          .where('id', userRecord.id)
          .forUpdate()
          .first()
        if (!current || current.password !== userRecord.password || current.disabledAt) return
        const now = DateTime.now()
        if (current.lockedUntil && current.lockedUntil > now) return
        current.failedLoginAttempts = current.lockedUntil ? 1 : current.failedLoginAttempts + 1
        current.lockedUntil =
          current.failedLoginAttempts >= MAX_FAILED_LOGIN_ATTEMPTS
            ? now.plus({ minutes: LOCKOUT_DURATION_MINUTES })
            : null
        await current.save()
      })
    }

    await recordAuditEvent(ctx, {
      actorUserId: null,
      actorType: 'anonymous',
      action: 'auth.login_rejected',
      targetType: 'user',
      targetId: userRecord?.id ?? null,
      outcome: 'failure',
      reasonCode: 'invalid_credentials',
      metadata,
    })
    throw INVALID_CREDENTIALS
  }

  return user
}

export async function issueLoginToken(verified: User, githubChallengeId?: number) {
  return db.transaction(async (trx) => {
    const user = await User.query({ client: trx }).where('id', verified.id).forUpdate().first()
    if (!user || user.disabledAt || user.twoFactorEnabled || user.password !== verified.password) {
      throw { code: 'E_INVALID_CREDENTIALS', status: 401 }
    }
    if (user.lockedUntil && user.lockedUntil > DateTime.now()) {
      throw { code: 'E_ACCOUNT_LOCKED', status: 401 }
    }
    user.failedLoginAttempts = 0
    user.lockedUntil = null
    await user.save()
    if (githubChallengeId !== undefined) await completeGithubBinding(user, githubChallengeId, trx)
    return user.issueToken(trx)
  })
}
