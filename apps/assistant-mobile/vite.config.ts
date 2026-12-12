import { fileURLToPath, URL } from 'node:url'

import { mergeConfig } from 'vite'

process.env.ASSISTANT_MOBILE = 'true'

const assistantWebConfig = (await import('../assistant-web/vite.config')).default

export default mergeConfig(assistantWebConfig, {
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
