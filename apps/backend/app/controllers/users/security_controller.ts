import type { HttpContext } from '@adonisjs/core/http'
import { ApiBody, ApiOperation, ApiResponse, ApiSecurity } from '@foadonis/openapi/decorators'

import { securitySchemas } from '#controllers/users/schemas'
import User from '#models/user'
import { generateInitialPassword } from '#security/user_credentials'
import {
  AccessControlMutationError,
  deleteManagedUser,
  resetManagedUserPassword,
  setManagedUserDisabled,
} from '#services/access_control_mutations'
import { isInternalUser } from '#services/channel_guest_principal'
import { updateManagedUserStatusValidator } from '#validators/rbac'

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
    const initialPassword = generateInitialPassword()
    try {
      await resetManagedUserPassword({
        ctx,
        actorUserId: currentUser.id,
        userId: user.id,
        initialPassword,
        source: 'api',
      })
    } catch (error) {
      if (
        error instanceof AccessControlMutationError &&
        (error.code === 'super_admin_target_forbidden' ||
          error.code === 'inactive_actor' ||
          error.code === 'protected_user')
      ) {
        return response.forbidden({ message: error.message })
      }
      throw error
    }
    return serialize({ id: user.id, initialPassword })
  }

  @ApiOperation({
    summary: '启用或停用用户',
    description: '更新用户启用状态；停用时会吊销该用户所有访问令牌。',
  })
  @ApiBody({ type: () => updateManagedUserStatusValidator, required: true })
  @ApiResponse({
    status: 200,
    description: '更新后的用户状态',
    schema: dataEnvelope(securitySchemas.setStatus),
  })
  @ApiResponse({
    status: 403,
    description: '目标用户不可由当前操作者管理',
    schema: errorResponseSchema,
  })
  @ApiResponse({ status: 404, description: '用户不存在', schema: errorResponseSchema })
  @ApiResponse({
    status: 409,
    description: '不能停用最后一名启用的超级管理员',
    schema: errorResponseSchema,
  })
  @ApiResponse({ status: 422, description: '请求参数无效', schema: errorResponseSchema })
  async setStatus(ctx: HttpContext) {
    const { auth, params, request, response, serialize } = ctx
    const user = await User.findOrFail(params.id)
    if (isInternalUser(user)) {
      return response.forbidden({ message: '系统内部用户不可管理' })
    }
    const payload = await request.validateUsing(updateManagedUserStatusValidator)
    try {
      await setManagedUserDisabled({
        ctx,
        actorUserId: auth.getUserOrFail().id,
        userId: user.id,
        disabled: payload.disabled,
        source: 'api',
      })
    } catch (error) {
      if (
        error instanceof AccessControlMutationError &&
        (error.code === 'super_admin_target_forbidden' ||
          error.code === 'inactive_actor' ||
          error.code === 'protected_user')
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
    return serialize({ id: user.id, disabled: payload.disabled })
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
