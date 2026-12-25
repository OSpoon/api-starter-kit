import crypto from 'node:crypto'

import { errors as authErrors } from '@adonisjs/auth'
import db from '@adonisjs/lucid/services/db'
import { DateTime } from 'luxon'

import User from '#models/user'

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

export async function issueLoginToken(verified: User) {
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
    return user.issueToken(trx)
  })
}
