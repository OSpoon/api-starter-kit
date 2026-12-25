import type { HttpContext } from '@adonisjs/core/http'
import db from '@adonisjs/lucid/services/db'
import { ApiBody, ApiOperation, ApiResponse, ApiSecurity } from '@foadonis/openapi/decorators'
import { DateTime } from 'luxon'

import { accessTokensSchemas } from '#controllers/access_tokens/schemas'
import { isTurnstileEnabled, verifyTurnstileToken } from '#integrations/turnstile'
import User from '#models/user'
import { createTwoFactorTempToken } from '#security/two_factor_token'
import { issueLoginToken, verifyUserCredentials } from '#security/user_credentials'
import { recordAuditEvent } from '#services/audit_log'
import { loadUserAccess } from '#services/user_access'
import UserTransformer from '#transformers/user_transformer'
import { loginValidator } from '#validators/user'

import { dataEnvelope, errorResponseSchema } from '../../openapi/response_schemas.js'

const INVALID_CREDENTIALS = { code: 'E_INVALID_CREDENTIALS', status: 401 }
const MAX_FAILED_LOGIN_ATTEMPTS = 5
const LOCKOUT_DURATION_MINUTES = 15

export default class AccessTokensController {
  @ApiOperation({
    summary: '管理员登录',
    description:
      '使用管理员邮箱和密码登录。若已启用 2FA，会返回临时 token 并要求继续完成 2FA 验证。',
  })
  @ApiBody({ type: () => loginValidator, required: true })
  @ApiResponse({
    status: 200,
    description: '访问 token 或 2FA 临时凭据；只会返回其中一种',
    schema: dataEnvelope(accessTokensSchemas.store),
  })
  @ApiResponse({ status: 401, description: '账号或密码错误', schema: errorResponseSchema })
  @ApiResponse({ status: 403, description: 'Turnstile 验证失败', schema: errorResponseSchema })
  @ApiResponse({ status: 422, description: '登录字段无效', schema: errorResponseSchema })
  async store(ctx: HttpContext) {
    const { request, serialize } = ctx
    const { email, password, turnstileToken } = await request.validateUsing(loginValidator)

    if (isTurnstileEnabled() && !(await verifyTurnstileToken(turnstileToken ?? '', request.ip()))) {
      await recordAuditEvent(ctx, {
        actorUserId: null,
        actorType: 'anonymous',
        action: 'auth.login_rejected',
        targetType: 'authentication',
        outcome: 'denied',
        reasonCode: 'turnstile_failed',
      })
      throw { code: 'E_TURNSTILE_FAILED', status: 403 }
    }

    const userRecord = await User.findBy('email', email)

    if (userRecord?.disabledAt) {
      await recordAuditEvent(ctx, {
        actorUserId: null,
        actorType: 'anonymous',
        action: 'auth.login_rejected',
        targetType: 'user',
        targetId: userRecord.id,
        outcome: 'denied',
        reasonCode: 'account_disabled',
      })
      throw { code: 'E_ACCOUNT_DISABLED', status: 401 }
    }

    if (userRecord?.lockedUntil && userRecord.lockedUntil > DateTime.now()) {
      await recordAuditEvent(ctx, {
        actorUserId: null,
        actorType: 'anonymous',
        action: 'auth.login_rejected',
        targetType: 'user',
        targetId: userRecord.id,
        outcome: 'denied',
        reasonCode: 'account_locked',
      })
      throw { code: 'E_ACCOUNT_LOCKED', status: 401 }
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
      })
      throw INVALID_CREDENTIALS
    }

    let requiresPasswordChange = false
    const passwordBaseDate = user.passwordChangedAt ?? user.createdAt
    if (passwordBaseDate) {
      const daysSinceChange = DateTime.now().diff(passwordBaseDate, 'days').days
      if (daysSinceChange > 90) {
        requiresPasswordChange = true
      }
    }

    if (user.twoFactorEnabled) {
      await recordAuditEvent(ctx, {
        actorUserId: user.id,
        action: 'auth.login_challenged',
        targetType: 'user',
        targetId: user.id,
        outcome: 'attempted',
        reasonCode: 'two_factor_required',
      })
      return serialize({
        requiresTwoFactor: true,
        tempToken: createTwoFactorTempToken(user.id, user.passwordChangedAt?.toMillis() ?? null),
        requiresPasswordChange,
      })
    }

    const token = await issueLoginToken(user)
    await recordAuditEvent(ctx, {
      actorUserId: user.id,
      action: 'auth.login_succeeded',
      targetType: 'user',
      targetId: user.id,
    })

    return serialize({
      user: UserTransformer.transform(await loadUserAccess(user)),
      token: token.value!.release(),
      requiresPasswordChange,
    })
  }

  @ApiSecurity('bearerAuth')
  @ApiOperation({
    summary: '退出登录',
    description: '删除当前访问 token。',
  })
  @ApiResponse({
    status: 200,
    description: '退出成功',
    schema: accessTokensSchemas.destroy,
  })
  async destroy(ctx: HttpContext) {
    const { auth } = ctx
    const user = auth.getUserOrFail()
    if (user.currentAccessToken) {
      await User.accessTokens.delete(user, user.currentAccessToken.identifier)
    }

    await recordAuditEvent(ctx, {
      actorUserId: user.id,
      action: 'auth.logout_succeeded',
      targetType: 'user',
      targetId: user.id,
    })

    return {
      message: 'Logged out successfully',
    }
  }
}
