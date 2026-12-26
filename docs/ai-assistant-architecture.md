# AI 助手架构

Pi 会话状态使用包含 version 和 messages 的版本化对象。聊天历史独立持久化，恢复上下文时只读取当前版本。

本文描述 backend AI runtime 的主要边界和数据流。用户可用能力见[AI 助手能力](ai-assistant-capabilities.md)；提示词与工具描述的源码位置见下文。具体 API schema 以 OpenAPI 为准。

## 运行时分层

```mermaid
flowchart TB
  A["HTTP / IM 输入"] --> B["controller / channel adapter"]
  B --> C["共享 Agent runtime"]
  C --> D["createPiAgentSession"]
  D --> E["Pi AgentSession"]
  E --> F["注册工具 / MCP / 原生技能"]
  F --> G["查询 / 知识检索"]
  F --> H["变更提议"]
  H --> I["确认 API"]
  C --> J["SSE 或渠道响应"]
```

- `apps/backend/app/ai/agent` 定义 Agent、Tool、Event 和 Session 契约，并复用 `@earendil-works/pi-ai` / `@earendil-works/pi-telemetry` 原生类型；`createPiAgentSession` 直接基于 Pi `AgentSession` 提供会话、原生技能加载与工具调用运行时。
- Backend 管理会话编排、提示策略、授权、审计、工具注册和持久化；可复用的领域逻辑位于 `apps/backend/app/services`。
- HTTP controller 处理会话归属、输入校验、消息持久化和 SSE 生命周期。渠道 adapter 将平台消息转换为共享 Agent 输入，不另建 AI runtime。
- `ai_agent_runtime` 组合模型配置与 backend 工具，并通过 Pi 原生 `customTools` 与 `allowedToolNames` 控制可见范围。工作流 LLM 节点与知识元数据提取也通过 `completeConfiguredAiChat` 复用 Pi provider 与请求脱敏边界。
- Pi AgentSession 负责自动压缩、上下文溢出恢复和瞬时错误重试。传入 `initialPrompt` 的单次运行在 `agent_settled` 后结束事件流。手动调用 `prompt()` 的多轮会话通过 Pi `EventStream` 持续接收事件，每轮发出 `agent_settled`，调用方须在 `finally` 中调用 `dispose()` 关闭事件流并释放会话。
- 对于不超过 8192 个 token 的 OpenAI 兼容模型窗口，若 Pi 将输出上限压至 1，服务端按请求的 UTF-8 字节数估计剩余空间并预留 256 个 token。仅在空间足够时恢复部分或全部输出额度，且不超过请求与模型各自的上限。
- AI_AGENT_CONTEXT_SUMMARY_ENABLED 默认开启，AI_AGENT_CONTEXT_KEEP_RECENT_TOKENS 默认保留最近 6000 个 token，最多占可用输入窗口的一半。压缩失败或 Pi 找不到可用切分位置且输入仍超出预算时，仅在本次模型请求中保留系统指令、当前轮及预算内的最近完整轮次。当前轮及关联的工具调用会完整保留，单轮内容过大时仍可能超出窗口。截断的摘要不会写入会话。后端保留完整历史，压缩摘要仅持久化在会话的 `contextSummary`（与边界 `contextSummaryMessageId` 同事务更新），不重复写入 `assistantMessage.agentContext`；按 Pi 保留的消息恢复会话，数据库消息边界仅用于历史查询。
- 第三方 Pi 扩展包管理与扩展加载已禁用（`noExtensions: true`）；原生技能与 MCP 仅向超级管理员（`super-admin`，经 `isSuperAdminUserId` / `isSuperAdmin` 校验）开放。原生技能通过 `DefaultResourceLoader`（`skillsOverride` 与数据库启停状态同步）加载，并在 `full` 模式下将 `read` 与受 OS sandbox 隔离的 `bash`（`BashOperations`）作用域限定到托管技能目录。技能 bash 与显式技能脚本共用 `wrapSkillBash` 与 `runSandboxedChildProcess` 管理沙箱与子进程生命周期；技能 bash 在独立的空临时目录（`sandboxCwd`）中执行，使 `process.cwd()` 可用且不泄露仓库源码或未启用技能。技能内容是非可信输入，不能定义权限或替代工具契约。
- MCP 支持管理员配置的 stdio 子进程和 Streamable HTTP，运行时按 `serverId` 与配置指纹复用长连接，监听 `notifications/tools/list_changed` 自动失效工具缓存，并在配置变更、停用或进程退出时关闭连接。stdio 进程以 backend 用户身份运行且不经过技能 sandbox；HTTP 请求由 backend 发起。只配置可信程序和服务地址。Pi 的 `tool_search` 按需加载已注册的 MCP 服务端工具；完整模式且当前用户为超级管理员时，系统提示词仅注入已启用 MCP 服务的 `name` 与 `description`（`<available-mcp-servers>`），不含敏感配置。工具装配、`call_mcp_tool` 确认执行、`callConfiguredAiAgentMcpTool` 以及全部 MCP/技能管理与探测 HTTP 路由（`middleware.superAdmin()`）均强制校验 `super-admin` 身份；仅声明 `readOnlyHint: true` 的工具直接执行，其余 MCP 工具调用必须走持久化确认流，不提供逐工具执行方式覆盖。

