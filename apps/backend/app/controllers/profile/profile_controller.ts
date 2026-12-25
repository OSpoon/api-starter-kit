import type { HttpContext } from '@adonisjs/core/http'
import db from '@adonisjs/lucid/services/db'
import { ApiBody, ApiOperation, ApiResponse, ApiSecurity } from '@foadonis/openapi/decorators'
import { DateTime } from 'luxon'

import ChannelIdentity from '#models/channel_identity'
import GithubIdentity from '#models/github_identity'
import User from '#models/user'
import { isStrongPassword, passwordContext } from '#security/password_strength'
import { verifyUserCredentials } from '#security/user_credentials'
import { recordAuditEvent } from '#services/audit_log'
import { loadUserAccess } from '#services/user_access'
import UserTransformer from '#transformers/user_transformer'
import { changePasswordValidator, twoFactorValidator } from '#validators/user'

import {
  authenticatedUserSchema,
  dataEnvelope,
  errorResponseSchema,
} from '../../openapi/response_schemas.js'

@ApiSecurity('bearerAuth')
export default class ProfileController {
  @ApiOperation({
    summary: '获取管理员资料',
    description: '获取当前登录管理员的资料和安全状态。',
  })
  @ApiResponse({
    status: 200,
    description: '当前管理员资料和安全状态',
    schema: dataEnvelope(authenticatedUserSchema),
  })
  async show({ auth, serialize }: HttpContext) {
    return serialize(await this.profilePayload(auth.getUserOrFail()))
  }

  @ApiOperation({
    summary: '修改登录密码',
    description: '验证当前密码后修改管理员登录密码，并重新计算密码更新时间。',
  })
  @ApiBody({ type: () => changePasswordValidator, required: true })
  @ApiResponse({
    status: 200,
    description: '已更新的管理员资料',
    schema: dataEnvelope(authenticatedUserSchema),
  })
  @ApiResponse({
    status: 400,
    description: '当前密码错误或新旧密码相同',
    schema: errorResponseSchema,
  })
  @ApiResponse({
    status: 422,
    description: '密码字段无效或密码强度不足',
    schema: errorResponseSchema,
  })
  async changePassword(ctx: HttpContext) {
    const { auth, request, response, serialize } = ctx
    const user = auth.getUserOrFail()
    const payload = await request.validateUsing(changePasswordValidator)

    const verifiedUser = await verifyUserCredentials(user.email, payload.currentPassword)
    if (!verifiedUser) {
      return response.badRequest({ message: '当前密码不正确' })
    }

    if (payload.currentPassword === payload.password) {
      return response.badRequest({ message: '新密码不能与当前密码相同' })
    }

    if (
      !isStrongPassword(payload.password, passwordContext([user.email, user.fullName, 'admin']))
    ) {
      return response.unprocessableEntity({
        message: '密码强度不足，请避免使用常见、易猜测或包含账号信息的密码',
      })
    }

    await this.updateSecurity(ctx, verifiedUser, 'account.password_changed', (current) => {
      current.password = payload.password
      current.passwordChangedAt = DateTime.now()
    })

    return serialize(await this.profilePayload(user))
  }

  @ApiOperation({
    summary: '停用双重身份验证',
    description: '验证登录密码后停用 2FA，并清空 2FA secret 和恢复码。',
  })
  @ApiBody({ type: () => twoFactorValidator, required: true })
  @ApiResponse({
    status: 200,
    description: '已停用 2FA 的管理员资料',
    schema: dataEnvelope(authenticatedUserSchema),
  })
  @ApiResponse({ status: 400, description: '密码错误', schema: errorResponseSchema })
  @ApiResponse({ status: 422, description: '密码字段无效', schema: errorResponseSchema })
  async disableTwoFactor(ctx: HttpContext) {
    const { auth, request, response, serialize } = ctx
    const user = auth.getUserOrFail()
    const payload = await request.validateUsing(twoFactorValidator)
    const verifiedUser = await verifyUserCredentials(user.email, payload.password)

    if (!verifiedUser) {
      return response.badRequest({ message: '密码不正确' })
    }

    await this.updateSecurity(ctx, verifiedUser, 'account.two_factor_disabled', (current) => {
      current.twoFactorEnabled = false
      current.twoFactorSecret = null
      current.twoFactorRecoveryCodes = null
    })

    return serialize(await this.profilePayload(user))
  }

  @ApiOperation({
    summary: '解绑 GitHub 账号',
    description: '验证当前登录密码后解除当前管理员与 GitHub 账号的绑定。',
  })
  @ApiBody({ type: () => twoFactorValidator, required: true })
  @ApiResponse({
    status: 200,
    description: '已解绑 GitHub 的管理员资料',
    schema: dataEnvelope(authenticatedUserSchema),
  })
  @ApiResponse({
    status: 400,
    description: '当前密码错误或未绑定 GitHub',
    schema: errorResponseSchema,
  })
  @ApiResponse({ status: 422, description: '密码字段无效', schema: errorResponseSchema })
  async unlinkGithub(ctx: HttpContext) {
    const { auth, request, response, serialize } = ctx
    const user = auth.getUserOrFail()
    const payload = await request.validateUsing(twoFactorValidator)
    const verifiedUser = await verifyUserCredentials(user.email, payload.password)

    if (!verifiedUser) {
      return response.badRequest({ message: '密码不正确' })
    }

    const identity = await GithubIdentity.findBy('userId', user.id)
    if (!identity) {
      return response.badRequest({ message: '当前账号未绑定 GitHub' })
    }

    await identity.delete()
    await recordAuditEvent(ctx, {
      actorUserId: user.id,
      action: 'account.github_unlinked',
      targetType: 'user',
      targetId: user.id,
    })

    return serialize(await this.profilePayload(user))
  }

  private async updateSecurity(
    ctx: HttpContext,
    verified: User,
    action: 'account.password_changed' | 'account.two_factor_disabled',
    update: (current: User) => void
  ) {
    const user = ctx.auth.getUserOrFail()
    await db.transaction(async (trx) => {
      const current = await User.query({ client: trx })
        .where('id', user.id)
        .forUpdate()
        .firstOrFail()
      if (
        current.disabledAt ||
        current.id !== verified.id ||
        current.password !== verified.password
      )
        throw { code: 'E_INVALID_CREDENTIALS', status: 401 }
      update(current)
      await current.save()
      const tokens = trx.from('auth_access_tokens').where('tokenable_id', user.id)
      if (user.currentAccessToken) tokens.whereNot('id', String(user.currentAccessToken.identifier))
      await tokens.delete()
      await recordAuditEvent(
        ctx,
        { actorUserId: user.id, action, targetType: 'user', targetId: user.id },
        trx
      )
    })
    await user.refresh()
  }

  private async profilePayload(user: User) {
    const [profile, githubIdentity, channelIdentities] = await Promise.all([
      loadUserAccess(user),
      GithubIdentity.findBy('userId', user.id),
      ChannelIdentity.query()
        .where('userId', user.id)
        .where('status', 'active')
        .select(['channel', 'boundAt']),
    ])
    profile.githubLinked = Boolean(githubIdentity)
    Object.assign(profile, {
      channelIdentities: channelIdentities.map((identity) => ({
        channel: identity.channel,
        boundAt: identity.boundAt.toISO(),
      })),
    })
    return UserTransformer.transform(profile)
  }
}
