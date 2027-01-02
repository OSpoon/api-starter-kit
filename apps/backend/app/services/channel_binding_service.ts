import crypto from 'node:crypto'

import db from '@adonisjs/lucid/services/db'
import { DateTime } from 'luxon'

import ChannelBindingChallenge from '#models/channel_binding_challenge'
import ChannelIdentity, {
  type ChannelIdentityStatus,
  type ChannelName,
} from '#models/channel_identity'

const CHALLENGE_TTL_MINUTES = 10

export class ChannelBindingError extends Error {
  code = 'E_CHANNEL_BINDING'
  status: 404 | 409 | 422

  constructor(message: string, status: 404 | 409 | 422 = 422) {
    super(message)
    this.name = 'ChannelBindingError'
    this.status = status
  }
}

function hashCode(code: string) {
  return crypto.createHash('sha256').update(code.trim().toUpperCase()).digest('hex')
}

export async function createChannelBindingChallenge(input: {
  channel: ChannelName
  externalTenantId: string
  externalUserId: string
}) {
  await ChannelBindingChallenge.query()
    .where('channel', input.channel)
    .where('external_tenant_id', input.externalTenantId)
    .where('external_user_id', input.externalUserId)
    .whereNull('used_at')
    .where('expires_at', '<=', DateTime.utc().toSQL()!)
    .update({ usedAt: DateTime.utc() })

  // The plaintext code is intentionally never persisted, so an active
  // challenge cannot be displayed again after the original reply is missed.
  // Rotate it on a new inbound message to give the user a recoverable flow.
  await ChannelBindingChallenge.query()
    .where('channel', input.channel)
    .where('external_tenant_id', input.externalTenantId)
    .where('external_user_id', input.externalUserId)
    .whereNull('used_at')
    .update({ usedAt: DateTime.utc() })

  const code = crypto.randomBytes(4).toString('hex').toUpperCase()
  const challenge = await ChannelBindingChallenge.create({
    channel: input.channel,
    externalTenantId: input.externalTenantId,
    externalUserId: input.externalUserId,
    codeHash: hashCode(code),
    expiresAt: DateTime.utc().plus({ minutes: CHALLENGE_TTL_MINUTES }),
  })
  return { challenge, code }
}

export async function consumeChannelBindingChallenge(input: { code: string; userId: number }) {
  return db.transaction(async (trx) => {
    const now = DateTime.utc().toSQL()!
    const challenge = await ChannelBindingChallenge.query({ client: trx })
      .where('code_hash', hashCode(input.code))
      .whereNull('used_at')
      .where('expires_at', '>', now)
      .forUpdate()
      .first()
    if (!challenge) throw new ChannelBindingError('绑定码无效或已过期', 404)

    const claimed = await ChannelBindingChallenge.query({ client: trx })
      .where('id', challenge.id)
      .whereNull('used_at')
      .where('expires_at', '>', now)
      .update({ usedAt: DateTime.utc() })
    if (claimed[0] !== 1) throw new ChannelBindingError('绑定码已被使用', 409)

    const externalTenantId = challenge.externalTenantId.trim()
    const externalUserId = challenge.externalUserId.trim()
    if (!externalTenantId || !externalUserId) {
      throw new ChannelBindingError('无法完成渠道绑定', 409)
    }

    const existing = await ChannelIdentity.query({ client: trx })
      .where('channel', challenge.channel)
      .where('external_tenant_id', externalTenantId)
      .where('external_user_id', externalUserId)
      .forUpdate()
      .first()

    if (existing && existing.userId !== input.userId && existing.status === 'active') {
      throw new ChannelBindingError('This channel identity is already bound to another user', 409)
    }

    if (existing) {
      existing.useTransaction(trx)
      existing.merge({
        userId: input.userId,
        status: 'active' satisfies ChannelIdentityStatus,
        boundAt: DateTime.utc(),
        revokedAt: null,
      })
      await existing.save()
      return existing
    }

    try {
      return await ChannelIdentity.create(
        {
          channel: challenge.channel,
          externalTenantId,
          externalUserId,
          userId: input.userId,
          status: 'active',
          boundAt: DateTime.utc(),
        },
        { client: trx }
      )
    } catch (error) {
      if ((error as { code?: string }).code === '23505') {
        throw new ChannelBindingError('This channel identity is already bound to another user', 409)
      }
      throw error
    }
  })
}