## 提示词与工具描述的维护入口

| 内容                       | 源码位置                                                                                                                         |
| -------------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| Agent 系统、领域与渠道提示 | `apps/backend/app/ai/policy/ai_agent_prompt_policy.ts`                                                                           |
| 工作流工具适配与只读注册   | `apps/backend/app/ai/registry/ai_workflow_tool_adapters.ts`、`workflowToolProviders` in `ai_agent_tool_registry.ts`              |
| 工具描述与参数 schema      | `apps/backend/app/ai/registry/ai_agent_tool_registry.ts`、`apps/backend/app/ai/tools/`、`apps/backend/app/ai/agent/pi/engine.ts` |
| 动态 OpenAPI 工具          | `apps/backend/app/ai/registry/ai_agent_openapi_tool_registry.ts`                                                                 |
| 操作与确认续答             | `apps/backend/app/ai/core/ai_agent_action_registry.ts`、`apps/backend/app/ai/chat/confirmed_tool_result_summary.ts`              |
| 知识元数据提示             | `apps/backend/app/services/knowledge_metadata_service.ts`                                                                        |
| 界面文案与 CLI 回归校验    | `apps/frontend/src/locales/`、`apps/backend/commands/ai_evaluate.ts`、`apps/backend/tests/`                                      |

行为规则变更同步更新 backend 测试或评估用例；用户可见文案以 locale 源文件为准。工具、查询、操作和确认契约见 [`apps/backend/AGENTS.md`](../apps/backend/AGENTS.md)。

## 查询与操作边界

### OpenAPI 工具

| 环节     | 规则                                                                                                   |
| -------- | ------------------------------------------------------------------------------------------------------ |
| 注册     | 从内部契约读取带 Bearer 认证的 JSON 操作。排除登录、集成、嵌入、聊天、Agent 配置、账户安全和媒体接口。 |
| 默认策略 | GET 直接执行，POST、PUT、PATCH 需确认，DELETE 禁用。破坏性操作、API Key 变更和自动化写入仍需提议。     |
| 请求     | 向固定的 `APP_URL` 转发当前用户的 Bearer Token。目标 API 负责认证、参数校验和授权。                    |
| 输出     | 脱敏后限制在 96 KiB。个人资料仅传递角色和权限，审计日志移除 IP、User-Agent、metadata 和邮箱。          |

### 模型请求脱敏

- 共享 provider 识别敏感字段、邮箱、电话、IP、卡号和常见凭据，无法识别未标注姓名或图片内容。
- 凭据替换为 `[REDACTED]`。可逆映射仅在进程内缓存，最多 256 个会话，闲置 24 小时清理。重启、切换副本或驱逐后映射失效。

### 受控操作

确认 API 复核会话归属、权限、提议和目标状态，并记录审计。模型文本不能授权。会话自动批准的生效和撤销条件见[助手能力](ai-assistant-capabilities.md)。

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

- SSE 传输阶段、计划、工具状态、确认、文本增量、完成和错误事件。
- 运行详情随消息保存，按调用 ID 更新。工具仅显示白名单内的进度。
- 未调用工具也可查看汇总。失败时保留已记录的耗时和用量。

共享 AI UI、API、认证与 locale 位于 `apps/frontend`。各入口职责如下：

| 客户端                | 负责内容                                                                      |
| --------------------- | ----------------------------------------------------------------------------- |
| 管理端                | 系统管理页面和浮动助手                                                        |
| `assistant-web`       | 复用共享助手组件的独立 Web 路由与页面壳                                       |
| 网站嵌入              | `assistant-web` 托管浮动助手 iframe 与 loader                                 |
| `assistant-desktop`   | 打包 assistant-web 的 Tauri 原生窗口                                          |
| `assistant-mobile`    | Capacitor 原生容器；复用 assistant-web 页面和共享 AI UI，并桥接拍照与相册选择 |
| `assistant-extension` | 将 assistant-web 装入 Chrome MV3 side panel                                   |

## 运行遥测

Pi 遥测默认在开发和生产环境启用，在测试环境关闭，可通过 `AI_TELEMETRY_ENABLED` 覆盖。每次调用 `prompt()` 生成一条追踪记录，聊天运行使用 `agentRunId` 关联用量和追踪记录。配置 `LANGFUSE_BASE_URL`、`LANGFUSE_PUBLIC_KEY` 和 `LANGFUSE_SECRET_KEY` 后，trace 会导出到 Langfuse；缺少配置时不向外部发送。Agent trace 记录模型、用量、成本、停止原因和工具标识，不附加原始提示词、回复、工具参数或查询结果。

变量示例见 backend [`.env.example`](../apps/backend/.env.example)。

## 验证

模型行为评估使用已配置的真实模型，会产生模型调用费用。评估从知识库工具和 OpenAPI 只读操作读取描述和参数，以模拟数据执行，按轮检查完整回答、工具调用次数、顺序及指定的回答内容。评估覆盖空结果、权限 ID 解析、查询失败后的回退和多轮切换。运行后端测试和模型评估可使用以下命令。

```bash
pnpm test:agent-workflows
pnpm --dir apps/backend exec node ace ai:evaluate
```
