import { defineConfig } from '@foadonis/openapi'

import { appName } from '#config/app'

export default defineConfig({
  ui: 'scalar',
  document: {
    openapi: '3.0.0',
    info: {
      title: appName,
      version: '0.1.0',
      description: '全栈应用 API，涵盖账户、访问控制、助手、知识库、自动化和外部集成。',
    },
    servers: [
      {
        url: '/',
        description: '当前版本 API',
      },
    ],
    tags: [
      { name: 'Auth', description: '管理员登录、会话和双重身份验证' },
      { name: 'Account', description: '管理员资料、密码和安全设置' },
      { name: 'API Keys', description: '外部系统接入密钥管理' },
      { name: 'AiChat', description: 'AI 助手会话、消息、用量和受控操作' },
    ],
    components: {
      securitySchemes: {
        bearerAuth: {
          type: 'http',
          scheme: 'bearer',
          description: '管理员登录后返回的 Bearer Token。',
        },
        integrationApiKey: {
          type: 'apiKey',
          in: 'header',
          name: 'X-API-Key',
          description: 'API Key 管理页生成的全局助手集成密钥。',
        },
        embedSession: {
          type: 'apiKey',
          in: 'header',
          name: 'X-Embed-Session',
          description: '用于隔离同一嵌入 API Key 下不同浏览器会话的 UUID。',
        },
      },
    },
  },
})
