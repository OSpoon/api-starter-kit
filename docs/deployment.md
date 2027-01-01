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

- Compose 设置 `NODE_ENV` 和 `HOST`。容器内保持 `PORT=13333`、`DB_PORT=5432`。
- 宿主机端口由 `docker/.env` 的 `BACKEND_PORT` 和 `POSTGRES_PORT` 控制。本地 Ace 直连数据库时，`DB_PORT` 要匹配 `POSTGRES_PORT`。
- ASR 和 TTS 使用包含版本路径的服务地址。免密服务可留空 API Key，修改地址时需重新提供密钥。Compose 的请求体上限为 20 MB，代理读取超时为 310 秒。ASR 和 TTS 的上游超时分别为 120 秒和 300 秒。
- TTS 留空音色 ID 时省略 `voice`，部分服务要求指定音色。开启克隆后只发送 `ref_audio` 和 `ref_text` 作为音色参数。迁移 0098、0099 独立存储音频密文及克隆开关，升级时同步更新后端、Worker 和客户端。朗读接口要求传入助手消息 ID。
- OAuth 和 Turnstile 见[后端环境示例](../apps/backend/.env.example)。在助手配置中选择模型并配置 Embedding、ASR 和 TTS，机器人凭据见[渠道配置](reference/ai-channel-bots.md)。

### 前端构建

Vite 和 Docker 构建都使用 `apps/frontend/.env`；CI 从示例文件生成该文件。Compose 将 frontend 配置传给构建目标，frontend 容器不读取运行时 `.env`；backend 和 PostgreSQL 从服务级 `env_file` 读取 `apps/backend/.env`。Compose 插值另外读取 `docker/.env`。

| 场景      | 设置                                                                                                |
| --------- | --------------------------------------------------------------------------------------------------- |
| 常规构建  | `VITE_PUBLIC_URL` 使用末尾带斜线的公开 URL。`VITE_API_URL` 留空表示同源。                           |
| Caddy     | `CADDY_DOMAIN` 只填域名。HTTPS 配置生成 `APP_URL`、OAuth 回跳地址和 `VITE_PUBLIC_URL`，API 为同源。 |
| 外部代理  | `DOCKER_BIND_ADDRESS` 默认仅本机可达。跨主机访问时绑定可达地址并限制来源。                          |
| 品牌      | 后端使用 `APP_NAME`，前端使用 `VITE_PLATFORM_NAME`。仓库链接由 `VITE_REPOSITORY_URL` 控制。         |
| Turnstile | 配置 `TURNSTILE_ENABLED`、`TURNSTILE_SECRET_KEY` 和 `VITE_TURNSTILE_SITE_KEY`。                     |

所有 `VITE_` 值均公开给浏览器，修改后需重新构建。

### HTTPS 入口

1. 将域名解析到服务器，开放公网端口 80 和 443。
2. Caddy 自动申请和续期证书，通过 HTTP 转发给管理端 Nginx。
3. 保留 `caddy-data` 和 `caddy-config` 卷。`down -v` 会删除证书数据。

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

### 项目名与数据卷

- 从仓库根目录运行 Compose，始终传入 `--project-directory .`。首次启动前确定项目目录名，不设置 `COMPOSE_PROJECT_NAME`。
- 目录名决定资源前缀。已有数据时，改名前先迁移或明确复用原卷。
- 外部卷需预先创建，并显式指定完整名称，例如 `name: "${COMPOSE_PROJECT_NAME}_postgres-data"`。

### 跨域客户端

使用 HTTPS 并在后端 `CORS_ORIGIN` 中允许实际来源。

| 客户端     | 来源或配置                                                                     |
| ---------- | ------------------------------------------------------------------------------ |
| 独立 Web   | 部署站点的 origin。嵌入页 CSP 还需允许助手站点的 `script-src` 和 `frame-src`。 |
| 移动端     | iOS 为 `capacitor://localhost`，Android 为 `https://localhost`。               |
| 桌面与扩展 | 目标平台的 Tauri origin 或 Chrome 扩展 origin。                                |

### MCP

- **stdio** 以服务用户运行，不受技能沙箱限制。默认关闭 `inheritEnv`，开启会传递后端完整环境。
- **Streamable HTTP** 只连接可信地址。容器间使用服务名，密钥放在请求头中。客户端不跟随重定向。
- 环境变量和请求头凭据加密保存，不回显。未接入交互式 OAuth 和旧式 HTTP+SSE。

### 统一存储与挂载目录

