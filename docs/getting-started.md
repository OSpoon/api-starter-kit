# 快速开始

本地基础服务包括 PostgreSQL、后端、管理端和定时助手 worker。

## 环境要求

- Node.js `24.15.0`（仓库版本见 `.nvmrc`）
- pnpm `11.9.0`
- 推荐安装 [mkcert](https://github.com/FiloSottile/mkcert) 并信任本地 CA。缺少 mkcert 时会回退到 OpenSSL，浏览器可能提示证书不受信任。
- OpenSSL CLI（生成密钥和密码）
- Docker Compose v2.17+，或可访问的 PostgreSQL 15+ 实例

## 安装与配置

```bash
pnpm install
cp apps/backend/.env.example apps/backend/.env
cp apps/frontend/.env.example apps/frontend/.env
openssl rand -hex 32
```

| 文件                 | 配置                                                                                                |
| -------------------- | --------------------------------------------------------------------------------------------------- |
| `apps/backend/.env`  | 将上一步的输出填入 `APP_KEY`。按文件内注释分别生成 `ADMIN_PASSWORD`（至少 15 位）和 `DB_PASSWORD`。 |
| `apps/frontend/.env` | 本地使用示例地址。所有 `VITE_` 值都对浏览器公开。                                                   |
| `docker/.env`        | 发布应用端口或使用 Caddy 时，从 `docker/.env.example` 复制并调整。                                  |

不要提交本地配置或复用密码。

`ADMIN_EMAIL`、`ADMIN_PASSWORD` 和 `ADMIN_FULL_NAME` 用于初始化管理员。同邮箱账号已存在时，初始化不会重置密码，也不会自动启用已停用账号。

## 启动本地环境

使用内置菜单启动 PostgreSQL，执行迁移，再启动 backend 和管理端：

```bash
pnpm docker
pnpm --dir apps/backend exec node ace migration:run
pnpm dev
```

| 服务                 | 默认地址                            |
| -------------------- | ----------------------------------- |
| 官网                 | `https://localhost:18080`           |
| 管理端 Web           | `https://localhost:18080/dashboard` |
| Backend API          | `https://localhost:13333`           |
| OpenAPI UI（启用后） | `https://localhost:13333/api-docs`  |

根目录 `pnpm dev` 启动后端、管理端和定时助手 worker。设置 `OPENAPI_DOCS_ENABLED=true` 可查看 AI 集成和嵌入接口。

官网首页无需登录，介绍核心能力与六类客户端，提供快速开始和文档入口。管理端位于 `/dashboard`，仍需登录并按权限访问。官网支持中英文与明暗配色切换，配色偏好与管理端共用，默认跟随系统。

品牌名称读取 `VITE_PLATFORM_NAME`。源码与文档链接读取 `VITE_REPOSITORY_URL`，指向 GitHub 仓库的 `main` 分支；未配置时隐藏这些外链。设置 `VITE_API_DOCS_URL` 可显示 AI 集成与嵌入接口文档入口。客户端入口提供源码及构建说明，不提供预构建安装包。

助手截图使用真实共享组件与示例对话数据，提供 3 倍像素密度，不连接在线演示。首屏以三维分层构图呈现后端能力与多端助手，组装动效播放一次后保持稳定。支持滚动时间线的浏览器提供整页分层视差，不支持时降级为静态区块；窄屏和系统减少动态效果模式下关闭视差。

## 本地连接

- 管理端、独立助手 Web（`17070`）和移动端开发页（`17080`）使用 HTTPS，复用 `apps/backend/tmp/https` 中的证书。
- Vite 将同源 `/api/v1` 请求转给后端。设置 `HTTPS_ENABLED=false` 只将后端和代理目标切换为 HTTP。
- 真机需信任开发 CA，并使用开发机的局域网地址。`HOST=0.0.0.0` 时后端启动日志会打印该地址。

其他客户端见[开发指南](development.md)，生产配置见[部署指南](deployment.md)。
