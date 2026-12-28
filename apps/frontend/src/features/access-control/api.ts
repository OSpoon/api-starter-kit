import { type PaginatedPage, readItem } from '@api-starter-kit/api-client/api-types'
import { tuyau, tuyauAuthHeaders, unwrapTuyau } from '@api-starter-kit/api-client/tuyau'

export interface SystemRole {
  id: number
  code: string
  name: string
  description: string | null
  isSystem: boolean
  permissionIds: number[]
  userCount: number
}

export interface SystemPermission {
  id: number
  code: string
  name: string
  groupName: string
  description: string | null
  isSystem: boolean
  roleCount: number
  roles?: Array<{ id: number; code: string; name: string }>
}

export interface SystemUser {
  id: number
  fullName: string | null
  email: string
  roles: Array<{ id: number; code: string; name: string }>
  permissions: string[]
  twoFactorEnabled: boolean
  disabledAt?: string | null
  lockedUntil?: string | null
  passwordChangedAt?: string | null
  monthlyAiTokenLimit?: number | null
  monthlyAiBudgetUsd?: number | null
}

export interface AuditLogEntry {
  id: number
  action: string
  targetType: string
  targetId: string | null
  eventVersion: number
  actorType: string
  source: string
  outcome: string
  reasonCode: string | null
  metadata: Record<string, unknown> | null
  ipAddress: string | null
  userAgent: string | null
  requestId: string | null
  traceId: string | null
  requestMethod: string | null
  requestRoute: string | null
  createdAt: string
  actor: { id: number; fullName: string | null; email: string } | null
}

export type AuditLogPage = PaginatedPage<AuditLogEntry>
export interface AuditLogFilters {
  action?: string
  targetType?: string
  targetId?: string
  actorName?: string
  actorEmail?: string
  source?: string[]
  outcome?: string[]
  actorType?: string[]
}
export type SystemPage<T> = PaginatedPage<T>
export type SystemRoleOption = Pick<SystemRole, 'id' | 'code' | 'name'>
export type SystemPermissionOption = Pick<SystemPermission, 'id' | 'code' | 'name' | 'groupName'>

export type SystemUserListFilters = {
  fullName?: string
  email?: string
  roleIds?: string[]
  channels?: string[]
}

export async function listSystemUsers(
  token: string | null,
  page = 1,
  filters: SystemUserListFilters = {}
) {
  const query: Record<string, string | number> = { page, limit: 20 }
  if (filters.fullName?.trim()) query.fullName = filters.fullName.trim()
  if (filters.email?.trim()) query.email = filters.email.trim()
  if (filters.roleIds?.length) query.roleIds = filters.roleIds.join(',')
  if (filters.channels?.length) query.channels = filters.channels.join(',')
  const response = await unwrapTuyau(
    tuyau.api.users.index({ query, headers: tuyauAuthHeaders(token) })
  )
  return readItem(response as unknown as SystemPage<SystemUser>)
}

export type SystemUserPayload = {
  fullName: string
  email: string
  roleIds: number[]
  monthlyAiTokenLimit?: number | null
  monthlyAiBudgetUsd?: number | null
}

export type CreatedSystemUser = { user: SystemUser; initialPassword: string }

export async function createSystemUser(token: string | null, payload: SystemUserPayload) {
  const response = await unwrapTuyau(
    tuyau.api.users.store({ body: payload, headers: tuyauAuthHeaders(token) })
  )
  return readItem(response as unknown as CreatedSystemUser)
}

export async function updateSystemUser(
  token: string | null,
  id: number,
  payload: SystemUserPayload
) {
  const response = await unwrapTuyau(
    tuyau.api.users.update({ params: { id }, body: payload, headers: tuyauAuthHeaders(token) })
  )
  return readItem(response as unknown as SystemUser)
}

export async function deleteSystemUser(token: string | null, id: number) {
  const response = await unwrapTuyau(
    tuyau.api.userSecurity.destroy({ params: { id }, headers: tuyauAuthHeaders(token) })
  )
  return readItem(response as unknown as { id: number; deleted: boolean })
}

export async function resetSystemUserPassword(token: string | null, id: number) {
  const response = await unwrapTuyau(
    tuyau.api.userSecurity.resetPassword({ params: { id }, headers: tuyauAuthHeaders(token) })
  )
  return readItem(response as unknown as { id: number; initialPassword: string })
}

