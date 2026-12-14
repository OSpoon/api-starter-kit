# 部署指南

Compose 文件按服务拆分：基础文件定义 PostgreSQL，应用、助手 Web 和 IM Bot 通过 overlay 按需启动。桌面端、移动端应用和 Chrome 扩展单独构建，不属于 Compose 服务。

## 配置

需要 OpenSSL CLI、Docker Engine 和 Docker Compose v2.17+（支持重复 `--env-file`）、外网访问，以及足够的持久化磁盘空间。所有 Compose 命令从仓库根目录运行。

复制并填写环境变量文件：

```bash
cp apps/backend/.env.example apps/backend/.env
cp apps/frontend/.env.example apps/frontend/.env
cp docker/.env.example docker/.env
```

生产部署前，使用 `apps/backend/.env.example` 中的命令分别生成 `APP_KEY`、管理员密码和数据库密码；不要复用密码。管理员密码至少 15 位。不要提交 `.env`，或将服务端密钥放进 frontend 或 Docker 配置。

Backend 主要配置：

| 变量                                               | 要求                                                                 |
| -------------------------------------------------- | -------------------------------------------------------------------- |
| `APP_KEY`                                          | 用 `openssl rand -hex 32` 生成稳定的高强度密钥；更换会影响加密数据。 |
| `APP_NAME`                                         | 产品展示名，用于 backend 日志、OpenAPI 和 TOTP issuer。              |
| `APP_URL`                                          | Backend 对外 URL。                                                   |
| `ADMIN_EMAIL`、`ADMIN_PASSWORD`、`ADMIN_FULL_NAME` | 首次初始化管理员；已有同邮箱账号不会重置密码。                       |
| `DB_USER`、`DB_PASSWORD`、`DB_DATABASE`            | PostgreSQL 凭据；不得与其他密码复用。                                |
| `CORS_ORIGIN`                                      | 跨域客户端的 origin，多个值以逗号分隔；同源访问由 Nginx 代理。       |
| `SESSION_DRIVER`、`OPENAPI_DOCS_ENABLED`           | 按部署策略设置；生产环境通常关闭 API 文档。                          |

`NODE_ENV` 和 `HOST` 由生产 Compose 设置。Docker 中 backend 继续监听 `PORT`，容器端口固定为 `13333`，因此生产 `apps/backend/.env` 应保持 `PORT=13333`；宿主机映射端口用 `docker/.env` 的 `BACKEND_PORT` 调整。`DB_PORT` 是 backend 连接 PostgreSQL 的端口：本地 `ace` 连的是宿主机映射端口，Docker backend 连的是容器内 `5432`。因此 Docker 部署保持 `DB_PORT=5432`；若只改宿主机 `POSTGRES_PORT`，本地开发再把 `DB_PORT` 改成同一个宿主机端口。知识库分块、上下文压缩和 `KNOWLEDGE_PROVIDER` 使用代码默认值，需要调整时再写入 backend `.env`。OAuth 和 Turnstile 等可选配置见 `.env.example`。LLM、Embedding、ASR、TTS 与 Bot 凭据在系统「Agent 配置」中维护。

### 前端构建

Vite 和 Docker 构建都使用 `apps/frontend/.env`；CI 从示例文件生成该文件。Compose 将 frontend 配置传给构建目标，frontend 容器不读取运行时 `.env`；backend 和 PostgreSQL 从服务级 `env_file` 读取 `apps/backend/.env`。Compose 插值另外读取 `docker/.env`。

`VITE_PUBLIC_URL` 必须是带末尾斜线的前端公开 URL；普通 Docker 构建时需自行设置，`VITE_API_URL` 留空表示同源 API。使用 HTTPS Compose overlay 时，只需在 `docker/.env` 将 `CADDY_DOMAIN` 设为管理端域名（不带协议或路径）；overlay 会据此生成 backend 的 `APP_URL`、GitHub OAuth 前端回跳地址，以及 frontend 的 `VITE_PUBLIC_URL`，并将 `VITE_API_URL` 留空。`DOCKER_BIND_ADDRESS` 默认是 `127.0.0.1`，因此宿主机直连端口仅本机可用；若反向代理运行在另一台机器，需改成可达的宿主机地址并用防火墙限制来源。Frontend 只从自己的 `.env` 读取 `VITE_PLATFORM_NAME`；backend 只从自己的 `.env` 读取 `APP_NAME`。两者可独立设置，若共享品牌则将它们设为相同值。`VITE_REPOSITORY_URL` 设置用户菜单中的可选仓库链接。其他 `VITE_` 值均会公开给浏览器，修改后需重新构建。Turnstile 需设置 `TURNSTILE_ENABLED`、`TURNSTILE_SECRET_KEY` 和 `VITE_TURNSTILE_SITE_KEY`。

