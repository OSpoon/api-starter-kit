import { hooks } from '@adonisjs/core/app'

import { ensureDevHttps, trustDevHttpsCa } from '../app/support/local_https/dev_server.js'

export default hooks.devServerStarting(() => {
  const state = ensureDevHttps()
  trustDevHttpsCa(state)
})
