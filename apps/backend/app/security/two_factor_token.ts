import encryption from '@adonisjs/core/services/encryption'

interface TwoFactorPendingPayload {
  githubChallengeId?: number
  userId: number
  type: '2fa_pending'
  passwordChangedAt: number | null
}

export function createTwoFactorTempToken(
  userId: number,
  passwordChangedAt: number | null,
  githubChallengeId?: number
) {
  const payload: TwoFactorPendingPayload = {
    userId,
    githubChallengeId,
    type: '2fa_pending',
    passwordChangedAt,
  }

  return encryption.encrypt(payload, '5m')
}

export function parseTwoFactorTempToken(tempToken: string) {
  const payload = encryption.decrypt<TwoFactorPendingPayload | null>(tempToken)

  if (!payload || payload.type !== '2fa_pending' || !payload.userId) {
    return null
  }

  return payload
}
