import { fileURLToPath, URL } from 'node:url'

import { defineConfig, mergeConfig, type UserConfig } from 'vite'

process.env.ASSISTANT_MOBILE = 'true'

const assistantWebConfig = (await import('../assistant-web/vite.config')).default

export default defineConfig(async (env) => {
  const resolved =
    typeof assistantWebConfig === 'function' ? await assistantWebConfig(env) : assistantWebConfig

  return mergeConfig(resolved as UserConfig, {
    root: fileURLToPath(new URL('.', import.meta.url)),
    base: './',
    server: {
      host: true,
      port: 17080,
    },
    build: {
      outDir: fileURLToPath(new URL('./dist', import.meta.url)),
      emptyOutDir: true,
    },
  })
})
