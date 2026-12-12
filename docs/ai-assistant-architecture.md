# AI 助手架构

本文描述 backend AI runtime 的主要边界和数据流。用户可用能力见[AI 助手能力](ai-assistant-capabilities.md)；提示词与工具描述的源码位置见下文。具体 API schema 以 OpenAPI 为准。

## 运行时分层

```mermaid
flowchart TB
  A["HTTP / IM 输入"] --> B["controller / channel adapter"]
  B --> C["共享 Agent runtime"]
  C --> D["Agent Engine contract"]
  D --> E["Pi adapter"]
  E --> F["注册工具"]
  F --> G["查询 / 知识检索"]
  F --> H["变更提议"]
  H --> I["确认 API"]
  C --> J["SSE 或渠道响应"]
```

- `apps/backend/app/ai/agent` 定义 Agent、Tool、Event 和 Session 契约；Pi Coding Agent SDK 提供会话与扩展运行时，Pi adapter 接入模型 API。
- Backend 管理会话编排、提示策略、授权、审计、工具注册和持久化；可复用的领域逻辑位于 `apps/backend/app/services`。
- HTTP controller 处理会话归属、输入校验、消息持久化和 SSE 生命周期。渠道 adapter 将平台消息转换为共享 Agent 输入，不另建 AI runtime。
- `ai_agent_runtime` 组合模型配置与 backend 工具；替换 Agent adapter 不应复制授权、审计或领域 service。
- Pi SDK 提供会话、扩展生命周期和摘要生成；backend 保留摘要覆盖的消息边界、完整历史及数据库持久化。
- 内置工具、查询、操作和技能通过现有 registry 接入；技能内容是非可信输入，不能定义权限或替代工具契约。
- OpenAPI registry 在运行时读取 backend 构建的完整 OpenAPI document，不生成工具源码；公开 `/api-docs` 仅发布 AI 集成和嵌入助手接口。工具仅注册 `/api/v1` 下带 Bearer 安全定义并支持 JSON 请求与响应的 GET、POST、PUT、PATCH、DELETE 操作。登录、集成、嵌入、聊天、Agent 配置、凭证/账户安全和媒体接口仍排除；系统权限查询通过现有 API 开放，后端每次请求仍按当前用户权限校验。内置工具页按 HTTP 动词配置禁用、直接执行或确认后执行，默认 GET 直接执行、DELETE 禁用、其他动词确认后执行；破坏性操作、API Key 变更和 AI 自动化/评估写入仍创建确认提议。Web 用户可为当前会话启用自动批准，首次成功手动确认后该会话后续提议自动确认。执行时请求固定的 `APP_URL` 并转发当前用户 Bearer Token，使原 API 继续执行认证、Vine 校验和 Bouncer 权限判断；返回数据脱敏并限制在 96 KiB，操作记录审计日志。当前用户资料仅将角色和权限交给模型；审计日志移除 IP、User-Agent、metadata 和操作者邮箱。API Key 创建时原始密钥只经一次性凭据披露通道返回，不进入模型上下文。
- 所有 Agent 会话都使用 Pi Coding Agent SDK。Pi 使用统一根目录 `PI_AGENT_HOME`，默认在 `apps/backend/storage/pi`；子目录 `agent/` 保存设置和由助手配置页管理的扩展包，`skills/` 保存应用管理的技能，`mcp/` 保存 MCP 工具输出；会话对话历史仍持久化在数据库。生产 Compose 对 agent 根提供持久可写目录，并将原有 `assistant-skills` 持久卷挂载到 `skills/`。扩展包通过 Pi 包管理器安装、移除和更新，配置精确 npm 版本；backend 强制离线加载，避免会话启动时联网更新。Pi 和当前集成均不提供扩展沙箱：扩展模块在 backend 进程内运行，具有服务进程权限；安装前必须审查源码。技能脚本使用独立 OS 沙箱，但该沙箱不约束扩展模块。Pi extension 注册的工具会加入会话供模型调用；与应用工具重名时拒绝加载，避免覆盖应用工具。SDK 不加载 Pi skills、prompt templates、themes、context files 或自带 coding tools。
- MCP 支持管理员配置的 stdio 子进程和 Streamable HTTP。stdio 进程以 backend 用户身份运行且不经过技能 sandbox；HTTP 请求由 backend 发起。只配置可信程序和服务地址。每个工具可设置为直接执行或确认执行；新工具默认根据 `readOnlyHint` 初始化，之后以保存的逐工具策略为准。

## 提示词与工具描述的维护入口

| 内容                             | 源码位置                                                                                                                                  |
| -------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| Agent 系统、领域、渠道与摘要提示 | `apps/backend/app/ai/policy/ai_agent_prompt_policy.ts`                                                                                    |
| 工具描述与参数 schema            | `apps/backend/app/ai/registry/ai_agent_tool_registry.ts`、`apps/backend/app/ai/tools/`、`apps/backend/app/ai/agent/pi/tool_parameters.ts` |
| 动态 OpenAPI 工具                | `apps/backend/app/ai/registry/ai_agent_openapi_tool_registry.ts`                                                                          |
| 操作与确认续答                   | `apps/backend/app/ai/core/ai_agent_action_registry.ts`、`apps/backend/app/ai/chat/confirmed_tool_result_summary.ts`                       |
| 知识元数据提示                   | `apps/backend/app/services/knowledge_metadata_service.ts`                                                                                 |
| 界面文案与行为评估               | `apps/frontend/src/locales/`、`apps/backend/app/ai/evaluation/`、`apps/backend/tests/`                                                    |

