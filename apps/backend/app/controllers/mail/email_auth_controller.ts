import type { HttpContext } from '@adonisjs/core/http'
import logger from '@adonisjs/core/services/logger'
import db from '@adonisjs/lucid/services/db'
import { ApiBody, ApiOperation, ApiResponse, ApiSecurity } from '@foadonis/openapi/decorators'
import { DateTime } from 'luxon'

import { appName, appUrl } from '#config/app'
import User from '#models/user'
import { recordAuditEvent } from '#services/audit_log'
import { isInternalUser } from '#services/channel_guest_principal'
import {
  consumeEmailActionToken,
  EMAIL_VERIFICATION_EXPIRES_MINUTES,
  InvalidEmailActionTokenError,
  issueEmailActionToken,
  PASSWORD_RESET_EXPIRES_MINUTES,
} from '#services/email_auth_token_service'
import { MailNotConfiguredError, sendTemplatedMail } from '#services/mail_service'
import env from '#start/env'
import {
  forgotPasswordValidator,
  resetPasswordValidator,
  verifyEmailValidator,
} from '#validators/mail'

import { dataEnvelope, errorResponseSchema } from '../../openapi/response_schemas.js'

function resolveFrontendOrigin() {
  const corsOrigin = env.get('CORS_ORIGIN')?.split(',')[0]?.trim()
  return (corsOrigin || appUrl).replace(/\/+$/, '')
}

export default class EmailAuthController {
  @ApiOperation({
    summary: '申请重置密码邮件',
    description: '无论邮箱是否存在均返回通用成功提示，避免泄露账号存在性。',
  })
  @ApiBody({
    required: true,
    schema: {
      type: 'object',
      required: ['email'],
      properties: { email: { type: 'string', format: 'email', maxLength: 254 } },
    },
  })
  @ApiResponse({
    status: 200,
    description: '已受理重置请求',
    schema: dataEnvelope({
      type: 'object',
      required: ['accepted'],
      properties: { accepted: { type: 'boolean' } },
    }),
  })
  async forgotPassword(ctx: HttpContext) {
    const { request, serialize } = ctx
    const { email } = await request.validateUsing(forgotPasswordValidator)
    const user = await User.findBy('email', email.toLowerCase())

    if (user && !user.disabledAt && !isInternalUser(user)) {
      try {
        const { rawToken } = await issueEmailActionToken({
          userId: user.id,
          email: user.email,
          purpose: 'password_reset',
          expiresMinutes: PASSWORD_RESET_EXPIRES_MINUTES,
        })
        const actionUrl = `${resolveFrontendOrigin()}/reset-password?token=${encodeURIComponent(rawToken)}`
        await sendTemplatedMail({
          to: user.email,
          templateCode: 'password_reset',
          variables: {
            appName,
            userName: user.fullName || user.email,
            actionUrl,
            expiresMinutes: PASSWORD_RESET_EXPIRES_MINUTES,
          },
        })
        await recordAuditEvent(ctx, {
          actorUserId: user.id,
          action: 'auth.password_reset_requested',
          targetType: 'user',
          targetId: user.id,
          outcome: 'success',
        })
      } catch (error) {
        logger.warn({ err: error, userId: user.id }, 'Password reset email could not be delivered')
      }
    }

    return serialize({ accepted: true })
  }

  @ApiOperation({
    summary: '通过邮件令牌重置密码',
    description: '成功后更新密码并吊销该用户现有全部登录令牌。',
  })
  @ApiBody({
    required: true,
    schema: {
      type: 'object',
      required: ['token', 'password', 'passwordConfirmation'],
      properties: {
        token: { type: 'string', minLength: 16, maxLength: 256 },
        password: { type: 'string' },
        passwordConfirmation: { type: 'string' },
      },
    },
  })
  @ApiResponse({
    status: 200,
    description: '密码重置成功',
    schema: dataEnvelope({
      type: 'object',
      required: ['reset'],
      properties: { reset: { type: 'boolean' } },
    }),
  })
  @ApiResponse({
    status: 422,
    description: '令牌无效/过期或密码不符合要求',
    schema: errorResponseSchema,
  })
  async resetPassword(ctx: HttpContext) {
    const { request, response, serialize } = ctx
    const payload = await request.validateUsing(resetPasswordValidator)

    try {
      const { user } = await consumeEmailActionToken({
        rawToken: payload.token,
        purpose: 'password_reset',
      })
      user.password = payload.password
      user.passwordChangedAt = DateTime.utc()
      user.failedLoginAttempts = 0
      user.lockedUntil = null
      await user.save()
      await db.from('auth_access_tokens').where('tokenable_id', user.id).delete()
      await recordAuditEvent(ctx, {
        actorUserId: user.id,
        action: 'auth.password_reset_completed',
        targetType: 'user',
        targetId: user.id,
        outcome: 'success',
      })
      return serialize({ reset: true })
    } catch (error) {
      if (error instanceof InvalidEmailActionTokenError) {
        return response.unprocessableEntity({ message: error.message })
      }
      throw error
    }
  }

