/* eslint-disable prettier/prettier */
/// <reference path="../manifest.d.ts" />

import type { ExtractBody, ExtractErrorResponse, ExtractQuery, ExtractQueryForGet, ExtractResponse } from '@tuyau/core/types'
import type { InferInput, SimpleError } from '@vinejs/vine/types'

export type ParamValue = string | number | bigint | boolean

export interface Registry {
  'health.show': {
    methods: ["GET","HEAD"]
    pattern: '/api/v1/health'
    types: {
      body: {}
      paramsTuple: []
      params: {}
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/health/health_controller').default['show']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/health/health_controller').default['show']>>>
    }
  }
  'health.ready': {
    methods: ["GET","HEAD"]
    pattern: '/api/v1/health/ready'
    types: {
      body: {}
      paramsTuple: []
      params: {}
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/health/health_controller').default['ready']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/health/health_controller').default['ready']>>>
    }
  }
  'health.metrics': {
    methods: ["GET","HEAD"]
    pattern: '/api/v1/metrics'
    types: {
      body: {}
      paramsTuple: []
      params: {}
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/health/health_controller').default['metrics']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/health/health_controller').default['metrics']>>>
    }
  }
  'openapi.html': {
    methods: ["GET","HEAD"]
    pattern: '/api-docs'
    types: {
      body: {}
      paramsTuple: []
      params: {}
      query: {}
      response: unknown
      errorResponse: unknown
    }
  }
  'openapi.json': {
    methods: ["GET","HEAD"]
    pattern: '/api-docs.json'
    types: {
      body: {}
      paramsTuple: []
      params: {}
      query: {}
      response: unknown
      errorResponse: unknown
    }
  }
  'openapi.yaml': {
    methods: ["GET","HEAD"]
    pattern: '/api-docs.yaml'
    types: {
      body: {}
      paramsTuple: []
      params: {}
      query: {}
      response: unknown
      errorResponse: unknown
    }
  }
  'auth.signup': {
    methods: ["POST"]
    pattern: '/api/v1/auth/signup'
    types: {
      body: {}
      paramsTuple: []
      params: {}
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/new_account/new_account_controller').default['store']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/new_account/new_account_controller').default['store']>>>
    }
  }
  'auth.login': {
    methods: ["POST"]
    pattern: '/api/v1/auth/login'
    types: {
      body: ExtractBody<InferInput<(typeof import('#validators/user').loginValidator)>>
      paramsTuple: []
      params: {}
      query: ExtractQuery<InferInput<(typeof import('#validators/user').loginValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/access_tokens/access_tokens_controller').default['store']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/access_tokens/access_tokens_controller').default['store']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'auth.github.redirect': {
    methods: ["GET","HEAD"]
    pattern: '/api/v1/auth/github'
    types: {
      body: {}
      paramsTuple: []
      params: {}
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/github_oauth/github_oauth_controller').default['redirect']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/github_oauth/github_oauth_controller').default['redirect']>>>
    }
  }
  'auth.github.callback': {
    methods: ["GET","HEAD"]
    pattern: '/api/v1/auth/github/callback'
    types: {
      body: {}
      paramsTuple: []
      params: {}
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/github_oauth/github_oauth_controller').default['callback']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/github_oauth/github_oauth_controller').default['callback']>>>
    }
  }
  'auth.github.exchange': {
    methods: ["POST"]
    pattern: '/api/v1/auth/github/exchange'
    types: {
      body: {}
      paramsTuple: []
      params: {}
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/github_oauth/login_controller').default['exchange']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/github_oauth/login_controller').default['exchange']>>>
    }
  }
  'auth.github.complete': {
    methods: ["POST"]
    pattern: '/api/v1/auth/github/complete'
    types: {
      body: ExtractBody<InferInput<(typeof import('#validators/user').githubLoginCompletionValidator)>>
      paramsTuple: []
      params: {}
      query: ExtractQuery<InferInput<(typeof import('#validators/user').githubLoginCompletionValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/github_oauth/login_controller').default['complete']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/github_oauth/login_controller').default['complete']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'auth.two_factor.verify': {
    methods: ["POST"]
    pattern: '/api/v1/auth/2fa/verify'
    types: {
      body: ExtractBody<InferInput<(typeof import('#validators/user').verifyTwoFactorValidator)>>
      paramsTuple: []
      params: {}
      query: ExtractQuery<InferInput<(typeof import('#validators/user').verifyTwoFactorValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/two_factor_auth/two_factor_auth_controller').default['verify']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/two_factor_auth/two_factor_auth_controller').default['verify']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'auth.password.forgot': {
    methods: ["POST"]
    pattern: '/api/v1/auth/password/forgot'
    types: {
      body: ExtractBody<InferInput<(typeof import('#validators/mail').forgotPasswordValidator)>>
      paramsTuple: []
      params: {}
      query: ExtractQuery<InferInput<(typeof import('#validators/mail').forgotPasswordValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/mail/email_auth_controller').default['forgotPassword']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/mail/email_auth_controller').default['forgotPassword']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'auth.password.reset': {
    methods: ["POST"]
    pattern: '/api/v1/auth/password/reset'
    types: {
      body: ExtractBody<InferInput<(typeof import('#validators/mail').resetPasswordValidator)>>
      paramsTuple: []
      params: {}
      query: ExtractQuery<InferInput<(typeof import('#validators/mail').resetPasswordValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/mail/email_auth_controller').default['resetPassword']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/mail/email_auth_controller').default['resetPassword']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'auth.email.verify': {
    methods: ["POST"]
    pattern: '/api/v1/auth/email/verify'
    types: {
      body: ExtractBody<InferInput<(typeof import('#validators/mail').verifyEmailValidator)>>
      paramsTuple: []
      params: {}
      query: ExtractQuery<InferInput<(typeof import('#validators/mail').verifyEmailValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/mail/email_auth_controller').default['verifyEmail']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/mail/email_auth_controller').default['verifyEmail']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'profile.profile.show': {
    methods: ["GET","HEAD"]
    pattern: '/api/v1/account/profile'
    types: {
      body: {}
      paramsTuple: []
      params: {}
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/profile/profile_controller').default['show']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/profile/profile_controller').default['show']>>>
    }
  }
  'profile.profile.change_password': {
    methods: ["PUT"]
    pattern: '/api/v1/account/password'
    types: {
      body: ExtractBody<InferInput<(typeof import('#validators/user').changePasswordValidator)>>
      paramsTuple: []
      params: {}
      query: ExtractQuery<InferInput<(typeof import('#validators/user').changePasswordValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/profile/profile_controller').default['changePassword']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/profile/profile_controller').default['changePassword']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'profile.github.unlink': {
    methods: ["POST"]
    pattern: '/api/v1/account/github/unlink'
    types: {
      body: ExtractBody<InferInput<(typeof import('#validators/user').twoFactorValidator)>>
      paramsTuple: []
      params: {}
      query: ExtractQuery<InferInput<(typeof import('#validators/user').twoFactorValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/profile/profile_controller').default['unlinkGithub']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/profile/profile_controller').default['unlinkGithub']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'profile.two_factor.generate': {
    methods: ["POST"]
    pattern: '/api/v1/account/2fa/generate'
    types: {
      body: {}
      paramsTuple: []
      params: {}
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/two_factor_auth/two_factor_auth_controller').default['generate']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/two_factor_auth/two_factor_auth_controller').default['generate']>>>
    }
  }
  'profile.two_factor.enable': {
    methods: ["POST"]
    pattern: '/api/v1/account/2fa/enable'
    types: {
      body: ExtractBody<InferInput<(typeof import('#validators/user').enableTwoFactorValidator)>>
      paramsTuple: []
      params: {}
      query: ExtractQuery<InferInput<(typeof import('#validators/user').enableTwoFactorValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/two_factor_auth/two_factor_auth_controller').default['enable']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/two_factor_auth/two_factor_auth_controller').default['enable']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'profile.profile.disable_two_factor': {
    methods: ["POST"]
    pattern: '/api/v1/account/2fa/disable'
    types: {
      body: ExtractBody<InferInput<(typeof import('#validators/user').twoFactorValidator)>>
      paramsTuple: []
      params: {}
      query: ExtractQuery<InferInput<(typeof import('#validators/user').twoFactorValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/profile/profile_controller').default['disableTwoFactor']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/profile/profile_controller').default['disableTwoFactor']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'profile.email.verification': {
    methods: ["POST"]
    pattern: '/api/v1/account/email/verification'
    types: {
      body: {}
      paramsTuple: []
      params: {}
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/mail/email_auth_controller').default['sendVerification']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/mail/email_auth_controller').default['sendVerification']>>>
    }
  }
  'profile.access_tokens.destroy': {
    methods: ["POST"]
    pattern: '/api/v1/account/logout'
    types: {
      body: {}
      paramsTuple: []
      params: {}
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/access_tokens/access_tokens_controller').default['destroy']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/access_tokens/access_tokens_controller').default['destroy']>>>
    }
  }
  'profile.github.link': {
    methods: ["POST"]
    pattern: '/api/v1/account/github/link'
    types: {
      body: {}
      paramsTuple: []
      params: {}
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/github_oauth/github_oauth_controller').default['beginLink']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/github_oauth/github_oauth_controller').default['beginLink']>>>
    }
  }
  'dashboard.overview': {
    methods: ["GET","HEAD"]
    pattern: '/api/v1/dashboard/overview'
    types: {
      body: {}
      paramsTuple: []
      params: {}
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/dashboard/dashboard_controller').default['overview']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/dashboard/dashboard_controller').default['overview']>>>
    }
  }
  'api_keys.index': {
    methods: ["GET","HEAD"]
    pattern: '/api/v1/api-keys'
    types: {
      body: {}
      paramsTuple: []
      params: {}
      query: ExtractQueryForGet<InferInput<(typeof import('#validators/api_key').apiKeyListValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/api_keys/api_keys_controller').default['index']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/api_keys/api_keys_controller').default['index']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'api_keys.store': {
    methods: ["POST"]
    pattern: '/api/v1/api-keys'
    types: {
      body: ExtractBody<InferInput<(typeof import('#validators/api_key').apiKeyValidator)>>
      paramsTuple: []
      params: {}
      query: ExtractQuery<InferInput<(typeof import('#validators/api_key').apiKeyValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/api_keys/api_keys_controller').default['store']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/api_keys/api_keys_controller').default['store']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'api_keys.update': {
    methods: ["PUT"]
    pattern: '/api/v1/api-keys/:id'
    types: {
      body: ExtractBody<InferInput<(typeof import('#validators/api_key').updateApiKeyValidator)>>
      paramsTuple: [ParamValue]
      params: { id: ParamValue }
      query: ExtractQuery<InferInput<(typeof import('#validators/api_key').updateApiKeyValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/api_keys/api_keys_controller').default['update']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/api_keys/api_keys_controller').default['update']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'api_keys.destroy': {
    methods: ["DELETE"]
    pattern: '/api/v1/api-keys/:id'
    types: {
      body: {}
      paramsTuple: [ParamValue]
      params: { id: ParamValue }
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/api_keys/api_keys_controller').default['destroy']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/api_keys/api_keys_controller').default['destroy']>>>
    }
  }
  'system_status.show': {
    methods: ["GET","HEAD"]
    pattern: '/api/v1/system/status'
    types: {
      body: {}
      paramsTuple: []
      params: {}
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/system_status/system_status_controller').default['show']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/system_status/system_status_controller').default['show']>>>
    }
  }
  'system_status.ai_overview': {
    methods: ["GET","HEAD"]
    pattern: '/api/v1/system/ai-overview'
    types: {
      body: {}
      paramsTuple: []
      params: {}
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/system_status/system_status_controller').default['aiOverview']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/system_status/system_status_controller').default['aiOverview']>>>
    }
  }
  'backend_logs.client_error': {
    methods: ["POST"]
    pattern: '/api/v1/system/logs/client-errors'
    types: {
      body: ExtractBody<InferInput<(typeof import('#validators/backend_logs').clientErrorBody)>>
      paramsTuple: []
      params: {}
      query: ExtractQuery<InferInput<(typeof import('#validators/backend_logs').clientErrorBody)>>
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/backend_logs/backend_logs_controller').default['clientError']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/backend_logs/backend_logs_controller').default['clientError']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'backend_logs.history': {
    methods: ["GET","HEAD"]
    pattern: '/api/v1/system/logs/history'
    types: {
      body: {}
      paramsTuple: []
      params: {}
      query: ExtractQueryForGet<InferInput<(typeof import('#validators/backend_logs').historyQuery)>>
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/backend_logs/backend_logs_controller').default['history']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/backend_logs/backend_logs_controller').default['history']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'backend_logs.live': {
    methods: ["GET","HEAD"]
    pattern: '/api/v1/system/logs/live'
    types: {
      body: {}
      paramsTuple: []
      params: {}
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/backend_logs/backend_logs_controller').default['live']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/backend_logs/backend_logs_controller').default['live']>>>
    }
  }
  'users.index': {
    methods: ["GET","HEAD"]
    pattern: '/api/v1/system/users'
    types: {
      body: {}
      paramsTuple: []
      params: {}
      query: ExtractQueryForGet<InferInput<(typeof import('#validators/rbac').listManagedUsersValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/users/users_controller').default['index']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/users/users_controller').default['index']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'users.store': {
    methods: ["POST"]
    pattern: '/api/v1/system/users'
    types: {
      body: ExtractBody<InferInput<(typeof import('#validators/rbac').createManagedUserValidator)>>
      paramsTuple: []
      params: {}
      query: ExtractQuery<InferInput<(typeof import('#validators/rbac').createManagedUserValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/users/users_controller').default['store']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/users/users_controller').default['store']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'users.update': {
    methods: ["PUT"]
    pattern: '/api/v1/system/users/:id'
    types: {
      body: ExtractBody<InferInput<(typeof import('#validators/rbac').updateManagedUserValidator)>>
      paramsTuple: [ParamValue]
      params: { id: ParamValue }
      query: ExtractQuery<InferInput<(typeof import('#validators/rbac').updateManagedUserValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/users/users_controller').default['update']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/users/users_controller').default['update']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'user_security.reset_password': {
    methods: ["POST"]
    pattern: '/api/v1/system/users/:id/reset-password'
    types: {
      body: {}
      paramsTuple: [ParamValue]
      params: { id: ParamValue }
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/users/security_controller').default['resetPassword']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/users/security_controller').default['resetPassword']>>>
    }
  }
  'user_security.set_status': {
    methods: ["PATCH"]
    pattern: '/api/v1/system/users/:id/status'
    types: {
      body: ExtractBody<InferInput<(typeof import('#validators/rbac').updateManagedUserStatusValidator)>>
      paramsTuple: [ParamValue]
      params: { id: ParamValue }
      query: ExtractQuery<InferInput<(typeof import('#validators/rbac').updateManagedUserStatusValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/users/security_controller').default['setStatus']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/users/security_controller').default['setStatus']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'user_security.destroy': {
    methods: ["DELETE"]
    pattern: '/api/v1/system/users/:id'
    types: {
      body: {}
      paramsTuple: [ParamValue]
      params: { id: ParamValue }
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/users/security_controller').default['destroy']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/users/security_controller').default['destroy']>>>
    }
  }
  'roles.catalog': {
    methods: ["GET","HEAD"]
    pattern: '/api/v1/system/roles/catalog'
    types: {
      body: {}
      paramsTuple: []
      params: {}
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/roles/roles_controller').default['catalog']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/roles/roles_controller').default['catalog']>>>
    }
  }
  'roles.index': {
    methods: ["GET","HEAD"]
    pattern: '/api/v1/system/roles'
    types: {
      body: {}
      paramsTuple: []
      params: {}
      query: ExtractQueryForGet<InferInput<(typeof import('#validators/rbac').listRolesValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/roles/roles_controller').default['index']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/roles/roles_controller').default['index']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'roles.store': {
    methods: ["POST"]
    pattern: '/api/v1/system/roles'
    types: {
      body: ExtractBody<InferInput<(typeof import('#validators/rbac').createRoleValidator)>>
      paramsTuple: []
      params: {}
      query: ExtractQuery<InferInput<(typeof import('#validators/rbac').createRoleValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/roles/roles_controller').default['store']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/roles/roles_controller').default['store']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'roles.update': {
    methods: ["PUT"]
    pattern: '/api/v1/system/roles/:id'
    types: {
      body: ExtractBody<InferInput<(typeof import('#validators/rbac').updateRoleValidator)>>
      paramsTuple: [ParamValue]
      params: { id: ParamValue }
      query: ExtractQuery<InferInput<(typeof import('#validators/rbac').updateRoleValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/roles/roles_controller').default['update']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/roles/roles_controller').default['update']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'roles.destroy': {
    methods: ["DELETE"]
    pattern: '/api/v1/system/roles/:id'
    types: {
      body: {}
      paramsTuple: [ParamValue]
      params: { id: ParamValue }
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/roles/roles_controller').default['destroy']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/roles/roles_controller').default['destroy']>>>
    }
  }
  'permissions.catalog': {
    methods: ["GET","HEAD"]
    pattern: '/api/v1/system/permissions/catalog'
    types: {
      body: {}
      paramsTuple: []
      params: {}
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/permissions/permissions_controller').default['catalog']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/permissions/permissions_controller').default['catalog']>>>
    }
  }
  'permissions.index': {
    methods: ["GET","HEAD"]
    pattern: '/api/v1/system/permissions'
    types: {
      body: {}
      paramsTuple: []
      params: {}
      query: ExtractQueryForGet<InferInput<(typeof import('#validators/rbac').listPermissionsValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/permissions/permissions_controller').default['index']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/permissions/permissions_controller').default['index']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'audit_logs.index': {
    methods: ["GET","HEAD"]
    pattern: '/api/v1/system/audit-logs'
    types: {
      body: {}
      paramsTuple: []
      params: {}
      query: ExtractQueryForGet<InferInput<(typeof import('#validators/audit_logs').auditLogsQueryValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/audit_logs/audit_logs_controller').default['index']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/audit_logs/audit_logs_controller').default['index']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'mail_configurations.show': {
    methods: ["GET","HEAD"]
    pattern: '/api/v1/system/mail-config'
    types: {
      body: {}
      paramsTuple: []
      params: {}
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/mail/mail_configurations_controller').default['show']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/mail/mail_configurations_controller').default['show']>>>
    }
  }
  'mail_configurations.update': {
    methods: ["PUT"]
    pattern: '/api/v1/system/mail-config'
    types: {
      body: ExtractBody<InferInput<(typeof import('#validators/mail').updateMailConfigurationValidator)>>
      paramsTuple: []
      params: {}
      query: ExtractQuery<InferInput<(typeof import('#validators/mail').updateMailConfigurationValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/mail/mail_configurations_controller').default['update']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/mail/mail_configurations_controller').default['update']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'mail_configurations.test': {
    methods: ["POST"]
    pattern: '/api/v1/system/mail-config/test'
    types: {
      body: ExtractBody<InferInput<(typeof import('#validators/mail').sendTestMailValidator)>>
      paramsTuple: []
      params: {}
      query: ExtractQuery<InferInput<(typeof import('#validators/mail').sendTestMailValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/mail/mail_configurations_controller').default['test']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/mail/mail_configurations_controller').default['test']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'mail_templates.index': {
    methods: ["GET","HEAD"]
    pattern: '/api/v1/system/mail-templates'
    types: {
      body: {}
      paramsTuple: []
      params: {}
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/mail/mail_templates_controller').default['index']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/mail/mail_templates_controller').default['index']>>>
    }
  }
  'mail_templates.store': {
    methods: ["POST"]
    pattern: '/api/v1/system/mail-templates'
    types: {
      body: ExtractBody<InferInput<(typeof import('#validators/mail').createMailTemplateValidator)>>
      paramsTuple: []
      params: {}
      query: ExtractQuery<InferInput<(typeof import('#validators/mail').createMailTemplateValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/mail/mail_templates_controller').default['store']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/mail/mail_templates_controller').default['store']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'mail_templates.update': {
    methods: ["PUT"]
    pattern: '/api/v1/system/mail-templates/:id'
    types: {
      body: ExtractBody<InferInput<(typeof import('#validators/mail').updateMailTemplateValidator)>>
      paramsTuple: [ParamValue]
      params: { id: ParamValue }
      query: ExtractQuery<InferInput<(typeof import('#validators/mail').updateMailTemplateValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/mail/mail_templates_controller').default['update']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/mail/mail_templates_controller').default['update']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'mail_templates.test': {
    methods: ["POST"]
    pattern: '/api/v1/system/mail-templates/:id/test'
    types: {
      body: ExtractBody<InferInput<(typeof import('#validators/mail').sendTestTemplateMailValidator)>>
      paramsTuple: [ParamValue]
      params: { id: ParamValue }
      query: ExtractQuery<InferInput<(typeof import('#validators/mail').sendTestTemplateMailValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/mail/mail_templates_controller').default['test']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/mail/mail_templates_controller').default['test']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'mail_templates.destroy': {
    methods: ["DELETE"]
    pattern: '/api/v1/system/mail-templates/:id'
    types: {
      body: {}
      paramsTuple: [ParamValue]
      params: { id: ParamValue }
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/mail/mail_templates_controller').default['destroy']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/mail/mail_templates_controller').default['destroy']>>>
    }
  }
  'media_images.upload': {
    methods: ["POST"]
    pattern: '/api/v1/media/images'
    types: {
      body: ExtractBody<InferInput<(typeof import('#validators/media_image').uploadMediaImageValidator)>>
      paramsTuple: []
      params: {}
      query: ExtractQuery<InferInput<(typeof import('#validators/media_image').uploadMediaImageValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/media_images/media_images_controller').default['upload']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/media_images/media_images_controller').default['upload']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'media_images.show': {
    methods: ["GET","HEAD"]
    pattern: '/api/v1/media/images/:fileName'
    types: {
      body: {}
      paramsTuple: [ParamValue]
      params: { fileName: ParamValue }
      query: ExtractQueryForGet<InferInput<(typeof import('#validators/media_image').mediaImageFileNameValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/media_images/media_images_controller').default['show']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/media_images/media_images_controller').default['show']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'profile.channel_identities.bind': {
    methods: ["POST"]
    pattern: '/api/v1/account/channel-identities/bind'
    types: {
      body: ExtractBody<InferInput<(typeof import('#validators/channel_identity').bindChannelIdentityValidator)>>
      paramsTuple: []
      params: {}
      query: ExtractQuery<InferInput<(typeof import('#validators/channel_identity').bindChannelIdentityValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/channel_identities/channel_identities_controller').default['bind']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/channel_identities/channel_identities_controller').default['bind']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'profile.channel_identities.unbind_wecom': {
    methods: ["POST"]
    pattern: '/api/v1/account/channel-identities/wecom/unbind'
    types: {
      body: {}
      paramsTuple: []
      params: {}
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/channel_identities/channel_identities_controller').default['unbindWecom']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/channel_identities/channel_identities_controller').default['unbindWecom']>>>
    }
  }
  'profile.channel_identities.unbind_feishu': {
    methods: ["POST"]
    pattern: '/api/v1/account/channel-identities/feishu/unbind'
    types: {
      body: {}
      paramsTuple: []
      params: {}
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/channel_identities/channel_identities_controller').default['unbindFeishu']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/channel_identities/channel_identities_controller').default['unbindFeishu']>>>
    }
  }
  'profile.channel_identities.unbind_dingtalk': {
    methods: ["POST"]
    pattern: '/api/v1/account/channel-identities/dingtalk/unbind'
    types: {
      body: {}
      paramsTuple: []
      params: {}
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/channel_identities/channel_identities_controller').default['unbindDingtalk']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/channel_identities/channel_identities_controller').default['unbindDingtalk']>>>
    }
  }
  'im_configurations.index': {
    methods: ["GET","HEAD"]
    pattern: '/api/v1/system/im-config'
    types: {
      body: {}
      paramsTuple: []
      params: {}
      query: ExtractQueryForGet<InferInput<(typeof import('#validators/im_configuration').listImBotsValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/im_configurations/im_configurations_controller').default['index']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/im_configurations/im_configurations_controller').default['index']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'im_configurations.store': {
    methods: ["POST"]
    pattern: '/api/v1/system/im-config'
    types: {
      body: ExtractBody<InferInput<(typeof import('#validators/im_configuration').createImBotValidator)>>
      paramsTuple: []
      params: {}
      query: ExtractQuery<InferInput<(typeof import('#validators/im_configuration').createImBotValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/im_configurations/im_configurations_controller').default['store']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/im_configurations/im_configurations_controller').default['store']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'im_configurations.update': {
    methods: ["PUT"]
    pattern: '/api/v1/system/im-config/:id'
    types: {
      body: ExtractBody<InferInput<(typeof import('#validators/im_configuration').imBotIdValidator)>|InferInput<(typeof import('#validators/im_configuration').updateImBotValidator)>>
      paramsTuple: [ParamValue]
      params: { id: ParamValue }
      query: ExtractQuery<InferInput<(typeof import('#validators/im_configuration').imBotIdValidator)>|InferInput<(typeof import('#validators/im_configuration').updateImBotValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/im_configurations/im_configurations_controller').default['update']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/im_configurations/im_configurations_controller').default['update']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'ai_chat_support.skills': {
    methods: ["GET","HEAD"]
    pattern: '/api/v1/ai-chat/skills'
    types: {
      body: {}
      paramsTuple: []
      params: {}
      query: ExtractQueryForGet<InferInput<(typeof import('#validators/pagination').paginationSearchQueryValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/ai_chat/support_controller').default['skills']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/ai_chat/support_controller').default['skills']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'ai_chat.index': {
    methods: ["GET","HEAD"]
    pattern: '/api/v1/ai-chat/conversations'
    types: {
      body: {}
      paramsTuple: []
      params: {}
      query: ExtractQueryForGet<InferInput<(typeof import('#validators/pagination').paginationSearchQueryValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/ai_chat/ai_chat_controller').default['index']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/ai_chat/ai_chat_controller').default['index']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'ai_chat_support.usage': {
    methods: ["GET","HEAD"]
    pattern: '/api/v1/ai-chat/usage'
    types: {
      body: {}
      paramsTuple: []
      params: {}
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/ai_chat/support_controller').default['usage']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/ai_chat/support_controller').default['usage']>>>
    }
  }
  'ai_chat.store': {
    methods: ["POST"]
    pattern: '/api/v1/ai-chat/conversations'
    types: {
      body: ExtractBody<InferInput<(typeof import('#validators/ai_chat').createConversationValidator)>>
      paramsTuple: []
      params: {}
      query: ExtractQuery<InferInput<(typeof import('#validators/ai_chat').createConversationValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/ai_chat/ai_chat_controller').default['store']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/ai_chat/ai_chat_controller').default['store']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'ai_chat.show': {
    methods: ["GET","HEAD"]
    pattern: '/api/v1/ai-chat/conversations/:id'
    types: {
      body: {}
      paramsTuple: [ParamValue]
      params: { id: ParamValue }
      query: ExtractQueryForGet<InferInput<(typeof import('#validators/pagination').paginationSearchQueryValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/ai_chat/ai_chat_controller').default['show']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/ai_chat/ai_chat_controller').default['show']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'ai_chat.update_approval_mode': {
    methods: ["PATCH"]
    pattern: '/api/v1/ai-chat/conversations/:id/approval-mode'
    types: {
      body: ExtractBody<InferInput<(typeof import('#validators/ai_chat').aiChatConversationRouteValidator)>|InferInput<(typeof import('#validators/ai_chat').aiChatApprovalModeValidator)>>
      paramsTuple: [ParamValue]
      params: { id: ParamValue }
      query: ExtractQuery<InferInput<(typeof import('#validators/ai_chat').aiChatConversationRouteValidator)>|InferInput<(typeof import('#validators/ai_chat').aiChatApprovalModeValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/ai_chat/ai_chat_controller').default['updateApprovalMode']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/ai_chat/ai_chat_controller').default['updateApprovalMode']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'ai_chat_memories.index': {
    methods: ["GET","HEAD"]
    pattern: '/api/v1/ai-chat/memories'
    types: {
      body: {}
      paramsTuple: []
      params: {}
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/ai_chat/memories_controller').default['index']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/ai_chat/memories_controller').default['index']>>>
    }
  }
  'ai_chat_memories.store': {
    methods: ["POST"]
    pattern: '/api/v1/ai-chat/memories'
    types: {
      body: ExtractBody<InferInput<(typeof import('#validators/ai_user_memory').createAiUserMemoryValidator)>>
      paramsTuple: []
      params: {}
      query: ExtractQuery<InferInput<(typeof import('#validators/ai_user_memory').createAiUserMemoryValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/ai_chat/memories_controller').default['store']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/ai_chat/memories_controller').default['store']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'ai_chat_memories.update': {
    methods: ["PATCH"]
    pattern: '/api/v1/ai-chat/memories/:id'
    types: {
      body: ExtractBody<InferInput<(typeof import('#validators/ai_user_memory').updateAiUserMemoryValidator)>>
      paramsTuple: [ParamValue]
      params: { id: ParamValue }
      query: ExtractQuery<InferInput<(typeof import('#validators/ai_user_memory').updateAiUserMemoryValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/ai_chat/memories_controller').default['update']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/ai_chat/memories_controller').default['update']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'ai_chat_memories.destroy': {
    methods: ["DELETE"]
    pattern: '/api/v1/ai-chat/memories/:id'
    types: {
      body: {}
      paramsTuple: [ParamValue]
      params: { id: ParamValue }
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/ai_chat/memories_controller').default['destroy']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/ai_chat/memories_controller').default['destroy']>>>
    }
  }
  'ai_chat_support.transcribe': {
    methods: ["POST"]
    pattern: '/api/v1/ai-chat/transcribe'
    types: {
      body: ExtractBody<InferInput<(typeof import('#validators/ai_chat_speech').transcriptionValidator)>>
      paramsTuple: []
      params: {}
      query: ExtractQuery<InferInput<(typeof import('#validators/ai_chat_speech').transcriptionValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/ai_chat/support_controller').default['transcribe']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/ai_chat/support_controller').default['transcribe']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'ai_chat_support.speech': {
    methods: ["POST"]
    pattern: '/api/v1/ai-chat/speech'
    types: {
      body: ExtractBody<InferInput<(typeof import('#validators/ai_chat_speech').aiChatSpeechValidator)>>
      paramsTuple: []
      params: {}
      query: ExtractQuery<InferInput<(typeof import('#validators/ai_chat_speech').aiChatSpeechValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/ai_chat/support_controller').default['speech']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/ai_chat/support_controller').default['speech']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'ai_chat_message_sending.send_message': {
    methods: ["POST"]
    pattern: '/api/v1/ai-chat/conversations/:id/messages'
    types: {
      body: ExtractBody<InferInput<(typeof import('#validators/ai_chat').sendAiChatMessageValidator)>>
      paramsTuple: [ParamValue]
      params: { id: ParamValue }
      query: ExtractQuery<InferInput<(typeof import('#validators/ai_chat').sendAiChatMessageValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/ai_chat/message_sending_controller').default['sendMessage']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/ai_chat/message_sending_controller').default['sendMessage']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'ai_chat_messages.stop_message': {
    methods: ["POST"]
    pattern: '/api/v1/ai-chat/conversations/:id/stop'
    types: {
      body: ExtractBody<InferInput<(typeof import('#validators/ai_chat').aiChatConversationRouteValidator)>>
      paramsTuple: [ParamValue]
      params: { id: ParamValue }
      query: ExtractQuery<InferInput<(typeof import('#validators/ai_chat').aiChatConversationRouteValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/ai_chat/messages_controller').default['stopMessage']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/ai_chat/messages_controller').default['stopMessage']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'ai_chat_messages.show_message_image': {
    methods: ["GET","HEAD"]
    pattern: '/api/v1/ai-chat/conversations/:id/messages/:messageId/image'
    types: {
      body: {}
      paramsTuple: [ParamValue, ParamValue]
      params: { id: ParamValue; messageId: ParamValue }
      query: ExtractQueryForGet<InferInput<(typeof import('#validators/ai_chat').aiChatMessageImageRouteValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/ai_chat/messages_controller').default['showMessageImage']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/ai_chat/messages_controller').default['showMessageImage']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'ai_chat_messages.steer': {
    methods: ["POST"]
    pattern: '/api/v1/ai-chat/conversations/:id/steer'
    types: {
      body: {}
      paramsTuple: [ParamValue]
      params: { id: ParamValue }
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/ai_chat/messages_controller').default['steer']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/ai_chat/messages_controller').default['steer']>>>
    }
  }
  'ai_chat_messages.follow_up': {
    methods: ["POST"]
    pattern: '/api/v1/ai-chat/conversations/:id/follow-up'
    types: {
      body: {}
      paramsTuple: [ParamValue]
      params: { id: ParamValue }
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/ai_chat/messages_controller').default['followUp']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/ai_chat/messages_controller').default['followUp']>>>
    }
  }
  'ai_chat_confirmation.confirm_ai_agent_action': {
    methods: ["POST"]
    pattern: '/api/v1/ai-chat/conversations/:id/confirmations/:confirmationId/confirm'
    types: {
      body: ExtractBody<InferInput<(typeof import('#validators/ai_chat').aiChatConfirmationRequestValidator)>>
      paramsTuple: [ParamValue, ParamValue]
      params: { id: ParamValue; confirmationId: ParamValue }
      query: ExtractQuery<InferInput<(typeof import('#validators/ai_chat').aiChatConfirmationRequestValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/ai_chat/confirmation_controller').default['confirmAiAgentAction']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/ai_chat/confirmation_controller').default['confirmAiAgentAction']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'ai_chat_confirmation.cancel_ai_agent_action': {
    methods: ["POST"]
    pattern: '/api/v1/ai-chat/conversations/:id/confirmations/:confirmationId/cancel'
    types: {
      body: {}
      paramsTuple: [ParamValue, ParamValue]
      params: { id: ParamValue; confirmationId: ParamValue }
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/ai_chat/confirmation_controller').default['cancelAiAgentAction']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/ai_chat/confirmation_controller').default['cancelAiAgentAction']>>>
    }
  }
  'ai_chat_confirmation.confirm_ai_agent_action_stream': {
    methods: ["POST"]
    pattern: '/api/v1/ai-chat/conversations/:id/confirmations/:confirmationId/confirm/stream'
    types: {
      body: ExtractBody<InferInput<(typeof import('#validators/ai_chat').aiChatConfirmationRequestValidator)>>
      paramsTuple: [ParamValue, ParamValue]
      params: { id: ParamValue; confirmationId: ParamValue }
      query: ExtractQuery<InferInput<(typeof import('#validators/ai_chat').aiChatConfirmationRequestValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/ai_chat/confirmation_controller').default['confirmAiAgentActionStream']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/ai_chat/confirmation_controller').default['confirmAiAgentActionStream']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'ai_chat_confirmation.cancel_ai_agent_action_stream': {
    methods: ["POST"]
    pattern: '/api/v1/ai-chat/conversations/:id/confirmations/:confirmationId/cancel/stream'
    types: {
      body: {}
      paramsTuple: [ParamValue, ParamValue]
      params: { id: ParamValue; confirmationId: ParamValue }
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/ai_chat/confirmation_controller').default['cancelAiAgentActionStream']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/ai_chat/confirmation_controller').default['cancelAiAgentActionStream']>>>
    }
  }
  'ai_chat.destroy': {
    methods: ["DELETE"]
    pattern: '/api/v1/ai-chat/conversations/:id'
    types: {
      body: {}
      paramsTuple: [ParamValue]
      params: { id: ParamValue }
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/ai_chat/ai_chat_controller').default['destroy']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/ai_chat/ai_chat_controller').default['destroy']>>>
    }
  }
  'integrations.ai_chat.ai_chat_support.skills': {
    methods: ["GET","HEAD"]
    pattern: '/api/v1/integrations/ai-chat/skills'
    types: {
      body: {}
      paramsTuple: []
      params: {}
      query: ExtractQueryForGet<InferInput<(typeof import('#validators/pagination').paginationSearchQueryValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/ai_chat/support_controller').default['skills']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/ai_chat/support_controller').default['skills']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'integrations.ai_chat.ai_chat.index': {
    methods: ["GET","HEAD"]
    pattern: '/api/v1/integrations/ai-chat/conversations'
    types: {
      body: {}
      paramsTuple: []
      params: {}
      query: ExtractQueryForGet<InferInput<(typeof import('#validators/pagination').paginationSearchQueryValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/ai_chat/ai_chat_controller').default['index']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/ai_chat/ai_chat_controller').default['index']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'integrations.ai_chat.ai_chat_support.usage': {
    methods: ["GET","HEAD"]
    pattern: '/api/v1/integrations/ai-chat/usage'
    types: {
      body: {}
      paramsTuple: []
      params: {}
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/ai_chat/support_controller').default['usage']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/ai_chat/support_controller').default['usage']>>>
    }
  }
  'integrations.ai_chat.ai_chat.store': {
    methods: ["POST"]
    pattern: '/api/v1/integrations/ai-chat/conversations'
    types: {
      body: ExtractBody<InferInput<(typeof import('#validators/ai_chat').createConversationValidator)>>
      paramsTuple: []
      params: {}
      query: ExtractQuery<InferInput<(typeof import('#validators/ai_chat').createConversationValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/ai_chat/ai_chat_controller').default['store']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/ai_chat/ai_chat_controller').default['store']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'integrations.ai_chat.ai_chat.show': {
    methods: ["GET","HEAD"]
    pattern: '/api/v1/integrations/ai-chat/conversations/:id'
    types: {
      body: {}
      paramsTuple: [ParamValue]
      params: { id: ParamValue }
      query: ExtractQueryForGet<InferInput<(typeof import('#validators/pagination').paginationSearchQueryValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/ai_chat/ai_chat_controller').default['show']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/ai_chat/ai_chat_controller').default['show']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'integrations.ai_chat.ai_chat_support.transcribe': {
    methods: ["POST"]
    pattern: '/api/v1/integrations/ai-chat/transcribe'
    types: {
      body: ExtractBody<InferInput<(typeof import('#validators/ai_chat_speech').transcriptionValidator)>>
      paramsTuple: []
      params: {}
      query: ExtractQuery<InferInput<(typeof import('#validators/ai_chat_speech').transcriptionValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/ai_chat/support_controller').default['transcribe']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/ai_chat/support_controller').default['transcribe']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'integrations.ai_chat.ai_chat_support.speech': {
    methods: ["POST"]
    pattern: '/api/v1/integrations/ai-chat/speech'
    types: {
      body: ExtractBody<InferInput<(typeof import('#validators/ai_chat_speech').aiChatSpeechValidator)>>
      paramsTuple: []
      params: {}
      query: ExtractQuery<InferInput<(typeof import('#validators/ai_chat_speech').aiChatSpeechValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/ai_chat/support_controller').default['speech']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/ai_chat/support_controller').default['speech']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'integrations.ai_chat.ai_chat_message_sending.send_message': {
    methods: ["POST"]
    pattern: '/api/v1/integrations/ai-chat/conversations/:id/messages'
    types: {
      body: ExtractBody<InferInput<(typeof import('#validators/ai_chat').sendAiChatMessageValidator)>>
      paramsTuple: [ParamValue]
      params: { id: ParamValue }
      query: ExtractQuery<InferInput<(typeof import('#validators/ai_chat').sendAiChatMessageValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/ai_chat/message_sending_controller').default['sendMessage']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/ai_chat/message_sending_controller').default['sendMessage']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'integrations.ai_chat.ai_chat_messages.stop_message': {
    methods: ["POST"]
    pattern: '/api/v1/integrations/ai-chat/conversations/:id/stop'
    types: {
      body: ExtractBody<InferInput<(typeof import('#validators/ai_chat').aiChatConversationRouteValidator)>>
      paramsTuple: [ParamValue]
      params: { id: ParamValue }
      query: ExtractQuery<InferInput<(typeof import('#validators/ai_chat').aiChatConversationRouteValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/ai_chat/messages_controller').default['stopMessage']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/ai_chat/messages_controller').default['stopMessage']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'integrations.ai_chat.ai_chat_messages.show_message_image': {
    methods: ["GET","HEAD"]
    pattern: '/api/v1/integrations/ai-chat/conversations/:id/messages/:messageId/image'
    types: {
      body: {}
      paramsTuple: [ParamValue, ParamValue]
      params: { id: ParamValue; messageId: ParamValue }
      query: ExtractQueryForGet<InferInput<(typeof import('#validators/ai_chat').aiChatMessageImageRouteValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/ai_chat/messages_controller').default['showMessageImage']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/ai_chat/messages_controller').default['showMessageImage']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'integrations.ai_chat.ai_chat_messages.steer': {
    methods: ["POST"]
    pattern: '/api/v1/integrations/ai-chat/conversations/:id/steer'
    types: {
      body: {}
      paramsTuple: [ParamValue]
      params: { id: ParamValue }
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/ai_chat/messages_controller').default['steer']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/ai_chat/messages_controller').default['steer']>>>
    }
  }
  'integrations.ai_chat.ai_chat_messages.follow_up': {
    methods: ["POST"]
    pattern: '/api/v1/integrations/ai-chat/conversations/:id/follow-up'
    types: {
      body: {}
      paramsTuple: [ParamValue]
      params: { id: ParamValue }
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/ai_chat/messages_controller').default['followUp']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/ai_chat/messages_controller').default['followUp']>>>
    }
  }
  'integrations.ai_chat.ai_chat_confirmation.confirm_ai_agent_action': {
    methods: ["POST"]
    pattern: '/api/v1/integrations/ai-chat/conversations/:id/confirmations/:confirmationId/confirm'
    types: {
      body: ExtractBody<InferInput<(typeof import('#validators/ai_chat').aiChatConfirmationRequestValidator)>>
      paramsTuple: [ParamValue, ParamValue]
      params: { id: ParamValue; confirmationId: ParamValue }
      query: ExtractQuery<InferInput<(typeof import('#validators/ai_chat').aiChatConfirmationRequestValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/ai_chat/confirmation_controller').default['confirmAiAgentAction']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/ai_chat/confirmation_controller').default['confirmAiAgentAction']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'integrations.ai_chat.ai_chat_confirmation.cancel_ai_agent_action': {
    methods: ["POST"]
    pattern: '/api/v1/integrations/ai-chat/conversations/:id/confirmations/:confirmationId/cancel'
    types: {
      body: {}
      paramsTuple: [ParamValue, ParamValue]
      params: { id: ParamValue; confirmationId: ParamValue }
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/ai_chat/confirmation_controller').default['cancelAiAgentAction']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/ai_chat/confirmation_controller').default['cancelAiAgentAction']>>>
    }
  }
  'integrations.ai_chat.ai_chat.destroy': {
    methods: ["DELETE"]
    pattern: '/api/v1/integrations/ai-chat/conversations/:id'
    types: {
      body: {}
      paramsTuple: [ParamValue]
      params: { id: ParamValue }
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/ai_chat/ai_chat_controller').default['destroy']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/ai_chat/ai_chat_controller').default['destroy']>>>
    }
  }
  'embed.ai_chat.ai_chat_support.skills': {
    methods: ["GET","HEAD"]
    pattern: '/api/v1/embed/ai-chat/skills'
    types: {
      body: {}
      paramsTuple: []
      params: {}
      query: ExtractQueryForGet<InferInput<(typeof import('#validators/pagination').paginationSearchQueryValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/ai_chat/support_controller').default['skills']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/ai_chat/support_controller').default['skills']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'embed.ai_chat.ai_chat.index': {
    methods: ["GET","HEAD"]
    pattern: '/api/v1/embed/ai-chat/conversations'
    types: {
      body: {}
      paramsTuple: []
      params: {}
      query: ExtractQueryForGet<InferInput<(typeof import('#validators/pagination').paginationSearchQueryValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/ai_chat/ai_chat_controller').default['index']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/ai_chat/ai_chat_controller').default['index']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'embed.ai_chat.ai_chat_support.usage': {
    methods: ["GET","HEAD"]
    pattern: '/api/v1/embed/ai-chat/usage'
    types: {
      body: {}
      paramsTuple: []
      params: {}
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/ai_chat/support_controller').default['usage']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/ai_chat/support_controller').default['usage']>>>
    }
  }
  'embed.ai_chat.ai_chat.store': {
    methods: ["POST"]
    pattern: '/api/v1/embed/ai-chat/conversations'
    types: {
      body: ExtractBody<InferInput<(typeof import('#validators/ai_chat').createConversationValidator)>>
      paramsTuple: []
      params: {}
      query: ExtractQuery<InferInput<(typeof import('#validators/ai_chat').createConversationValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/ai_chat/ai_chat_controller').default['store']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/ai_chat/ai_chat_controller').default['store']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'embed.ai_chat.ai_chat.show': {
    methods: ["GET","HEAD"]
    pattern: '/api/v1/embed/ai-chat/conversations/:id'
    types: {
      body: {}
      paramsTuple: [ParamValue]
      params: { id: ParamValue }
      query: ExtractQueryForGet<InferInput<(typeof import('#validators/pagination').paginationSearchQueryValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/ai_chat/ai_chat_controller').default['show']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/ai_chat/ai_chat_controller').default['show']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'embed.ai_chat.ai_chat_support.transcribe': {
    methods: ["POST"]
    pattern: '/api/v1/embed/ai-chat/transcribe'
    types: {
      body: ExtractBody<InferInput<(typeof import('#validators/ai_chat_speech').transcriptionValidator)>>
      paramsTuple: []
      params: {}
      query: ExtractQuery<InferInput<(typeof import('#validators/ai_chat_speech').transcriptionValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/ai_chat/support_controller').default['transcribe']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/ai_chat/support_controller').default['transcribe']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'embed.ai_chat.ai_chat_support.speech': {
    methods: ["POST"]
    pattern: '/api/v1/embed/ai-chat/speech'
    types: {
      body: ExtractBody<InferInput<(typeof import('#validators/ai_chat_speech').aiChatSpeechValidator)>>
      paramsTuple: []
      params: {}
      query: ExtractQuery<InferInput<(typeof import('#validators/ai_chat_speech').aiChatSpeechValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/ai_chat/support_controller').default['speech']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/ai_chat/support_controller').default['speech']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'embed.ai_chat.ai_chat_message_sending.send_message': {
    methods: ["POST"]
    pattern: '/api/v1/embed/ai-chat/conversations/:id/messages'
    types: {
      body: ExtractBody<InferInput<(typeof import('#validators/ai_chat').sendAiChatMessageValidator)>>
      paramsTuple: [ParamValue]
      params: { id: ParamValue }
      query: ExtractQuery<InferInput<(typeof import('#validators/ai_chat').sendAiChatMessageValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/ai_chat/message_sending_controller').default['sendMessage']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/ai_chat/message_sending_controller').default['sendMessage']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'embed.ai_chat.ai_chat_messages.stop_message': {
    methods: ["POST"]
    pattern: '/api/v1/embed/ai-chat/conversations/:id/stop'
    types: {
      body: ExtractBody<InferInput<(typeof import('#validators/ai_chat').aiChatConversationRouteValidator)>>
      paramsTuple: [ParamValue]
      params: { id: ParamValue }
      query: ExtractQuery<InferInput<(typeof import('#validators/ai_chat').aiChatConversationRouteValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/ai_chat/messages_controller').default['stopMessage']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/ai_chat/messages_controller').default['stopMessage']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'embed.ai_chat.ai_chat_messages.show_message_image': {
    methods: ["GET","HEAD"]
    pattern: '/api/v1/embed/ai-chat/conversations/:id/messages/:messageId/image'
    types: {
      body: {}
      paramsTuple: [ParamValue, ParamValue]
      params: { id: ParamValue; messageId: ParamValue }
      query: ExtractQueryForGet<InferInput<(typeof import('#validators/ai_chat').aiChatMessageImageRouteValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/ai_chat/messages_controller').default['showMessageImage']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/ai_chat/messages_controller').default['showMessageImage']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'embed.ai_chat.ai_chat_messages.steer': {
    methods: ["POST"]
    pattern: '/api/v1/embed/ai-chat/conversations/:id/steer'
    types: {
      body: {}
      paramsTuple: [ParamValue]
      params: { id: ParamValue }
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/ai_chat/messages_controller').default['steer']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/ai_chat/messages_controller').default['steer']>>>
    }
  }
  'embed.ai_chat.ai_chat_messages.follow_up': {
    methods: ["POST"]
    pattern: '/api/v1/embed/ai-chat/conversations/:id/follow-up'
    types: {
      body: {}
      paramsTuple: [ParamValue]
      params: { id: ParamValue }
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/ai_chat/messages_controller').default['followUp']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/ai_chat/messages_controller').default['followUp']>>>
    }
  }
  'embed.ai_chat.ai_chat_confirmation.confirm_ai_agent_action': {
    methods: ["POST"]
    pattern: '/api/v1/embed/ai-chat/conversations/:id/confirmations/:confirmationId/confirm'
    types: {
      body: ExtractBody<InferInput<(typeof import('#validators/ai_chat').aiChatConfirmationRequestValidator)>>
      paramsTuple: [ParamValue, ParamValue]
      params: { id: ParamValue; confirmationId: ParamValue }
      query: ExtractQuery<InferInput<(typeof import('#validators/ai_chat').aiChatConfirmationRequestValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/ai_chat/confirmation_controller').default['confirmAiAgentAction']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/ai_chat/confirmation_controller').default['confirmAiAgentAction']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'embed.ai_chat.ai_chat_confirmation.cancel_ai_agent_action': {
    methods: ["POST"]
    pattern: '/api/v1/embed/ai-chat/conversations/:id/confirmations/:confirmationId/cancel'
    types: {
      body: {}
      paramsTuple: [ParamValue, ParamValue]
      params: { id: ParamValue; confirmationId: ParamValue }
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/ai_chat/confirmation_controller').default['cancelAiAgentAction']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/ai_chat/confirmation_controller').default['cancelAiAgentAction']>>>
    }
  }
  'embed.ai_chat.ai_chat.destroy': {
    methods: ["DELETE"]
    pattern: '/api/v1/embed/ai-chat/conversations/:id'
    types: {
      body: {}
      paramsTuple: [ParamValue]
      params: { id: ParamValue }
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/ai_chat/ai_chat_controller').default['destroy']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/ai_chat/ai_chat_controller').default['destroy']>>>
    }
  }
  'llm-config.legacy.show': {
    methods: ["GET","HEAD"]
    pattern: '/api/v1/system/llm-config'
    types: {
      body: {}
      paramsTuple: []
      params: {}
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/llm_configurations/llm_configurations_controller').default['show']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/llm_configurations/llm_configurations_controller').default['show']>>>
    }
  }
  'llm-config.legacy.update': {
    methods: ["PUT"]
    pattern: '/api/v1/system/llm-config'
    types: {
      body: ExtractBody<InferInput<(typeof import('#validators/llm_configuration').updateLlmConfigurationValidator)>>
      paramsTuple: []
      params: {}
      query: ExtractQuery<InferInput<(typeof import('#validators/llm_configuration').updateLlmConfigurationValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/llm_configurations/llm_configurations_controller').default['update']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/llm_configurations/llm_configurations_controller').default['update']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'llm-config.legacy.test': {
    methods: ["POST"]
    pattern: '/api/v1/system/llm-config/test'
    types: {
      body: ExtractBody<InferInput<(typeof import('#validators/llm_configuration').testLlmConnectionValidator)>>
      paramsTuple: []
      params: {}
      query: ExtractQuery<InferInput<(typeof import('#validators/llm_configuration').testLlmConnectionValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/llm_configurations/llm_configurations_controller').default['test']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/llm_configurations/llm_configurations_controller').default['test']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'agent_configurations.show': {
    methods: ["GET","HEAD"]
    pattern: '/api/v1/system/agent-config'
    types: {
      body: {}
      paramsTuple: []
      params: {}
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/agent_configurations/agent_configurations_controller').default['show']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/agent_configurations/agent_configurations_controller').default['show']>>>
    }
  }
  'agent_configurations.update_configuration': {
    methods: ["PUT"]
    pattern: '/api/v1/system/agent-config'
    types: {
      body: ExtractBody<InferInput<(typeof import('#validators/ai_agent_configuration').updateAiAgentConfigurationValidator)>>
      paramsTuple: []
      params: {}
      query: ExtractQuery<InferInput<(typeof import('#validators/ai_agent_configuration').updateAiAgentConfigurationValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/agent_configurations/agent_configurations_controller').default['updateConfiguration']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/agent_configurations/agent_configurations_controller').default['updateConfiguration']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'agent_configurations.update_mineru_configuration': {
    methods: ["PUT"]
    pattern: '/api/v1/system/agent-config/mineru'
    types: {
      body: ExtractBody<InferInput<(typeof import('#validators/ai_agent_configuration').updateMineruTokenValidator)>>
      paramsTuple: []
      params: {}
      query: ExtractQuery<InferInput<(typeof import('#validators/ai_agent_configuration').updateMineruTokenValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/agent_configurations/agent_configurations_controller').default['updateMineruConfiguration']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/agent_configurations/agent_configurations_controller').default['updateMineruConfiguration']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'agent-config.llm.show': {
    methods: ["GET","HEAD"]
    pattern: '/api/v1/system/agent-config/llm'
    types: {
      body: {}
      paramsTuple: []
      params: {}
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/llm_configurations/llm_configurations_controller').default['show']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/llm_configurations/llm_configurations_controller').default['show']>>>
    }
  }
  'agent-config.llm.tts-reference-audio': {
    methods: ["GET","HEAD"]
    pattern: '/api/v1/system/agent-config/llm/tts/reference-audio'
    types: {
      body: {}
      paramsTuple: []
      params: {}
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/llm_configurations/llm_configurations_controller').default['ttsReferenceAudio']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/llm_configurations/llm_configurations_controller').default['ttsReferenceAudio']>>>
    }
  }
  'agent-config.llm.update': {
    methods: ["PUT"]
    pattern: '/api/v1/system/agent-config/llm'
    types: {
      body: ExtractBody<InferInput<(typeof import('#validators/llm_configuration').updateLlmConfigurationValidator)>>
      paramsTuple: []
      params: {}
      query: ExtractQuery<InferInput<(typeof import('#validators/llm_configuration').updateLlmConfigurationValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/llm_configurations/llm_configurations_controller').default['update']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/llm_configurations/llm_configurations_controller').default['update']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'agent-config.llm.update-tts': {
    methods: ["PUT"]
    pattern: '/api/v1/system/agent-config/llm/tts'
    types: {
      body: ExtractBody<InferInput<(typeof import('#validators/llm_configuration').updateTtsConfigurationValidator)>>
      paramsTuple: []
      params: {}
      query: ExtractQuery<InferInput<(typeof import('#validators/llm_configuration').updateTtsConfigurationValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/llm_configurations/llm_configurations_controller').default['updateTts']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/llm_configurations/llm_configurations_controller').default['updateTts']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'agent-config.llm.test': {
    methods: ["POST"]
    pattern: '/api/v1/system/agent-config/llm/test'
    types: {
      body: ExtractBody<InferInput<(typeof import('#validators/llm_configuration').testLlmConnectionValidator)>>
      paramsTuple: []
      params: {}
      query: ExtractQuery<InferInput<(typeof import('#validators/llm_configuration').testLlmConnectionValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/llm_configurations/llm_configurations_controller').default['test']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/llm_configurations/llm_configurations_controller').default['test']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'agent_skills.skills': {
    methods: ["GET","HEAD"]
    pattern: '/api/v1/system/agent-config/skills'
    types: {
      body: {}
      paramsTuple: []
      params: {}
      query: ExtractQueryForGet<InferInput<(typeof import('#validators/pagination').paginationSearchQueryValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/agent_configurations/skills_controller').default['skills']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/agent_configurations/skills_controller').default['skills']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'agent_skills.install_skills': {
    methods: ["POST"]
    pattern: '/api/v1/system/agent-config/skills'
    types: {
      body: ExtractBody<InferInput<(typeof import('#validators/ai_agent_configuration').installAiAgentSkillsValidator)>>
      paramsTuple: []
      params: {}
      query: ExtractQuery<InferInput<(typeof import('#validators/ai_agent_configuration').installAiAgentSkillsValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/agent_configurations/skills_controller').default['installSkills']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/agent_configurations/skills_controller').default['installSkills']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'agent_skills.install_skill_zip': {
    methods: ["POST"]
    pattern: '/api/v1/system/agent-config/skills/zip'
    types: {
      body: ExtractBody<InferInput<(typeof import('#validators/ai_agent_configuration').installAiAgentSkillZipValidator)>>
      paramsTuple: []
      params: {}
      query: ExtractQuery<InferInput<(typeof import('#validators/ai_agent_configuration').installAiAgentSkillZipValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/agent_configurations/skills_controller').default['installSkillZip']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/agent_configurations/skills_controller').default['installSkillZip']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'agent_skills.update_skill': {
    methods: ["PUT"]
    pattern: '/api/v1/system/agent-config/skills/:code'
    types: {
      body: ExtractBody<InferInput<(typeof import('#validators/ai_agent_configuration').updateAiAgentSkillValidator)>|InferInput<(typeof import('#validators/ai_agent_configuration').aiAgentSkillCodeValidator)>>
      paramsTuple: [ParamValue]
      params: { code: ParamValue }
      query: ExtractQuery<InferInput<(typeof import('#validators/ai_agent_configuration').updateAiAgentSkillValidator)>|InferInput<(typeof import('#validators/ai_agent_configuration').aiAgentSkillCodeValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/agent_configurations/skills_controller').default['updateSkill']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/agent_configurations/skills_controller').default['updateSkill']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'agent_skills.remove_skill': {
    methods: ["DELETE"]
    pattern: '/api/v1/system/agent-config/skills/:code'
    types: {
      body: ExtractBody<InferInput<(typeof import('#validators/ai_agent_configuration').aiAgentSkillCodeValidator)>>
      paramsTuple: [ParamValue]
      params: { code: ParamValue }
      query: ExtractQuery<InferInput<(typeof import('#validators/ai_agent_configuration').aiAgentSkillCodeValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/agent_configurations/skills_controller').default['removeSkill']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/agent_configurations/skills_controller').default['removeSkill']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'agent_mcp_configurations.mcp_servers': {
    methods: ["GET","HEAD"]
    pattern: '/api/v1/system/agent-config/mcp-servers'
    types: {
      body: {}
      paramsTuple: []
      params: {}
      query: ExtractQueryForGet<InferInput<(typeof import('#validators/pagination').paginationSearchQueryValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/agent_configurations/mcp_controller').default['mcpServers']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/agent_configurations/mcp_controller').default['mcpServers']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'agent_mcp_configurations.mcp_configuration': {
    methods: ["GET","HEAD"]
    pattern: '/api/v1/system/agent-config/mcp-servers/configuration'
    types: {
      body: {}
      paramsTuple: []
      params: {}
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/agent_configurations/mcp_controller').default['mcpConfiguration']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/agent_configurations/mcp_controller').default['mcpConfiguration']>>>
    }
  }
  'agent_mcp_configurations.update_mcp_configuration': {
    methods: ["PUT"]
    pattern: '/api/v1/system/agent-config/mcp-servers/configuration'
    types: {
      body: ExtractBody<InferInput<(typeof import('#validators/ai_agent_configuration').updateAiAgentMcpConfigurationValidator)>>
      paramsTuple: []
      params: {}
      query: ExtractQuery<InferInput<(typeof import('#validators/ai_agent_configuration').updateAiAgentMcpConfigurationValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/agent_configurations/mcp_controller').default['updateMcpConfiguration']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/agent_configurations/mcp_controller').default['updateMcpConfiguration']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'agent_mcp_configurations.update_mcp_server': {
    methods: ["PUT"]
    pattern: '/api/v1/system/agent-config/mcp-servers/:id'
    types: {
      body: ExtractBody<InferInput<(typeof import('#validators/ai_agent_configuration').updateAiAgentMcpServerValidator)>|InferInput<(typeof import('#validators/ai_agent_configuration').aiAgentMcpServerIdValidator)>>
      paramsTuple: [ParamValue]
      params: { id: ParamValue }
      query: ExtractQuery<InferInput<(typeof import('#validators/ai_agent_configuration').updateAiAgentMcpServerValidator)>|InferInput<(typeof import('#validators/ai_agent_configuration').aiAgentMcpServerIdValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/agent_configurations/mcp_controller').default['updateMcpServer']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/agent_configurations/mcp_controller').default['updateMcpServer']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'agent_mcp_tools.discover_mcp_tools': {
    methods: ["POST"]
    pattern: '/api/v1/system/agent-config/mcp-servers/:id/discover'
    types: {
      body: ExtractBody<InferInput<(typeof import('#validators/ai_agent_configuration').aiAgentMcpServerIdValidator)>>
      paramsTuple: [ParamValue]
      params: { id: ParamValue }
      query: ExtractQuery<InferInput<(typeof import('#validators/ai_agent_configuration').aiAgentMcpServerIdValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/agent_configurations/tools_controller').default['discoverMcpTools']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/agent_configurations/tools_controller').default['discoverMcpTools']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'knowledge_documents.index': {
    methods: ["GET","HEAD"]
    pattern: '/api/v1/system/knowledge-documents'
    types: {
      body: {}
      paramsTuple: []
      params: {}
      query: ExtractQueryForGet<InferInput<(typeof import('#validators/knowledge_document').knowledgeDocumentListValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/knowledge_documents/knowledge_documents_controller').default['index']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/knowledge_documents/knowledge_documents_controller').default['index']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'knowledge_document_ingestion.metadata_preview': {
    methods: ["POST"]
    pattern: '/api/v1/system/knowledge-documents/metadata-preview'
    types: {
      body: ExtractBody<InferInput<(typeof import('#validators/knowledge_document').knowledgeMetadataPreviewValidator)>>
      paramsTuple: []
      params: {}
      query: ExtractQuery<InferInput<(typeof import('#validators/knowledge_document').knowledgeMetadataPreviewValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/knowledge_documents/ingestion_controller').default['metadataPreview']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/knowledge_documents/ingestion_controller').default['metadataPreview']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'knowledge_document_ingestion.store': {
    methods: ["POST"]
    pattern: '/api/v1/system/knowledge-documents'
    types: {
      body: ExtractBody<InferInput<(typeof import('#validators/knowledge_document').knowledgeDocumentValidator)>>
      paramsTuple: []
      params: {}
      query: ExtractQuery<InferInput<(typeof import('#validators/knowledge_document').knowledgeDocumentValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/knowledge_documents/ingestion_controller').default['store']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/knowledge_documents/ingestion_controller').default['store']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'knowledge_document_ingestion.store_batch': {
    methods: ["POST"]
    pattern: '/api/v1/system/knowledge-documents/batch'
    types: {
      body: ExtractBody<InferInput<(typeof import('#validators/knowledge_document').knowledgeDocumentRoleIdsValidator)>>
      paramsTuple: []
      params: {}
      query: ExtractQuery<InferInput<(typeof import('#validators/knowledge_document').knowledgeDocumentRoleIdsValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/knowledge_documents/ingestion_controller').default['storeBatch']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/knowledge_documents/ingestion_controller').default['storeBatch']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'knowledge_documents.update': {
    methods: ["PUT"]
    pattern: '/api/v1/system/knowledge-documents/:id'
    types: {
      body: ExtractBody<InferInput<(typeof import('#validators/knowledge_document').knowledgeDocumentValidator)>>
      paramsTuple: [ParamValue]
      params: { id: ParamValue }
      query: ExtractQuery<InferInput<(typeof import('#validators/knowledge_document').knowledgeDocumentValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/knowledge_documents/knowledge_documents_controller').default['update']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/knowledge_documents/knowledge_documents_controller').default['update']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'knowledge_documents.reindex': {
    methods: ["POST"]
    pattern: '/api/v1/system/knowledge-documents/:id/reindex'
    types: {
      body: {}
      paramsTuple: [ParamValue]
      params: { id: ParamValue }
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/knowledge_documents/knowledge_documents_controller').default['reindex']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/knowledge_documents/knowledge_documents_controller').default['reindex']>>>
    }
  }
  'knowledge_documents.destroy': {
    methods: ["DELETE"]
    pattern: '/api/v1/system/knowledge-documents/:id'
    types: {
      body: {}
      paramsTuple: [ParamValue]
      params: { id: ParamValue }
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/knowledge_documents/knowledge_documents_controller').default['destroy']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/knowledge_documents/knowledge_documents_controller').default['destroy']>>>
    }
  }
  'ai_automations.index': {
    methods: ["GET","HEAD"]
    pattern: '/api/v1/system/ai-automations'
    types: {
      body: {}
      paramsTuple: []
      params: {}
      query: ExtractQueryForGet<InferInput<(typeof import('#validators/ai_automation').aiAutomationListValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/ai_automations/ai_automations_controller').default['index']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/ai_automations/ai_automations_controller').default['index']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'ai_automations.preview': {
    methods: ["POST"]
    pattern: '/api/v1/system/ai-automations/preview'
    types: {
      body: ExtractBody<InferInput<(typeof import('#validators/ai_automation').aiAutomationSchedulePreviewValidator)>>
      paramsTuple: []
      params: {}
      query: ExtractQuery<InferInput<(typeof import('#validators/ai_automation').aiAutomationSchedulePreviewValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/ai_automations/ai_automations_controller').default['preview']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/ai_automations/ai_automations_controller').default['preview']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'ai_automation_runs.show': {
    methods: ["GET","HEAD"]
    pattern: '/api/v1/system/ai-automations/:id'
    types: {
      body: {}
      paramsTuple: [ParamValue]
      params: { id: ParamValue }
      query: ExtractQueryForGet<InferInput<(typeof import('#validators/ai_automation').aiAutomationRunListValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/ai_automations/runs_controller').default['show']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/ai_automations/runs_controller').default['show']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'ai_automation_management.store': {
    methods: ["POST"]
    pattern: '/api/v1/system/ai-automations'
    types: {
      body: ExtractBody<InferInput<(typeof import('#validators/ai_automation').aiAutomationValidator)>>
      paramsTuple: []
      params: {}
      query: ExtractQuery<InferInput<(typeof import('#validators/ai_automation').aiAutomationValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/ai_automations/management_controller').default['store']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/ai_automations/management_controller').default['store']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'ai_automation_management.update': {
    methods: ["PUT"]
    pattern: '/api/v1/system/ai-automations/:id'
    types: {
      body: ExtractBody<InferInput<(typeof import('#validators/ai_automation').aiAutomationUpdateValidator)>>
      paramsTuple: [ParamValue]
      params: { id: ParamValue }
      query: ExtractQuery<InferInput<(typeof import('#validators/ai_automation').aiAutomationUpdateValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/ai_automations/management_controller').default['update']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/ai_automations/management_controller').default['update']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'ai_automation_management.set_enabled': {
    methods: ["PATCH"]
    pattern: '/api/v1/system/ai-automations/:id/enabled'
    types: {
      body: ExtractBody<InferInput<(typeof import('#validators/ai_automation').aiAutomationEnabledValidator)>>
      paramsTuple: [ParamValue]
      params: { id: ParamValue }
      query: ExtractQuery<InferInput<(typeof import('#validators/ai_automation').aiAutomationEnabledValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/ai_automations/management_controller').default['setEnabled']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/ai_automations/management_controller').default['setEnabled']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'ai_automation_management.destroy': {
    methods: ["DELETE"]
    pattern: '/api/v1/system/ai-automations/:id'
    types: {
      body: {}
      paramsTuple: [ParamValue]
      params: { id: ParamValue }
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/ai_automations/management_controller').default['destroy']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/ai_automations/management_controller').default['destroy']>>>
    }
  }
  'ai_automation_runs.run_now': {
    methods: ["POST"]
    pattern: '/api/v1/system/ai-automations/:id/run'
    types: {
      body: {}
      paramsTuple: [ParamValue]
      params: { id: ParamValue }
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/ai_automations/runs_controller').default['runNow']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/ai_automations/runs_controller').default['runNow']>>>
    }
  }
  'ai_workflows.index': {
    methods: ["GET","HEAD"]
    pattern: '/api/v1/system/ai-workflows'
    types: {
      body: {}
      paramsTuple: []
      params: {}
      query: ExtractQueryForGet<InferInput<(typeof import('#validators/ai_workflow_validator').listAiWorkflowsValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/ai_workflows_controller').default['index']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/ai_workflows_controller').default['index']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'ai_workflows.tools': {
    methods: ["GET","HEAD"]
    pattern: '/api/v1/system/ai-workflows/tools'
    types: {
      body: {}
      paramsTuple: []
      params: {}
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/ai_workflows_controller').default['tools']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/ai_workflows_controller').default['tools']>>>
    }
  }
  'ai_workflows.store': {
    methods: ["POST"]
    pattern: '/api/v1/system/ai-workflows'
    types: {
      body: ExtractBody<InferInput<(typeof import('#validators/ai_workflow_validator').createAiWorkflowValidator)>>
      paramsTuple: []
      params: {}
      query: ExtractQuery<InferInput<(typeof import('#validators/ai_workflow_validator').createAiWorkflowValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/ai_workflows_controller').default['store']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/ai_workflows_controller').default['store']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'ai_workflows.show': {
    methods: ["GET","HEAD"]
    pattern: '/api/v1/system/ai-workflows/:id'
    types: {
      body: {}
      paramsTuple: [ParamValue]
      params: { id: ParamValue }
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/ai_workflows_controller').default['show']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/ai_workflows_controller').default['show']>>>
    }
  }
  'ai_workflows.update': {
    methods: ["PUT"]
    pattern: '/api/v1/system/ai-workflows/:id'
    types: {
      body: ExtractBody<InferInput<(typeof import('#validators/ai_workflow_validator').updateAiWorkflowValidator)>>
      paramsTuple: [ParamValue]
      params: { id: ParamValue }
      query: ExtractQuery<InferInput<(typeof import('#validators/ai_workflow_validator').updateAiWorkflowValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/ai_workflows_controller').default['update']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/ai_workflows_controller').default['update']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'ai_workflows.destroy': {
    methods: ["DELETE"]
    pattern: '/api/v1/system/ai-workflows/:id'
    types: {
      body: {}
      paramsTuple: [ParamValue]
      params: { id: ParamValue }
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/ai_workflows_controller').default['destroy']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/ai_workflows_controller').default['destroy']>>>
    }
  }
  'ai_workflows.publish': {
    methods: ["POST"]
    pattern: '/api/v1/system/ai-workflows/:id/publish'
    types: {
      body: ExtractBody<InferInput<(typeof import('#validators/ai_workflow_validator').publishAiWorkflowValidator)>>
      paramsTuple: [ParamValue]
      params: { id: ParamValue }
      query: ExtractQuery<InferInput<(typeof import('#validators/ai_workflow_validator').publishAiWorkflowValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/ai_workflows_controller').default['publish']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/ai_workflows_controller').default['publish']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'ai_workflows.versions': {
    methods: ["GET","HEAD"]
    pattern: '/api/v1/system/ai-workflows/:id/versions'
    types: {
      body: {}
      paramsTuple: [ParamValue]
      params: { id: ParamValue }
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/ai_workflows_controller').default['versions']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/ai_workflows_controller').default['versions']>>>
    }
  }
  'ai_workflows.rollback': {
    methods: ["POST"]
    pattern: '/api/v1/system/ai-workflows/:id/rollback'
    types: {
      body: ExtractBody<InferInput<(typeof import('#validators/ai_workflow_validator').rollbackAiWorkflowValidator)>>
      paramsTuple: [ParamValue]
      params: { id: ParamValue }
      query: ExtractQuery<InferInput<(typeof import('#validators/ai_workflow_validator').rollbackAiWorkflowValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/ai_workflows_controller').default['rollback']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/ai_workflows_controller').default['rollback']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'ai_workflows.run': {
    methods: ["POST"]
    pattern: '/api/v1/system/ai-workflows/:id/run'
    types: {
      body: ExtractBody<InferInput<(typeof import('#validators/ai_workflow_validator').runAiWorkflowValidator)>>
      paramsTuple: [ParamValue]
      params: { id: ParamValue }
      query: ExtractQuery<InferInput<(typeof import('#validators/ai_workflow_validator').runAiWorkflowValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/ai_workflows_controller').default['run']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/ai_workflows_controller').default['run']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'ai_workflows.runs': {
    methods: ["GET","HEAD"]
    pattern: '/api/v1/system/ai-workflows/:id/runs'
    types: {
      body: {}
      paramsTuple: [ParamValue]
      params: { id: ParamValue }
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/ai_workflows_controller').default['runs']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/ai_workflows_controller').default['runs']>>>
    }
  }
  'ai_workflows.resume_run': {
    methods: ["POST"]
    pattern: '/api/v1/system/ai-workflows/runs/:runId/resume'
    types: {
      body: ExtractBody<InferInput<(typeof import('#validators/ai_workflow_validator').resumeAiWorkflowRunValidator)>>
      paramsTuple: [ParamValue]
      params: { runId: ParamValue }
      query: ExtractQuery<InferInput<(typeof import('#validators/ai_workflow_validator').resumeAiWorkflowRunValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/ai_workflows_controller').default['resumeRun']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/ai_workflows_controller').default['resumeRun']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'ai_workflows.cancel_run': {
    methods: ["POST"]
    pattern: '/api/v1/system/ai-workflows/runs/:runId/cancel'
    types: {
      body: {}
      paramsTuple: [ParamValue]
      params: { runId: ParamValue }
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/ai_workflows_controller').default['cancelRun']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/ai_workflows_controller').default['cancelRun']>>>
    }
  }
  'data_sources.index': {
    methods: ["GET","HEAD"]
    pattern: '/api/v1/system/nl2sql/data-sources'
    types: {
      body: {}
      paramsTuple: []
      params: {}
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/nl2sql/data_sources_controller').default['index']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/nl2sql/data_sources_controller').default['index']>>>
    }
  }
  'data_sources.store': {
    methods: ["POST"]
    pattern: '/api/v1/system/nl2sql/data-sources'
    types: {
      body: ExtractBody<InferInput<(typeof import('#validators/data_source').createExternalDataSourceValidator)>>
      paramsTuple: []
      params: {}
      query: ExtractQuery<InferInput<(typeof import('#validators/data_source').createExternalDataSourceValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/nl2sql/data_sources_controller').default['store']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/nl2sql/data_sources_controller').default['store']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'data_sources.update': {
    methods: ["PUT"]
    pattern: '/api/v1/system/nl2sql/data-sources/:id'
    types: {
      body: ExtractBody<InferInput<(typeof import('#validators/data_source').updateDataSourceValidator)>>
      paramsTuple: [ParamValue]
      params: { id: ParamValue }
      query: ExtractQuery<InferInput<(typeof import('#validators/data_source').updateDataSourceValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/nl2sql/data_sources_controller').default['update']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/nl2sql/data_sources_controller').default['update']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'data_sources.destroy': {
    methods: ["DELETE"]
    pattern: '/api/v1/system/nl2sql/data-sources/:id'
    types: {
      body: {}
      paramsTuple: [ParamValue]
      params: { id: ParamValue }
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/nl2sql/data_sources_controller').default['destroy']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/nl2sql/data_sources_controller').default['destroy']>>>
    }
  }
  'data_sources.test': {
    methods: ["POST"]
    pattern: '/api/v1/system/nl2sql/data-sources/:id/test'
    types: {
      body: {}
      paramsTuple: [ParamValue]
      params: { id: ParamValue }
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/nl2sql/data_sources_controller').default['test']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/nl2sql/data_sources_controller').default['test']>>>
    }
  }
  'data_sources.refresh_schema': {
    methods: ["POST"]
    pattern: '/api/v1/system/nl2sql/data-sources/:id/refresh-schema'
    types: {
      body: {}
      paramsTuple: [ParamValue]
      params: { id: ParamValue }
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/nl2sql/data_sources_controller').default['refreshSchema']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/nl2sql/data_sources_controller').default['refreshSchema']>>>
    }
  }
  'data_sources.export_metadata': {
    methods: ["GET","HEAD"]
    pattern: '/api/v1/system/nl2sql/data-sources/:id/metadata/export'
    types: {
      body: {}
      paramsTuple: [ParamValue]
      params: { id: ParamValue }
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/nl2sql/data_sources_controller').default['exportMetadata']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/nl2sql/data_sources_controller').default['exportMetadata']>>>
    }
  }
  'data_sources.import_metadata': {
    methods: ["POST"]
    pattern: '/api/v1/system/nl2sql/data-sources/:id/metadata/import'
    types: {
      body: {}
      paramsTuple: [ParamValue]
      params: { id: ParamValue }
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/nl2sql/data_sources_controller').default['importMetadata']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/nl2sql/data_sources_controller').default['importMetadata']>>>
    }
  }
}
