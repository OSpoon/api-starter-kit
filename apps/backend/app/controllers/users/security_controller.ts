import type { HttpContext } from '@adonisjs/core/http'
import { ApiOperation, ApiResponse, ApiSecurity } from '@foadonis/openapi/decorators'

import { securitySchemas } from '#controllers/users/schemas'
import User from '#models/user'
import { generateInitialPassword } from '#security/user_credentials'
import { AccessControlMutationError, deleteManagedUser } from '#services/access_control_mutations'
import { recordAuditEvent } from '#services/audit_log'
import { isInternalUser } from '#services/channel_guest_principal'
import { isSuperAdmin } from '#services/super_admin_access'

import { dataEnvelope, errorResponseSchema } from '../../openapi/response_schemas.js'

@ApiSecurity('bearerAuth')
export default class UserSecurityController {
  @ApiOperation({
    summary: '重置用户密码',
    description: '生成新初始密码，并仅在此响应中披露一次。',
  })
  @ApiResponse({
    status: 200,
    description: '用户 ID 和仅披露一次的初始密码',
    schema: dataEnvelope(securitySchemas.resetPassword),
  })
  @ApiResponse({
    status: 400,
    description: '不能重置当前登录用户的密码',
    schema: errorResponseSchema,
  })
  @ApiResponse({
    status: 403,
    description: '目标用户不可由当前操作者管理',
    schema: errorResponseSchema,
  })
  @ApiResponse({ status: 404, description: '用户不存在', schema: errorResponseSchema })
  async resetPassword(ctx: HttpContext) {
    const { auth, params, response, serialize } = ctx
    const user = await User.findOrFail(params.id)
    if (isInternalUser(user)) {
      return response.forbidden({ message: '系统内部用户不可管理' })
    }
    const currentUser = auth.getUserOrFail()
    if (user.id === currentUser.id) {
      return response.badRequest({ message: '请通过个人资料页面修改当前账号的密码' })
    }
    if ((await isSuperAdmin(user)) && !(await isSuperAdmin(currentUser))) {
      return response.forbidden({ message: '仅超级管理员可以重置超级管理员的密码' })
    }
    const initialPassword = generateInitialPassword()
    user.password = initialPassword
    await user.save()
    await recordAuditEvent(ctx, {
      actorUserId: currentUser.id,
      action: 'user.password_reset',
      targetType: 'user',
      targetId: user.id,
    })
    return serialize({ id: user.id, initialPassword })
  }

  @ApiOperation({
    summary: '删除用户',
    description: '删除指定用户及其关联授权。不能删除当前登录用户。',
  })
  @ApiResponse({
    status: 200,
    description: '用户删除结果',
    schema: dataEnvelope(securitySchemas.destroy),
  })
  @ApiResponse({ status: 400, description: '不能删除当前登录用户', schema: errorResponseSchema })
  @ApiResponse({
    status: 403,
    description: '目标用户不可由当前操作者删除',
    schema: errorResponseSchema,
  })
  @ApiResponse({ status: 404, description: '用户不存在', schema: errorResponseSchema })
  @ApiResponse({
    status: 409,
    description: '不能删除最后一名启用的超级管理员',
    schema: errorResponseSchema,
  })
  async destroy(ctx: HttpContext) {
    const { auth, params, response, serialize } = ctx
    const user = await User.findOrFail(params.id)
    if (isInternalUser(user)) {
      return response.forbidden({ message: '系统内部用户不可管理' })
    }
    const currentUser = auth.getUserOrFail()
    if (user.id === currentUser.id) return response.badRequest({ message: '不能删除当前登录账号' })
    try {
      await deleteManagedUser({
        ctx,
        actorUserId: currentUser.id,
        userId: user.id,
        source: 'api',
      })
    } catch (error) {
      if (
        error instanceof AccessControlMutationError &&
        (error.code === 'super_admin_target_forbidden' || error.code === 'inactive_actor')
      ) {
        return response.forbidden({ message: error.message })
      }
      if (
        error instanceof AccessControlMutationError &&
        error.code === 'last_enabled_super_admin'
      ) {
        return response.conflict({ message: error.message })
      }
      throw error
    }
    return serialize({ id: user.id, deleted: true })
  }
}