  @ApiSecurity('bearerAuth')
  @ApiOperation({ summary: '发送当前账号的邮箱验证邮件' })
  @ApiResponse({
    status: 200,
    description: '验证邮件已发送',
    schema: dataEnvelope({
      type: 'object',
      required: ['sent'],
      properties: { sent: { type: 'boolean' } },
    }),
  })
  @ApiResponse({
    status: 422,
    description: '邮箱已验证或邮件服务未配置',
    schema: errorResponseSchema,
  })
  async sendVerification(ctx: HttpContext) {
    const { auth, response, serialize } = ctx
    const user = auth.getUserOrFail()
    if (user.emailVerifiedAt) {
      return response.unprocessableEntity({ message: '当前邮箱已完成验证' })
    }
    try {
      const { rawToken } = await issueEmailActionToken({
        userId: user.id,
        email: user.email,
        purpose: 'email_verification',
        expiresMinutes: EMAIL_VERIFICATION_EXPIRES_MINUTES,
      })
      const actionUrl = `${resolveFrontendOrigin()}/verify-email?token=${encodeURIComponent(rawToken)}`
      await sendTemplatedMail({
        to: user.email,
        templateCode: 'email_verification',
        variables: {
          appName,
          userName: user.fullName || user.email,
          actionUrl,
          expiresMinutes: EMAIL_VERIFICATION_EXPIRES_MINUTES,
        },
      })
      await recordAuditEvent(ctx, {
        actorUserId: user.id,
        action: 'account.email_verification_sent',
        targetType: 'user',
        targetId: user.id,
        outcome: 'success',
      })
      return serialize({ sent: true })
    } catch (error) {
      if (error instanceof MailNotConfiguredError) {
        return response.unprocessableEntity({ message: error.message })
      }
      return response.unprocessableEntity({
        message: error instanceof Error ? `发送验证邮件失败：${error.message}` : '发送验证邮件失败',
      })
    }
  }

  @ApiOperation({ summary: '通过邮件令牌验证邮箱地址' })
  @ApiBody({
    required: true,
    schema: {
      type: 'object',
      required: ['token'],
      properties: { token: { type: 'string', minLength: 16, maxLength: 256 } },
    },
  })
  @ApiResponse({
    status: 200,
    description: '邮箱验证成功',
    schema: dataEnvelope({
      type: 'object',
      required: ['verified'],
      properties: { verified: { type: 'boolean' } },
    }),
  })
  @ApiResponse({ status: 422, description: '令牌无效或已过期', schema: errorResponseSchema })
  async verifyEmail(ctx: HttpContext) {
    const { request, response, serialize } = ctx
    const payload = await request.validateUsing(verifyEmailValidator)

    try {
      const { user } = await consumeEmailActionToken({
        rawToken: payload.token,
        purpose: 'email_verification',
      })
      if (!user.emailVerifiedAt) {
        user.emailVerifiedAt = DateTime.utc()
        await user.save()
      }
      await recordAuditEvent(ctx, {
        actorUserId: user.id,
        action: 'account.email_verified',
        targetType: 'user',
        targetId: user.id,
        outcome: 'success',
      })
      return serialize({ verified: true })
    } catch (error) {
      if (error instanceof InvalidEmailActionTokenError) {
        return response.unprocessableEntity({ message: error.message })
      }
      throw error
    }
  }
}
