import router from '@adonisjs/core/services/router'

import { controllers } from '#generated/controllers'
import { middleware } from '#start/kernel'

const ApiKeysController = () => import('#controllers/api_keys/api_keys_controller')
const AuditLogsController = () => import('#controllers/audit_logs/audit_logs_controller')
const BackendLogsController = () => import('#controllers/backend_logs/backend_logs_controller')
const DashboardController = () => import('#controllers/dashboard/dashboard_controller')
const EmailAuthController = () => import('#controllers/mail/email_auth_controller')
const GithubOauthController = () => import('#controllers/github_oauth/github_oauth_controller')
const GithubOauthLoginController = () => import('#controllers/github_oauth/login_controller')
const HealthController = () => import('#controllers/health/health_controller')
const MailConfigurationsController = () =>
  import('#controllers/mail/mail_configurations_controller')
const MailTemplatesController = () => import('#controllers/mail/mail_templates_controller')
const MediaImagesController = () => import('#controllers/media_images/media_images_controller')
const PermissionsController = () => import('#controllers/permissions/permissions_controller')
const RolesController = () => import('#controllers/roles/roles_controller')
const SystemStatusController = () => import('#controllers/system_status/system_status_controller')
const TwoFactorAuthController = () =>
  import('#controllers/two_factor_auth/two_factor_auth_controller')
const UsersController = () => import('#controllers/users/users_controller')
const UserSecurityController = () => import('#controllers/users/security_controller')

export function registerHealthRoutes() {
  router.get('/api/v1/health', [HealthController, 'show'])
  router.get('/api/v1/health/ready', [HealthController, 'ready'])
  router.get('/api/v1/metrics', [HealthController, 'metrics'])
}

