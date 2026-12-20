import { fileURLToPath, URL } from 'node:url'
import { createRequire } from 'node:module'

import AutoImport from 'unplugin-auto-import/rspack'
import Components from 'unplugin-vue-components/rspack'

const frontendSource = fileURLToPath(new URL('../frontend/src', import.meta.url))
const uiSource = fileURLToPath(new URL('../../packages/ui/src', import.meta.url))
const apiClientSource = fileURLToPath(new URL('../../packages/api-client/src', import.meta.url))
const aiChatSource = fileURLToPath(new URL('../../packages/ai-chat/src', import.meta.url))
const assistantShellSource = fileURLToPath(
  new URL('../../packages/assistant-shell/src', import.meta.url)
)
const extensionSource = fileURLToPath(new URL('./src', import.meta.url))
const require = createRequire(import.meta.url)
const vueLoader = require.resolve('vue-loader')
const sharedVueRouterRuntime = require.resolve('vue-router/dist/vue-router.js')

/** @type {import('extension').FileConfig} */
export default {
  config: (config) => {
    config.resolve ??= {}
    config.resolve.alias = {
      ...config.resolve.alias,
      '@': frontendSource,
      '@extension': extensionSource,
      // Ensure shared views and router resolve a single vue-router runtime instance.
      'vue-router$': sharedVueRouterRuntime,
    }
    config.plugins ??= []
    config.plugins.push(
      AutoImport({
        include: [/\.[jt]sx?$/, /\.vue$/, /\.vue\?vue/, /\.vue\.[tj]sx?\?vue/],
        imports: ['vue', 'vue-router', 'vue-i18n', '@vueuse/core'],
        dts: false,
      }),
      Components({
        dirs: [`${aiChatSource}/components`, `${uiSource}/components/ui`],
        dts: false,
      })
    )
    config.module ??= {}
    config.module.rules ??= []
    config.module.rules.push({
      test: /\.vue$/,
      include: [extensionSource, frontendSource, uiSource, aiChatSource, assistantShellSource],
      loader: vueLoader,
    })
    config.module.rules.push({
      test: /\.(?:js|mjs|ts)$/,
      include: [frontendSource, uiSource, apiClientSource, aiChatSource, assistantShellSource],
      use: {
        loader: 'builtin:swc-loader',
        options: { detectSyntax: 'auto' },
      },
    })

    return config
  },
}
