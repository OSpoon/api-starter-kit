import type { HttpContext } from '@adonisjs/core/http'
import type { NextFn } from '@adonisjs/core/types/http'

import { recordAuditEvent } from '#services/audit_log'
import { isSuperAdmin } from '#services/super_admin_access'

export default class SuperAdminMiddleware {
  async handle(ctx: HttpContext, next: NextFn) {
    const user = ctx.auth.user
    if (!user || user.disabledAt || !(await isSuperAdmin(user))) {
      await recordAuditEvent(ctx, {
        actorUserId: user?.id ?? null,
        action: 'authorization.permission_denied',
        targetType: 'role',
        targetId: 'super-admin',
        outcome: 'denied',
        reasonCode: 'super_admin_required',
      })
      return ctx.response.forbidden({
        code: 'E_AUTH_UNAUTHORIZED',
        message: '仅超级管理员可执行此操作',
      })
    }

    return next()
  }
}
