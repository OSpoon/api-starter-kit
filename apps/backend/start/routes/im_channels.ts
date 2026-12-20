import router from '@adonisjs/core/services/router'

import { middleware } from '#start/kernel'

const ChannelIdentitiesController = () =>
  import('#controllers/channel_identities/channel_identities_controller')
const ImConfigurationsController = () =>
  import('#controllers/im_configurations/im_configurations_controller')

export function registerImChannelRoutes() {
  router
    .group(() => {
      router
        .post('channel-identities/bind', [ChannelIdentitiesController, 'bind'])
        .use(middleware.throttle({ max: 5, windowSeconds: 60, key: 'user' }))
      router
        .post('channel-identities/wecom/unbind', [ChannelIdentitiesController, 'unbindWecom'])
        .use(middleware.throttle({ max: 5, windowSeconds: 60, key: 'user' }))
      router
        .post('channel-identities/feishu/unbind', [ChannelIdentitiesController, 'unbindFeishu'])
        .use(middleware.throttle({ max: 5, windowSeconds: 60, key: 'user' }))
      router
        .post('channel-identities/dingtalk/unbind', [ChannelIdentitiesController, 'unbindDingtalk'])
        .use(middleware.throttle({ max: 5, windowSeconds: 60, key: 'user' }))
    })
    .prefix('account')
    .as('profile')
    .use(middleware.auth())
    .use(middleware.throttle({ max: 30, windowSeconds: 60, key: 'user' }))

  router
    .group(() => {
      router
        .get('im-config', [ImConfigurationsController, 'index'])
        .use(middleware.permission(['im-config:read']))
      router
        .post('im-config', [ImConfigurationsController, 'store'])
        .use(middleware.permission(['im-config:update']))
      router
        .put('im-config/:id', [ImConfigurationsController, 'update'])
        .use(middleware.permission(['im-config:update']))
    })
    .prefix('system')
    .use(middleware.auth())
}