### HTTPS 入口

Docker 应用容器内部仍通过 HTTP 通信；可选的 `docker-compose.https.yml` overlay 会启动 Caddy，在宿主机监听 `80/443`，为 `CADDY_DOMAIN` 自动申请和续期公有证书，再将流量转发给管理端 Nginx。DNS 必须指向这台服务器，并允许公网访问 `80/443`。Caddy 的证书和运行配置保存在 `caddy-data`、`caddy-config` volumes 中；常规 `down` 会保留它们，`down -v` 会删除证书数据。

使用 `pnpm docker` 时选择「HTTPS 入口（Caddy）」，或手动运行：

```bash
docker compose --project-directory . --env-file apps/backend/.env --env-file apps/frontend/.env --env-file docker/.env \
  -f docker/docker-compose.yml \
  -f docker/docker-compose.app.yml \
  -f docker/docker-compose.https.yml config

docker compose --project-directory . --env-file apps/backend/.env --env-file apps/frontend/.env --env-file docker/.env \
  -f docker/docker-compose.yml \
  -f docker/docker-compose.app.yml \
  -f docker/docker-compose.https.yml up -d --build
```

HTTPS overlay 默认只为管理端配置 Caddy 站点。助手 Web 是独立的可选服务，需为其域名增加对应的 Caddy 站点并把 `reverse_proxy` 指向 `assistant-web:18080`。如果使用已有宿主机反向代理，应将 Docker 应用端口保持在 loopback 或仅允许代理访问。

Compose 项目名跟随项目目录名。首次启动前将新项目的仓库目录改为产品 slug。本仓库的 Compose 文件放在 `docker/` 下，因此从仓库根目录运行 Compose 时都要加 `--project-directory .`，资源会自动使用仓库目录名作为前缀。无需设置顶层 `name` 或额外项目名变量；如果旧 backend `.env` 中仍有 `COMPOSE_PROJECT_NAME`，请删除，它会覆盖目录名。当前 volume 由 Compose 管理，声明 `postgres-data:` 即可自动获得项目前缀；仅在使用 `external: true` 时才需要指定完整名称，例如 `name: "${COMPOSE_PROJECT_NAME}_postgres-data"`，并预先创建该 volume。首次启动后改动项目目录名会改变资源前缀；已有数据需继续使用原 volume 或先迁移。

助手 Web 本地开发地址为 `https://localhost:17070`，移动端开发地址为 `https://localhost:17080`，两者均可在连接页选择 API 服务。跨域部署需使用 HTTPS，并将客户端 origin 加入 backend 的 `CORS_ORIGIN`。移动端原生请求的 origin 为 iOS `capacitor://localhost` 和 Android `https://localhost`；桌面端需加入目标平台的 Tauri origin。嵌入网站时，其 CSP 需允许助手 Web 的 `script-src` 和 `frame-src`，backend CORS 也需允许该 origin。客户端详情见[助手 Web](../apps/assistant-web/README.md)、[桌面端](../apps/assistant-desktop/README.md)、[移动端](../apps/assistant-mobile/README.md)和[扩展](../apps/assistant-extension/README.md)。

