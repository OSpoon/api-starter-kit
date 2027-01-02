# 安全与治理

本文概述系统安全边界。强制开发规则见根目录 [AGENTS.md](../AGENTS.md)；部署加固和环境配置见[部署指南](deployment.md)。

## 认证与凭据

- 密码登录与 GitHub 登录补全共用失败计数，连续失败 5 次锁定 15 分钟。启用 2FA 后，GitHub 登录补全在二次验证通过后才绑定账号。
- 注册关闭；首个管理员由 backend 初始化配置创建。
- 登录颁发的访问 token 默认 7 天过期（可通过 `ACCESS_TOKEN_EXPIRES_IN` 调整），会话失效时前端自动清理登录态并跳转登录页。
- 系统登录密码、2FA 和恢复码、API Key 与外部服务凭据由 backend 管理；`APP_KEY` 支持通过 `APP_PREVIOUS_KEYS` 配置旧密钥列表实现平滑轮换；独立移动身份验证器的 TOTP 账户保存在设备安全存储中。
- API Key、临时密码等敏感凭据只在明确的创建或重置流程中展示一次；不得写入日志、普通读取响应或浏览器持久化。
- 会话自动批准适用于普通查询、新增、编辑及普通工作流运行，范围见[助手能力](ai-assistant-capabilities.md)。安全敏感或不可逆操作仍需逐次人工确认。

## 授权与审计

- 用户通过角色获得 `resource:action` 权限；受保护 API 使用认证和命名权限 middleware，并由 Bouncer `access` ability 授权。
- `super-admin` 是受保护的引导角色；管理操作必须保留至少一个可用的超级管理员。IM 渠道仅支持已绑定系统账号的私聊用户，不提供群聊访客模式。
- 默认同时预置 4 个可按业务编辑或删除的通用角色（`is_system = false`）：`admin`（全部注册权限，但仍受 `middleware.superAdmin()` 限制，不能管理 MCP/Skills 或分配 `super-admin`）、`agent-operator`（知识库、基础 Agent/LLM/TTS、IM Bot、自动化任务与 AI 用量）、`auditor`（全模块只读与日志/审计查看）、`member`（`dashboard:view`、`knowledge:read` 及普通 AI 对话）。
- 委派管理权限不能超出操作者自身权限范围。
- 前端路由和控件显隐仅用于体验；backend 每次请求都重新鉴权。
- 管理操作和已确认的 AI 操作写入审计日志。

## 知识库与 AI

- 知识文档按角色过滤；群聊访客只访问公开文档。
- AI 知识问答先检索可访问的目录，再限定到本轮返回的文档检索正文；目录摘要不是回答证据。
- AI 查询只能使用注册模板；backend 每次校验权限、参数、范围和结果上限，并在共享 provider 边界做有限脱敏。该机制不等同完整 DLP，细节见[AI 助手架构](ai-assistant-architecture.md)。
- MCP stdio 进程以 backend 用户身份运行且不经过技能 sandbox；Streamable HTTP 请求由 backend 发起。只配置可信程序和 HTTP(S) 地址。stdio 环境变量与 HTTP 请求头凭据加密保存，读取配置时不回显。stdio 默认不继承 backend 环境变量；启用 `inheritEnv` 会把进程环境中的服务端密钥也交给 MCP 子进程。
- 有副作用的 AI 操作先创建持久化提议；逐次确认或会话自动批准执行前，backend 都重新检查会话归属、权限、有效期和目标状态。
- 模型文本、浏览器状态和聊天记录都不是授权依据；不得执行自由 SQL 或任意 shell。
- 查询审计不保存原始查询、正文摘录或敏感参数。

实现细节见[AI 助手架构](ai-assistant-architecture.md)和[知识库实现说明](knowledge-base.md)。

## 应用与部署

- Backend 是认证、校验、授权、数据和 API 契约的唯一权威。
- 生产错误响应不暴露堆栈或内部异常；登录、2FA 和用户级操作按系统策略限流。
- 桌面端、移动端和 Chrome 扩展不内置服务端密钥；扩展不读取网页内容，桌面端和移动端只申请实际所需的原生权限。
- 生产环境使用 HTTPS，限制 CORS、CSP（`/embed` 默认仅允许同源嵌入，可通过 `EMBED_FRAME_ANCESTORS` 配置白名单）、`TRUST_PROXY` 代理信任范围和数据库网络暴露，并按组织策略备份和保护数据库凭据。
- CI 通过 `.github/workflows/security.yml` 与 `.github/dependabot.yml` 执行 Secret 扫描、PR 依赖漏洞审查与周期性审计；GitHub 仓库原生的 Secret Scanning 和 Push Protection 仍建议由仓库管理员在设置中启用。
