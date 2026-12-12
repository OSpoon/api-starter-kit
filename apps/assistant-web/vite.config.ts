import { fileURLToPath, URL } from 'node:url'

import { webUpdateNotice } from '@plugin-web-update-notification/vite'

import AutoImport from 'unplugin-auto-import/vite'
import Components from 'unplugin-vue-components/vite'
import { defineConfig } from 'vite'
import tailwindcss from '@tailwindcss/vite'
import vue from '@vitejs/plugin-vue'
import vueDevTools from 'vite-plugin-vue-devtools'

const frontendSource = fileURLToPath(new URL('../frontend/src', import.meta.url))
const apiProxyTarget = process.env.VITE_DEV_API_PROXY_TARGET ?? 'http://localhost:13333'

export default defineConfig({
  plugins: [
    vue(),
    ...(process.env.TAURI_ENV_PLATFORM || process.env.ASSISTANT_MOBILE === 'true'
      ? []
      : [
          webUpdateNotice({
            versionType: 'build_timestamp',
            hiddenDefaultNotification: true,
            checkInterval: 10 * 60 * 1000,
            logVersion: false,
          }),
        ]),
    vueDevTools(),
    tailwindcss(),
    AutoImport({
      imports: ['vue', 'vue-router', 'vue-i18n', '@vueuse/core'],
      dts: false,
    }),
    Components({
      dirs: [`${frontendSource}/components/ai-chat`, `${frontendSource}/components/ui`],
      dts: 'src/components.d.ts',
    }),
  ],
  resolve: {
    alias: {
      '@': frontendSource,
      '@assistant': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  server: {
    port: 17070,
    host: true,
    proxy: {
      '/api/v1': {
        target: apiProxyTarget,
        changeOrigin: true,
      },
    },
  },
  build: {
    rollupOptions: {
      output: {
        manualChunks(id: string) {
          if (!id.includes('node_modules')) return undefined
          if (id.includes('/vue/') || id.includes('vue-router') || id.includes('/pinia/')) {
            return 'vue-vendor'
          }
          if (id.includes('vue-i18n')) return 'i18n-vendor'
          if (
            id.includes('reka-ui') ||
            id.includes('@lucide/vue') ||
            id.includes('class-variance-authority') ||
            id.includes('clsx') ||
            id.includes('tailwind-merge')
          ) {
            return 'ui-vendor'
          }
          if (id.includes('/@comark/') || id.includes('/comark/')) return 'markdown-vendor'
          return undefined
        },
      },
    },
  },
  root: fileURLToPath(new URL('.', import.meta.url)),
})