export async function setSystemUserStatus(token: string | null, id: number, disabled: boolean) {
  const response = await unwrapTuyau(
    tuyau.api.userSecurity.setStatus({
      params: { id },
      body: { disabled },
      headers: tuyauAuthHeaders(token),
    })
  )
  return readItem(response as unknown as { id: number; disabled: boolean })
}

export type SystemRoleListFilters = { code?: string; name?: string; description?: string }

export async function listSystemRoles(
  token: string | null,
  page = 1,
  filters: SystemRoleListFilters = {}
) {
  const query: Record<string, string | number> = { page, limit: 20 }
  if (filters.code?.trim()) query.code = filters.code.trim()
  if (filters.name?.trim()) query.name = filters.name.trim()
  if (filters.description?.trim()) query.description = filters.description.trim()
  const response = await unwrapTuyau(
    tuyau.api.roles.index({ query, headers: tuyauAuthHeaders(token) })
  )
  return readItem(response as unknown as SystemPage<SystemRole>)
}

export async function listSystemRoleCatalog(token: string | null) {
  const response = await unwrapTuyau(tuyau.api.roles.catalog({ headers: tuyauAuthHeaders(token) }))
  return readItem(response as unknown as SystemRoleOption[])
}

export async function createSystemRole(
  token: string | null,
  payload: { code: string; name: string; description: string; permissionIds: number[] }
) {
  const response = await unwrapTuyau(
    tuyau.api.roles.store({ body: payload, headers: tuyauAuthHeaders(token) })
  )
  return readItem(response as unknown as SystemRole)
}

export async function updateSystemRole(
  token: string | null,
  id: number,
  payload: { name: string; description: string; permissionIds: number[] }
) {
  const response = await unwrapTuyau(
    tuyau.api.roles.update({ params: { id }, body: payload, headers: tuyauAuthHeaders(token) })
  )
  return readItem(response as unknown as SystemRole)
}

export async function deleteSystemRole(token: string | null, id: number) {
  const response = await unwrapTuyau(
    tuyau.api.roles.destroy({ params: { id }, headers: tuyauAuthHeaders(token) })
  )
  return readItem(response as unknown as { id: number; deleted: boolean })
}

export type SystemPermissionListFilters = {
  code?: string
  name?: string
  description?: string
  groupName?: string
  groupNames?: string[]
}

export async function listSystemPermissions(
  token: string | null,
  page = 1,
  filters: SystemPermissionListFilters = {}
) {
  const query: Record<string, string | number> = { page, limit: 20 }
  if (filters.code?.trim()) query.code = filters.code.trim()
  if (filters.name?.trim()) query.name = filters.name.trim()
  if (filters.description?.trim()) query.description = filters.description.trim()
  if (filters.groupNames?.length) query.groupNames = filters.groupNames.join(',')
  else if (filters.groupName?.trim()) query.groupName = filters.groupName.trim()
  const response = await unwrapTuyau(
    tuyau.api.permissions.index({ query, headers: tuyauAuthHeaders(token) })
  )
  return readItem(response as unknown as SystemPage<SystemPermission>)
}

export async function listSystemPermissionCatalog(token: string | null) {
  const response = await unwrapTuyau(
    tuyau.api.permissions.catalog({ headers: tuyauAuthHeaders(token) })
  )
  return readItem(response as unknown as SystemPermissionOption[])
}

export async function listAuditLogs(token: string | null, page = 1, filters: AuditLogFilters = {}) {
  const query: Record<string, string | number> = { page, limit: 20 }
  if (filters.action?.trim()) query.action = filters.action.trim()
  if (filters.targetType?.trim()) query.targetType = filters.targetType.trim()
  if (filters.targetId?.trim()) query.targetId = filters.targetId.trim()
  if (filters.actorName?.trim()) query.actorName = filters.actorName.trim()
  if (filters.actorEmail?.trim()) query.actorEmail = filters.actorEmail.trim()
  if (filters.source?.length) query.source = filters.source.join(',')
  if (filters.outcome?.length) query.outcome = filters.outcome.join(',')
  if (filters.actorType?.length) query.actorType = filters.actorType.join(',')
  const response = await unwrapTuyau(
    tuyau.api.auditLogs.index({ query, headers: tuyauAuthHeaders(token) })
  )
  return readItem(response as unknown as AuditLogPage)
}
