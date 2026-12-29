import { type AccessToken, DbAccessTokensProvider } from '@adonisjs/auth/access_tokens'
import { withAuthFinder } from '@adonisjs/auth/mixins/lucid'
import { compose } from '@adonisjs/core/helpers'
import hash from '@adonisjs/core/services/hash'
import { column, hasMany, manyToMany } from '@adonisjs/lucid/orm'
import type { TransactionClientContract } from '@adonisjs/lucid/types/database'
import type { HasMany, ManyToMany } from '@adonisjs/lucid/types/relations'
import { DateTime } from 'luxon'

import { UserSchema } from '#database/schema'
import ChannelIdentity from '#models/channel_identity'
import Role from '#models/role'
import env from '#start/env'

const tokenExpiry = env.get('ACCESS_TOKEN_EXPIRES_IN') || '7 days'

// The default provider opens a separate connection even for a transaction-bound user.
class TransactionTokens extends DbAccessTokensProvider<typeof User> {
  constructor(private trx: TransactionClientContract) {
    super({ tokenableModel: User, expiresIn: tokenExpiry })
  }
  protected override async getDb() {
    return this.trx
  }
}

export default class User extends compose(UserSchema, withAuthFinder(hash)) {
  static accessTokens = DbAccessTokensProvider.forModel(User, {
    expiresIn: tokenExpiry,
  })
  issueToken(trx: TransactionClientContract) {
    return new TransactionTokens(trx).create(this)
  }

  declare currentAccessToken?: AccessToken
  declare githubLinked?: boolean

  @column()
  declare twoFactorEnabled: boolean

  @column()
  declare failedLoginAttempts: number

  @column.dateTime()
  declare lockedUntil: DateTime | null

  @column({ serializeAs: null })
  declare twoFactorSecret: string | null

  @column({ serializeAs: null })
  declare twoFactorRecoveryCodes: string | null

  @column.dateTime()
  declare passwordChangedAt: DateTime | null

  @column.dateTime()
  declare disabledAt: DateTime | null

  @column()
  declare monthlyAiTokenLimit: number | null

  @column()
  declare monthlyAiBudgetUsd: string | null

  @column.dateTime()
  declare emailVerifiedAt: DateTime | null

  @manyToMany(() => Role, {
    pivotTable: 'user_roles',
    pivotTimestamps: { createdAt: 'created_at', updatedAt: false },
  })
  declare roles: ManyToMany<typeof Role>

  @hasMany(() => ChannelIdentity)
  declare channelIdentities: HasMany<typeof ChannelIdentity>

  get initials() {
    const [first, last] = this.fullName ? this.fullName.split(' ') : this.email.split('@')
    if (first && last) {
      return `${first.charAt(0)}${last.charAt(0)}`.toUpperCase()
    }
    return `${(first ?? '').slice(0, 2)}`.toUpperCase()
  }
}