本地默认主目录为 `apps/backend/storage`，容器内统一通过 `STORAGE_ROOT=/data` 收口到 `/data`，两套环境使用相同的子目录结构（既有 Docker 卷名保持不变）：

| 子目录       | Docker 卷 / 宿主机源                                            | 用途                                                        |
| ------------ | --------------------------------------------------------------- | ----------------------------------------------------------- |
| `pi/`        | `PI_AGENT_DIR`（默认 `./apps/backend/storage/pi` → `/data/pi`） | Pi 运行时目录（含 `agent/`、`mcp/` 输出），需可写并持久化。 |
| `pi/skills/` | `assistant-skills`                                              | 应用管理的技能，多个服务共享。                              |
| `logs/`      | `backend-logs`                                                  | 后端运行日志（测试环境仍使用 `tmp/test-logs`）。            |
| `media/`     | `media-images`                                                  | 本地上传的图片。                                            |
| `charts/`    | `mcp-charts`                                                    | ECharts MCP `local` 模式默认 `STORAGE_LOCAL_DIR`。          |

当前 Pi runtime 设置 `noExtensions: true`，不从 `agent/` 安装或加载第三方 Pi 扩展包。技能和 MCP 的管理方式与权限边界见[AI 助手架构中的二次开发入口](ai-assistant-architecture.md#二次开发入口)。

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

变更现有 PostgreSQL volume 的 `DB_PASSWORD` 不会更新数据库内部密码；先轮换数据库用户密码，再更新配置。更新前可使用内置脚本备份/恢复数据库，并检查迁移状态：

```bash
./scripts/db-backup.sh
./scripts/db-restore.sh backups/postgres/<file>.dump

docker compose --project-directory . --env-file apps/backend/.env \
  -f docker/docker-compose.yml -f docker/docker-compose.app.yml \
  exec backend node ace migration:status
```

后端默认暴露 Prometheus 指标端点 `GET /api/v1/metrics`（可通过 `METRICS_ENABLED=false` 关闭，或设置 `METRICS_BEARER_TOKEN` 启用 Bearer Token 采集鉴权）；所有 Compose 服务均已配置 `restart: unless-stopped`、资源上限与容器日志轮转。

### 日志与排障

- 生产环境输出 JSON，开发环境控制台使用易读格式。Compose 卷 `backend-logs` 挂载到 `/data/logs`，按 `api`、`automation`、`wecom`、`feishu`、`dingtalk` 分目录。每个目录限一个进程写入。重建容器保留日志，删除卷会丢失日志。
- 每日或达到 `LOG_SIZE_MB`（默认 50 MiB）轮转，保留 `LOG_ARCHIVES`（默认 10）份历史和当前文件，不保证保留天数。Docker 标准输出独立轮转，每容器 20 MB × 5。旧版根目录文件不参与新轮转，按原留存策略单独处理。
- 在管理端后端日志页用响应头 `x-trace-id` 排查请求，关联 `agentRunId`、`automationRunId` 或 `workflowRunId`。需 `backend-logs:read`，实时流仅显示 API，历史按服务从新到旧翻页，支持跨文件按关键词和级别搜索。每页最多扫描 1 MiB（4 个 256 KiB 窗口），返回最多 500 行，空页可继续向前翻阅，超过窗口的单行可能跳过。
- `LOG_LEVEL` 默认 `info`，正常健康检查为 `debug`。非 SSE 请求达到 `HTTP_SLOW_MS`（默认 2000）记为慢请求。三个数值配置均为正整数。`HTTP_BODY_ROUTES` 默认留空，只可填写经过审查的逗号分隔 `METHOD /路由模板`，自由文本中的秘密无法可靠脱敏。
- 文件写入失败时，进程保留标准输出并向标准错误报告一次。修复磁盘空间或目录权限后重启对应服务，恢复文件写入。日志页只读文件，故障期间使用 Docker 日志排查。
- AI 阶段日志的 `firstTokenMs` 从助手消息开始计至首次非空文本或思考片段，重试日志记录次数和计划等待毫秒数。登录后的管理端和助手默认仅上报错误来源、类别、客户端和可选行号，每用户每分钟最多 10 次。嵌入会话不使用内置上报，已有自定义上报器或 `VITE_ERROR_REPORT_URL` 优先，外部端点可能收到完整异常。
- 月结后运行 `scripts/archive-audit-logs.sh YYYY-MM`，按 UTC 月份从 Compose PostgreSQL 导出到 `backups/audit/YYYY-MM.csv.gz`。文件含敏感审计数据，仅所有者可读写，需按组织策略加密保存。拒绝覆盖，不自动调度或清理数据库记录。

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
