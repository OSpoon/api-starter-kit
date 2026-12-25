import type { HttpContext } from '@adonisjs/core/http'
import { ApiBody, ApiOperation, ApiResponse } from '@foadonis/openapi/decorators'

import { loginSchemas } from '#controllers/github_oauth/schemas'
import { isTurnstileEnabled, verifyTurnstileToken } from '#integrations/turnstile'
import User from '#models/user'
import { createTwoFactorTempToken } from '#security/two_factor_token'
import { issueLoginToken, verifyUserCredentials } from '#security/user_credentials'
import { recordAuditEvent } from '#services/audit_log'
import {
  consumeGithubLoginChallenge,
  consumeGithubLoginExchange,
  githubOAuthErrors,
  linkGithubIdentity,
  readGithubLoginChallenge,
} from '#services/github_oauth'
import { loadUserAccess } from '#services/user_access'
import UserTransformer from '#transformers/user_transformer'
import { githubLoginCompletionValidator } from '#validators/user'

import { dataEnvelope, errorResponseSchema } from '../../openapi/response_schemas.js'

const SESSION_LOGIN_CHALLENGE_KEY = 'github_login_challenge'
const SESSION_LOGIN_EXCHANGE_KEY = 'github_login_exchange'

export default class GithubOauthLoginController {
  @ApiOperation({ summary: '验证本地账号并完成 GitHub 登录绑定' })
  @ApiBody({ type: () => githubLoginCompletionValidator, required: true })
  @ApiResponse({
    status: 200,
    description: '返回访问 Token，或要求完成 2FA 的临时凭据。',
    schema: dataEnvelope(loginSchemas.complete),
  })
  @ApiResponse({ status: 401, description: '本地账号密码无效', schema: errorResponseSchema })
  @ApiResponse({ status: 403, description: 'Turnstile 验证失败', schema: errorResponseSchema })
  @ApiResponse({ status: 422, description: '请求字段无效', schema: errorResponseSchema })
  async complete(ctx: HttpContext) {
    const { request, session, serialize } = ctx
    const payload = await request.validateUsing(githubLoginCompletionValidator)
    if (
      isTurnstileEnabled() &&
      !(await verifyTurnstileToken(payload.turnstileToken ?? '', request.ip()))
    ) {
      await recordAuditEvent(ctx, {
        actorUserId: null,
        actorType: 'anonymous',
        action: 'auth.login_rejected',
        targetType: 'authentication',
        outcome: 'denied',
        reasonCode: 'turnstile_failed',
        metadata: { authenticationMethod: 'github' },
      })
      throw { code: 'E_TURNSTILE_FAILED', status: 403 }
    }
    const challengeCode =
      payload.code || (session.get(SESSION_LOGIN_CHALLENGE_KEY) as string | undefined)
    if (!challengeCode) {
      await recordAuditEvent(ctx, {
        actorUserId: null,
        actorType: 'anonymous',
        action: 'auth.login_rejected',
        targetType: 'authentication',
        outcome: 'denied',
        reasonCode: 'invalid_exchange',
        metadata: { authenticationMethod: 'github' },
      })
      throw githubOAuthErrors.invalidExchange
    }
    const { identity } = await readGithubLoginChallenge(challengeCode)
    const user = await User.findBy('email', payload.email)
    if (!user || user.disabledAt) {
      await recordAuditEvent(ctx, {
        actorUserId: null,
        actorType: 'anonymous',
        action: 'auth.login_rejected',
        targetType: 'authentication',
        outcome: 'denied',
        reasonCode: 'account_not_linked',
        metadata: { authenticationMethod: 'github' },
      })
      throw githubOAuthErrors.accountNotLinked
    }
    const verifiedUser = await verifyUserCredentials(user.email, payload.password)
    if (!verifiedUser) {
      await recordAuditEvent(ctx, {
        actorUserId: null,
        actorType: 'anonymous',
        action: 'auth.login_rejected',
        targetType: 'user',
        targetId: user.id,
        outcome: 'failure',
        reasonCode: 'invalid_credentials',
        metadata: { authenticationMethod: 'github' },
      })
      throw { code: 'E_INVALID_CREDENTIALS', status: 401 }
    }
    await consumeGithubLoginChallenge(challengeCode)
    session.forget(SESSION_LOGIN_CHALLENGE_KEY)
    await linkGithubIdentity(user, identity)

    if (user.twoFactorEnabled) {
      await recordAuditEvent(ctx, {
        actorUserId: user.id,
        action: 'auth.login_challenged',
        targetType: 'user',
        targetId: user.id,
        outcome: 'attempted',
        reasonCode: 'two_factor_required',
        metadata: { authenticationMethod: 'github' },
      })
      return serialize({
        requiresTwoFactor: true,
        tempToken: createTwoFactorTempToken(user.id, user.passwordChangedAt?.toMillis() ?? null),
        requiresPasswordChange: false,
      })
    }
    const token = await issueLoginToken(user)
    await recordAuditEvent(ctx, {
      actorUserId: user.id,
      action: 'auth.login_succeeded',
      targetType: 'user',
      targetId: user.id,
      metadata: { authenticationMethod: 'github' },
    })
    return serialize({
      user: UserTransformer.transform(await loadUserAccess(user)),
      token: token.value!.release(),
      requiresPasswordChange: false,
    })
  }

  @ApiOperation({ summary: '兑换 GitHub 授权登录凭据' })
  @ApiBody({
    required: false,
    schema: loginSchemas.exchangeBody,
  })
  @ApiResponse({
    status: 200,
    description: '返回访问 Token，或要求完成 2FA 的临时凭据。',
    schema: dataEnvelope(loginSchemas.exchange),
  })
  @ApiResponse({
    status: 400,
    description: 'GitHub 授权凭据无效或已过期',
    schema: errorResponseSchema,
  })
  async exchange({ request, session, serialize }: HttpContext) {
    const requestCode = request.input('code')
    const code =
      (typeof requestCode === 'string' && requestCode) ||
      (session.get(SESSION_LOGIN_EXCHANGE_KEY) as string | undefined)
    if (typeof code !== 'string' || !code) {
      throw githubOAuthErrors.invalidExchange
    }
    const user = await consumeGithubLoginExchange(code)
    session.forget(SESSION_LOGIN_EXCHANGE_KEY)
    if (user.twoFactorEnabled) {
      return serialize({
        requiresTwoFactor: true,
        tempToken: createTwoFactorTempToken(user.id, user.passwordChangedAt?.toMillis() ?? null),
        requiresPasswordChange: false,
      })
    }
    const token = await issueLoginToken(user)
    return serialize({
      user: UserTransformer.transform(await loadUserAccess(user)),
      token: token.value!.release(),
      requiresPasswordChange: false,
    })
  }
}
