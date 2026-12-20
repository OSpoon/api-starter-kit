import { hooks } from '@adonisjs/core/app'
import { ensureDevHttps, trustDevHttpsCa } from '@api-starter-kit/local-https/dev-server'

export default hooks.devServerStarting(() => {
  const state = ensureDevHttps()
  trustDevHttpsCa(state)
})