MCP 支持 stdio 子进程和 Streamable HTTP，配置项对应 `pi-mcp` transport 选项。stdio 命令以 backend OS 用户身份运行，不经过技能 sandbox；可配置 `inheritEnv`、`stderr`、`maxMessageBytes`、`maxStderrBytes` 和 `closeTimeoutMs`。`inheritEnv` 默认关闭，开启后会把 backend 的完整环境变量传给 MCP 进程。HTTP 可配置 `openGetStream`、`maxMessageBytes` 和 `reconnect`。HTTP 请求由 backend 发起，因此只配置可信的 HTTP(S) 地址；容器间使用 Docker 网络服务名，例如 `http://elasticsearch:9200/mcp`，不要用 backend 容器内的 `localhost`。密钥应放在 HTTP 请求头中，不要放在 URL；客户端不会跟随 HTTP 重定向。stdio 环境变量和 HTTP 请求头凭据均加密保存在数据库中，读取配置时不回显。库的 OAuth helper 需要交互授权和令牌生命周期管理，本项目暂未接入；旧式 HTTP+SSE transport 不在该库支持范围内。

### Pi Coding Agent packages

Pi 使用统一目录根，按用途分为 `agent/`、`skills/` 和 `mcp/`：`agent/` 存放设置和扩展包，`skills/` 存放应用管理的技能，`mcp/` 存放 MCP 工具输出。开发时默认根目录为 `apps/backend/storage/pi`；首次运行 Ace 命令会把旧 `apps/backend/config/pi` 整体迁移到新位置，并将旧版 `skills/.agents/<name>` 技能目录迁至当前 `skills/.agents/skills/<name>`。若新旧目录冲突，命令会停止并提示手动合并，原数据不会被覆盖。生产 Compose 中容器路径为 `/data/pi`，技能子目录继续使用原有 `assistant-skills` 持久卷。

所有会话始终使用 Pi Coding Agent SDK；缺少配置或扩展加载失败时会报错，不会回退到旧 Agent 路径。管理员可在「助手配置 → 扩展」中安装、移除和更新社区 Pi extension package。输入精确 npm 版本，例如 `npm:@scope/package@1.2.3`；安装和版本变更复用 Pi 自带包管理器，成功后由新会话加载。只有 `agent-config:update` 权限可管理扩展，包代码在 backend Agent 进程内运行。

Compose 的 `PI_AGENT_DIR` 是宿主机上的统一目录根；不设置时使用仓库提供的默认配置。该目录必须允许 backend 容器用户写入并持久保存，因为页面安装或更新包时会修改 `agent/settings.json` 和 Pi 包目录；skills 子目录仍由持久卷提供。扩展包在安装前应由管理员核对来源、版本和工具行为；扩展代码以 backend 进程权限运行。backend 的 Agent 会离线加载已安装包，避免会话启动时隐式联网更新。Pi extension 注册的工具会在新会话中启用并交给模型调用；与应用工具重名的扩展无法加载。Pi 原生 skills、prompt templates、themes、项目上下文文件和自带模型工具不会自动启用。

## 首次启动与更新

检查 Compose 配置并启动 PostgreSQL、backend 和管理端：

```bash
docker compose --project-directory . --env-file apps/backend/.env --env-file apps/frontend/.env --env-file docker/.env \
  -f docker/docker-compose.yml \
  -f docker/docker-compose.app.yml config

docker compose --project-directory . --env-file apps/backend/.env --env-file apps/frontend/.env --env-file docker/.env \
  -f docker/docker-compose.yml \
  -f docker/docker-compose.app.yml up -d --build
```

更新核心服务重复执行 `up -d --build`。按需启动独立助手 Web 或 IM Bot：

```bash
# 助手 Web
docker compose --project-directory . --env-file apps/backend/.env --env-file apps/frontend/.env --env-file docker/.env \
  -f docker/docker-compose.yml -f docker/docker-compose.app.yml \
  -f docker/docker-compose.assistant-web.yml up -d --build assistant-web ai-automation-worker

# IM Bot
docker compose --project-directory . --env-file apps/backend/.env --env-file docker/.env \
  -f docker/docker-compose.yml -f docker/docker-compose.app.yml \
  -f docker/docker-compose.im.yml up -d
```

`pnpm docker` 也可交互启动服务组。应用 overlay 会在 backend 启动前运行数据库迁移；backend 和 Bot 会等待依赖健康检查通过。

变更现有 PostgreSQL volume 的 `DB_PASSWORD` 不会更新数据库内部密码；先轮换数据库用户密码，再更新配置。更新前备份数据库并检查迁移状态：

