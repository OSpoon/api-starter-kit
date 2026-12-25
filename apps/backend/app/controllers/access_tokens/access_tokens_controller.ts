import type { HttpContext } from '@adonisjs/core/http'
import { ApiBody, ApiOperation, ApiResponse, ApiSecurity } from '@foadonis/openapi/decorators'
import { DateTime } from 'luxon'

import { accessTokensSchemas } from '#controllers/access_tokens/schemas'
import { isTurnstileEnabled, verifyTurnstileToken } from '#integrations/turnstile'
import User from '#models/user'
import { createTwoFactorTempToken } from '#security/two_factor_token'
import { issueLoginToken, verifyLoginPassword } from '#security/user_credentials'
import { recordAuditEvent } from '#services/audit_log'
import { loadUserAccess } from '#services/user_access'
import UserTransformer from '#transformers/user_transformer'
import { loginValidator } from '#validators/user'

import { dataEnvelope, errorResponseSchema } from '../../openapi/response_schemas.js'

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

    const user = await verifyLoginPassword(ctx, email, password)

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