行为规则变更同步更新 backend 测试或评估用例；用户可见文案以 locale 源文件为准。工具、查询、操作和确认契约见 [`apps/backend/AGENTS.md`](../apps/backend/AGENTS.md)。

## 查询与操作边界

系统用户、角色、权限、API Key 和审计日志查询统一通过动态 OpenAPI 工具调用现有 HTTP API。每个请求转发当前用户 Bearer Token，由目标 API 执行权限与参数校验。助手结果只保留必要字段；当前用户资料仅向模型提供角色和权限，审计日志移除 IP、User-Agent、metadata 和邮箱。模型请求在共享 Pi provider 边界统一脱敏：识别结构化敏感字段及邮箱、电话、IP、卡号和常见凭据格式；不等同完整 DLP，无法识别未标注姓名或图片内容。可逆映射仅缓存在 backend 进程内，闲置 24 小时清理，最多 256 个会话；凭据替换为不可逆的 `[REDACTED]`。重启、切换副本或缓存驱逐后，映射不保留。

有副作用的管理操作只创建持久化提议。确认 API 在执行前复核会话归属、权限、提议状态和目标当前状态，并记录审计。Web 会话可以选择在首次成功确认后自动批准当前会话后续提议；授权保存在会话记录中，切回逐次确认时撤销。模型生成的文本不参与授权判断。完整规范见 [`apps/backend/AGENTS.md`](../apps/backend/AGENTS.md) 的 AI 章节。

知识检索按目录与正文两阶段执行；正文检索只能使用本轮目录结果中的文档。字段、角色范围、审计和维护方式见[知识库实现说明](knowledge-base.md)。

管理员可从可信 Git 来源或单技能 ZIP 安装技能，新技能默认停用。启用后，Agent 可读取技能说明和资源；脚本由 backend 子进程在 OS sandbox 中运行，限制文件、网络、时长和输出。Node 脚本另受 Node Permission Model 限制。Linux 部署需允许 bubblewrap 建立所需 namespace；详细条件见[部署指南](deployment.md)。

## 会话与持久化

- `AiChatConversation` 和 `AiChatMessage` 保存完整历史；敏感信息只在发往模型的请求上下文中替换，脱敏映射不写入数据库。
- 模型上下文压缩只影响请求上下文；滚动摘要持久化在会话上，不能截断历史记录。
- Agent 私有快照用于恢复工具调用上下文；思考内容与图片二进制不进入该快照。
- 图片数据与消息关联保存在 PostgreSQL；历史接口只提供必要元数据，授权后的图片接口才返回原始内容。
- Confirmation 保存待确认提议，不向普通消息暴露敏感 payload。
- 一个回复可关联多个确认项；所有确认或取消决策完成后，Agent 才根据已保存结果生成汇总。

客户端中止、用户停止或请求超时会终止当前运行；已持久化消息保留，后续用户消息创建新的 Agent 运行。对话状态清理由共享状态服务负责。

## SSE 与客户端

Backend 将 Agent 事件转换为 SSE，包括阶段、计划、工具状态、确认、文本增量、完成和错误。运行详情按事件写入消息并由历史接口恢复。详情保留已结束的准备与模型阶段，同一工具调用按调用 ID 更新一条记录。即使回复未调用工具，也可查看运行汇总。失败的运行保留当时的耗时和已记录用量。只有工具主动提供白名单进度时才展示其内部进度。

共享 AI UI、API、认证与 locale 位于 `apps/frontend`。各入口职责如下：

| 客户端                | 负责内容                                                                      |
| --------------------- | ----------------------------------------------------------------------------- |
| 管理端                | 系统管理页面和浮动助手                                                        |
| `assistant-web`       | 复用共享助手组件的独立 Web 路由与页面壳                                       |
| 网站嵌入              | `assistant-web` 托管浮动助手 iframe 与 loader                                 |
| `assistant-desktop`   | 打包 assistant-web 的 Tauri 原生窗口                                          |
| `assistant-mobile`    | Capacitor 原生容器；复用 assistant-web 页面和共享 AI UI，并桥接拍照与相册选择 |
| `assistant-extension` | 将 assistant-web 装入 Chrome MV3 side panel                                   |

## 开发遥测

Pi telemetry 仅在 `NODE_ENV=development` 时启用。配置 `LANGFUSE_BASE_URL`、`LANGFUSE_PUBLIC_KEY` 和 `LANGFUSE_SECRET_KEY` 后，trace 会导出到 Langfuse；缺少配置时不向外部发送。Agent trace 记录模型、用量、成本、停止原因和工具标识，不附加原始提示词、回复、工具参数或查询结果。

变量示例见 backend [`.env.example`](../apps/backend/.env.example)。

## 验证

修改 Agent、查询或确认流程时，可运行 backend 全量测试和模型行为评估：

```bash
pnpm test:agent-workflows
pnpm --dir apps/backend exec node ace ai:evaluate
```