```bash
docker compose --project-directory . -f docker/docker-compose.yml exec postgres \
  sh -c 'pg_dump -U "$DB_USER" -d "$DB_DATABASE"' > backup.sql

docker compose --project-directory . --env-file apps/backend/.env \
  -f docker/docker-compose.yml -f docker/docker-compose.app.yml \
  exec backend node ace migration:status
```

## 服务与数据

| Overlay                            | 服务                           | 端口                                                                                   |
| ---------------------------------- | ------------------------------ | -------------------------------------------------------------------------------------- |
| `docker-compose.yml`               | PostgreSQL                     | `127.0.0.1:5432`（`POSTGRES_PORT` 可改宿主机端口）                                     |
| `docker-compose.app.yml`           | backend、自动化 worker、管理端 | `127.0.0.1:13333`、`127.0.0.1:18080`（`BACKEND_PORT`、`FRONTEND_PORT` 可改宿主机端口） |
| `docker-compose.assistant-web.yml` | 助手 Web                       | `127.0.0.1:17070`（`ASSISTANT_WEB_PORT` 可改宿主机端口）                               |
| `docker-compose.https.yml`         | Caddy HTTPS 入口               | `80`、`443`                                                                            |
| `docker-compose.im.yml`            | 企业微信、飞书、钉钉 Bot       | 不映射宿主机端口                                                                       |

PostgreSQL volume `postgres-data` 保存应用数据；backend volume `media-images` 保存本地上传的图片。`docker compose --project-directory . down` 保留 volume；`down -v` 会删除所选配置声明的 volume 和数据。

Agent 技能脚本使用 bubblewrap 隔离，宿主机需支持 user namespace 和所需 capability。Ubuntu 26 默认 AppArmor 配置可能阻止运行；不要用 `privileged` 或 `seccomp=unconfined` 绕过。目标环境不支持时，禁用技能脚本或使用独立 Docker daemon/VM。

IM Bot 是独立 worker，未配置渠道时会等待配置；异常退出后需由运维流程恢复。渠道配置和排障见[机器人对接指南](reference/ai-channel-bots.md)。

自动化 worker 与 backend 共用镜像和数据库，负责排队执行服务器侧计划任务并投递 webhook；Compose 会随应用服务启动它。

## 上线检查与排障

- 密码、`APP_KEY` 和外部 secret 已替换示例值；数据库已备份。
- `CORS_ORIGIN` 与已部署客户端 origin 一致；桌面端按平台配置 Tauri origin，移动端加入 iOS 与 Android Capacitor origin。
- PostgreSQL 仅绑定 loopback，backend 未暴露不必要的管理端口。
- Compose 配置、容器健康检查和 `/api/v1/health/ready` 均正常。
- 启用的 OAuth、Turnstile、AI、ASR 和 Bot 已从容器网络验证连通。
- 按[安全与治理](security.md)完成凭据、网络和备份配置。

| 问题              | 检查                                             |
| ----------------- | ------------------------------------------------ |
| PostgreSQL 不健康 | 检查数据库变量和日志；已有 volume 不要直接删除。 |
| Backend 重启      | 检查 `APP_KEY`、数据库连接、环境变量和迁移日志。 |
| Web API 请求失败  | 检查 backend 健康状态、同源代理和 CORS 配置。    |
| Bot 配置未生效    | 检查 worker 日志、PostgreSQL 连接和渠道配置。    |

发布管理端或助手 Web 时上传完整 `dist/`；HTML 和版本检查 JSON 不应缓存，带哈希资源可长期缓存。仓库 Nginx 已配置该策略。

### MinerU PDF 附件

在「助手配置 → 内置工具」开启「读取 PDF 附件」时，通过弹窗配置 MinerU API Token。
凭据通过 Web 配置并加密存储。清除后须重新配置才能提交新解析任务。
任务提交成功后保留该批次对应的加密凭据，以便凭据更换后仍可查询原批次。任务结束后清理批次凭据。
服务端需要访问
`mineru.net`、`mineru.oss-cn-shanghai.aliyuncs.com` 和 `cdn-mineru.openxlab.org.cn`。
只有用户同意将当前附件传给 MinerU 且助手需要读取时，后端才上传该 PDF。
原文件在确认上传后从本地附件记录移除，解析文本随会话保存，删除会话会级联清理本地附件。
第三方的保留和删除按 MinerU 的服务条款执行。
