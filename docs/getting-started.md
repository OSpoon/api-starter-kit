# 快速开始

本指南启动 PostgreSQL、backend 和管理端 Web。其他客户端和 Bot 按需启动，见[工程开发指南](development.md)。

## 环境要求

- Node.js `24.15.0`（仓库版本见 `.nvmrc`）
- pnpm `11.9.0`
- OpenSSL CLI（生成应用密钥和随机密码）
- 安装 [mkcert](https://github.com/FiloSottile/mkcert)。本地 `ace serve` 会按当前主机名和局域网地址自动生成证书到 `apps/backend/tmp/https`
- Docker Compose v2.17+，或可访问的 PostgreSQL 15+ 实例

## 安装与配置

```bash
pnpm install
cp apps/backend/.env.example apps/backend/.env
cp apps/frontend/.env.example apps/frontend/.env
openssl rand -hex 32
```

将生成的 64 个十六进制字符填入 `apps/backend/.env` 的 `APP_KEY`。同一文件中
`ADMIN_PASSWORD` 和 `DB_PASSWORD` 旁边标注了各自的 OpenSSL 生成命令；分别生成不同的高强度值，
管理员密码至少 15 位。
按部署域名调整 `apps/frontend/.env` 中的公开构建配置。不要提交 `.env` 文件或复用示例密码。
使用 Docker 发布应用端口或 Caddy HTTPS 入口时，再复制 `docker/.env.example` 为 `docker/.env`。

`ADMIN_EMAIL`、`ADMIN_PASSWORD` 和 `ADMIN_FULL_NAME` 用于初始化管理员。同邮箱账号已存在时，初始化不会重置密码，也不会自动启用已停用账号。

## 启动本地环境

使用内置菜单启动 PostgreSQL，执行迁移，再启动 backend 和管理端：

```bash
pnpm docker
pnpm --dir apps/backend exec node ace migration:run
pnpm dev
```

| 服务                 | 默认地址                           |
| -------------------- | ---------------------------------- |
| 管理端 Web           | `https://localhost:18080`          |
| Backend API          | `https://localhost:13333`          |
| OpenAPI UI（启用后） | `https://localhost:13333/api-docs` |

`pnpm dev` 只启动 backend 和管理端。本地 `ace serve` 默认以 HTTPS 启动 backend，并在 `HOST=0.0.0.0` 时打印局域网 Network 地址。启动时会按当前环境用 mkcert 生成证书到 `apps/backend/tmp/https`，无需配置证书路径。管理端开发服务复用同一套证书，默认监听 `https://localhost:18080`，浏览器请求同源 `/api/v1`，Vite 代理到 backend 的 `https://localhost:13333`。将 `apps/backend/.env` 中的 `HTTPS_ENABLED` 设为 `false` 时，backend 回退 HTTP，管理端页面仍使用 HTTPS，代理目标改回 `http://localhost:13333`。未安装 mkcert 时会回退到本地 OpenSSL CA，浏览器可能提示证书不受信任。assistant-web 开发服务复用同一套证书，默认监听 `https://localhost:17070`，代理到 backend 的 `https://localhost:13333`。`HTTPS_ENABLED=false` 时 assistant-web 页面仍使用 HTTPS，代理目标改回 `http://localhost:13333`。移动端开发服务同样复用这些证书，默认监听 `https://localhost:17080`，并按相同规则代理到 backend。桌面端开发连接 `https://localhost:17070`。Chrome 扩展和桌面端连接本地 API 时填写 `https://localhost:13333`。手机上的移动端页面或已安装应用连接本地 API 时，需要信任开发 CA，并填写主机的局域网 HTTPS 地址。OpenAPI UI 需要在 backend 环境中设置
`OPENAPI_DOCS_ENABLED=true`。本地开发通常无需启用 Turnstile、OAuth、LLM 或 Bot 配置；生产设置见[部署指南](deployment.md)。

登录后，可阅读[产品扩展指南](customization.md)开始构建业务功能；完整文档入口见[文档总览](README.md)。