export function registerCoreSystemRoutes() {
  router
    .group(() => {
      router.post('signup', [controllers.newAccount.NewAccount, 'store']).as('signup')
      router.post('login', [controllers.accessTokens.AccessTokens, 'store']).as('login')
      router.get('github', [GithubOauthController, 'redirect']).as('github.redirect')
      router.get('github/callback', [GithubOauthController, 'callback']).as('github.callback')
      router.post('github/exchange', [GithubOauthLoginController, 'exchange']).as('github.exchange')
      router.post('github/complete', [GithubOauthLoginController, 'complete']).as('github.complete')
      router.post('2fa/verify', [TwoFactorAuthController, 'verify']).as('two_factor.verify')
      router.post('password/forgot', [EmailAuthController, 'forgotPassword']).as('password.forgot')
      router.post('password/reset', [EmailAuthController, 'resetPassword']).as('password.reset')
      router.post('email/verify', [EmailAuthController, 'verifyEmail']).as('email.verify')
    })
    .prefix('auth')
    .as('auth')
    .use(middleware.throttle({ max: 10, windowSeconds: 60, key: 'ip', shared: true }))

  router
    .group(() => {
      router.get('profile', [controllers.profile.Profile, 'show'])
      router.put('password', [controllers.profile.Profile, 'changePassword'])
      router
        .post('github/unlink', [controllers.profile.Profile, 'unlinkGithub'])
        .as('github.unlink')
      router.post('2fa/generate', [TwoFactorAuthController, 'generate']).as('two_factor.generate')
      router.post('2fa/enable', [TwoFactorAuthController, 'enable']).as('two_factor.enable')
      router.post('2fa/disable', [controllers.profile.Profile, 'disableTwoFactor'])
      router
        .post('email/verification', [EmailAuthController, 'sendVerification'])
        .as('email.verification')
      router.post('logout', [controllers.accessTokens.AccessTokens, 'destroy'])
      router.post('github/link', [GithubOauthController, 'beginLink']).as('github.link')
    })
    .prefix('account')
    .as('profile')
    .use(middleware.auth())
    .use(middleware.throttle({ max: 30, windowSeconds: 60, key: 'user' }))

  router
    .get('dashboard/overview', [DashboardController, 'overview'])
    .use(middleware.auth())
    .use(middleware.permission(['dashboard:view']))

  router
    .get('api-keys', [ApiKeysController, 'index'])
    .use(middleware.auth())
    .use(middleware.permission(['api-keys:read']))
  router
    .post('api-keys', [ApiKeysController, 'store'])
    .use(middleware.auth())
    .use(middleware.permission(['api-keys:create']))
  router
    .put('api-keys/:id', [ApiKeysController, 'update'])
    .use(middleware.auth())
    .use(middleware.permission(['api-keys:update']))
  router
    .delete('api-keys/:id', [ApiKeysController, 'destroy'])
    .use(middleware.auth())
    .use(middleware.permission(['api-keys:delete']))

  router
    .group(() => {
      router
        .get('status', [SystemStatusController, 'show'])
        .use(middleware.permission(['system-status:read']))
      router
        .get('ai-overview', [SystemStatusController, 'aiOverview'])
        .use(middleware.permission(['system-status:read']))
      router
        .post('logs/client-errors', [BackendLogsController, 'clientError'])
        .use(middleware.throttle({ max: 10, windowSeconds: 60, key: 'user' }))
      router
        .get('logs/history', [BackendLogsController, 'history'])
        .use(middleware.permission(['backend-logs:read']))
      router
        .get('logs/live', [BackendLogsController, 'live'])
        .use(middleware.permission(['backend-logs:read']))
      router.get('users', [UsersController, 'index']).use(middleware.permission(['users:read']))
      router.post('users', [UsersController, 'store']).use(middleware.permission(['users:create']))
      router
        .put('users/:id', [UsersController, 'update'])
        .use(middleware.permission(['users:update']))
      router
        .post('users/:id/reset-password', [UserSecurityController, 'resetPassword'])
        .use(middleware.permission(['users:update']))
      router
        .patch('users/:id/status', [UserSecurityController, 'setStatus'])
        .use(middleware.permission(['users:update']))
      router
        .delete('users/:id', [UserSecurityController, 'destroy'])
        .use(middleware.permission(['users:delete']))
      router
        .get('roles/catalog', [RolesController, 'catalog'])
        .use(middleware.permission(['roles:read']))
      router.get('roles', [RolesController, 'index']).use(middleware.permission(['roles:read']))
      router.post('roles', [RolesController, 'store']).use(middleware.permission(['roles:create']))
      router
        .put('roles/:id', [RolesController, 'update'])
        .use(middleware.permission(['roles:update']))
      router
        .delete('roles/:id', [RolesController, 'destroy'])
        .use(middleware.permission(['roles:delete']))
      router
        .get('permissions/catalog', [PermissionsController, 'catalog'])
        .use(middleware.permission(['permissions:read']))
      router
        .get('permissions', [PermissionsController, 'index'])
        .use(middleware.permission(['permissions:read']))
      router
        .get('audit-logs', [AuditLogsController, 'index'])
        .use(middleware.permission(['audit-logs:read']))
      router
        .get('mail-config', [MailConfigurationsController, 'show'])
        .use(middleware.permission(['mail-config:read']))
      router
        .put('mail-config', [MailConfigurationsController, 'update'])
        .use(middleware.permission(['mail-config:update']))
      router
        .post('mail-config/test', [MailConfigurationsController, 'test'])
        .use(middleware.permission(['mail-config:update']))
      router
        .get('mail-templates', [MailTemplatesController, 'index'])
        .use(middleware.permission(['mail-config:read']))
      router
        .post('mail-templates', [MailTemplatesController, 'store'])
        .use(middleware.permission(['mail-config:update']))
      router
        .put('mail-templates/:id', [MailTemplatesController, 'update'])
        .use(middleware.permission(['mail-config:update']))
      router
        .post('mail-templates/:id/test', [MailTemplatesController, 'test'])
        .use(middleware.permission(['mail-config:update']))
      router
        .delete('mail-templates/:id', [MailTemplatesController, 'destroy'])
        .use(middleware.permission(['mail-config:update']))
    })
    .prefix('system')
    .use(middleware.auth())

  router
    .post('media/images', [MediaImagesController, 'upload'])
    .use(middleware.auth())
    .use(middleware.throttle({ max: 20, windowSeconds: 60, key: 'user' }))
  router
    .get('media/images/:fileName', [MediaImagesController, 'show'])
    .use(middleware.throttle({ max: 120, windowSeconds: 60, key: 'ip' }))
}
