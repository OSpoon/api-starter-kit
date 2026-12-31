# AI 助手架构

本文描述 backend AI runtime 的主要边界和数据流。用户可用能力见[AI 助手能力](ai-assistant-capabilities.md)；提示词与工具描述的源码位置见下文。具体 API schema 以 OpenAPI 为准。

## 运行时分层

```mermaid
flowchart TB
  A["HTTP / IM 输入"] --> B["controller / channel adapter"]
  B --> C["共享 Agent runtime"]
  C --> D["Pi runtime"]
  D --> E["会话与模型调用"]
  E --> F["注册工具 / MCP / 原生技能"]
  F --> G["查询 / 知识检索"]
  F --> H["变更提议"]
  H --> I["确认 API"]
  C --> J["SSE 或渠道响应"]
```

- Backend 负责提示策略、授权、审计、工具注册和持久化；HTTP 与 IM 渠道共用 Agent runtime，业务逻辑放在 backend service。
- Pi 提供模型调用和会话运行能力。Backend 统一提供工具，并在各客户端执行相同的隐私、授权和确认规则。
- 聊天历史完整保存；上下文摘要只影响模型请求。运行时支持上下文压缩及失败恢复。
- 不加载第三方 Pi 扩展。管理员技能和 MCP 仅供 super-admin 使用，详情见[助手能力](ai-assistant-capabilities.md)和[部署指南](deployment.md)。

## 提示词与工具描述的维护入口

| 内容                       | 源码位置                                                                                                                                                                   |
| -------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Agent 系统、领域与渠道提示 | `apps/backend/app/ai/policy/ai_agent_prompt_policy.ts`（含默认助手身份常量 `DEFAULT_AI_ASSISTANT_NAME_ZH` / `DEFAULT_AI_ASSISTANT_NAME_EN` / `DEFAULT_AI_ASSISTANT_ROLE`） |
| 工作流工具适配与只读注册   | `apps/backend/app/ai/registry/ai_workflow_tool_adapters.ts`、`workflowToolProviders` in `ai_agent_tool_registry.ts`                                                        |
| 工具描述与参数 schema      | `apps/backend/app/ai/registry/ai_agent_tool_registry.ts`、`apps/backend/app/ai/tools/`、`apps/backend/app/ai/agent/pi/engine.ts`                                           |
| 动态 OpenAPI 工具          | `apps/backend/app/ai/registry/ai_agent_openapi_tool_registry.ts`                                                                                                           |
| 操作与确认续答             | `apps/backend/app/ai/core/ai_agent_action_registry.ts`、`apps/backend/app/ai/chat/confirmed_tool_result_summary.ts`                                                        |
| 用户定制指令注入           | `apps/backend/app/services/ai_user_memory_service.ts`（`<user-memories>`，单轮总注入上限 6,000 字符）                                                                      |
| 知识元数据提示             | `apps/backend/app/services/knowledge_metadata_service.ts`                                                                                                                  |
| 界面文案与 CLI 回归校验    | `apps/frontend/src/locales/`、`apps/backend/commands/ai_evaluate.ts`、`apps/backend/tests/`                                                                                |

行为规则变更同步更新 backend 测试或评估用例；用户可见文案以 locale 源文件为准。`knowledge-only`（群聊访客）和 `automation-readonly`（定时只读）模式自动省略俏皮人设、联网搜索与确认卡片等不适用规则。工具、查询、操作和确认契约见 [`apps/backend/AGENTS.md`](../apps/backend/AGENTS.md)。

## 二次开发入口

- **添加领域工具：** 在 `apps/backend/app/ai/registry/ai_agent_tool_registry.ts` 注册只读工具，并把业务读取放在 `apps/backend/app/services`。有权限要求的查询走 query registry；会改变数据或产生外部副作用的能力走 action registry 和现有确认流程。不要在 Pi engine 中直接实现业务 API。
- **接入外部工具或技能：** 使用管理台的 MCP 配置或技能管理。可用方式、权限和部署限制见[能力说明](ai-assistant-capabilities.md)与[部署指南](deployment.md)。
- **Pi 扩展包：** 当前运行时设置 `noExtensions: true`，不会加载 `agent/` 下的第三方 Pi 扩展。安装 npm 包或写入该目录不能扩展应用；要开放 Pi 扩展加载，需先评审并修改 runtime 的加载与安全边界。

## 查询与操作边界

### OpenAPI 工具

| 环节     | 规则                                                                                                   |
| -------- | ------------------------------------------------------------------------------------------------------ |
| 注册     | 从内部契约读取带 Bearer 认证的 JSON 操作。排除登录、集成、嵌入、聊天、Agent 配置、账户安全和媒体接口。 |
| 默认策略 | GET 直接执行，POST、PUT、PATCH 需确认，DELETE 禁用。破坏性操作、API Key 变更和自动化写入仍需提议。     |
| 请求     | 向固定的 `APP_URL` 转发当前用户的 Bearer Token。目标 API 负责认证、参数校验和授权。                    |
| 输出     | 脱敏后限制在 96 KiB。个人资料仅传递角色和权限，审计日志移除 IP、User-Agent、metadata 和邮箱。          |

从 `@api-starter-kit/ai-chat-contract/approval` 导入 `aiRisk`，在控制器中用 `@ApiOperation({ summary: '创建草稿', ...aiRisk('standard') })` 声明 `x-ai-risk`。
GET 默认按普通查询处理。POST、PUT、PATCH 只有显式声明 `standard` 才能按管理员策略直接执行或参与会话自动批准。未声明的写操作、无效标记、`sensitive` 和 DELETE 需要逐次人工批准。禁用策略始终优先。

### 受控操作

确认 API 复核会话归属、权限、提议和目标状态，并记录审计。模型文本不能授权。会话自动批准的生效和撤销条件见[助手能力](ai-assistant-capabilities.md)。

知识检索按用户权限过滤。具体字段、角色范围和审计见[知识库实现说明](knowledge-base.md)。

## 会话与持久化

- 聊天记录完整持久化；上下文压缩不截断历史。图片和待确认操作按授权边界保存与返回。
- 停止或超时会结束当前运行，已保存消息保留；后续消息可继续开启运行。
- 离开聊天页面会取消该页面的流式请求，并停止客户端自动批准续跑；删除会话会先停止当前运行，再释放该会话的隐私映射缓存。
- 隐私映射仅保留在进程内：最多缓存 256 个会话，空闲 24 小时自动过期。单会话最多 4096 条映射，映射内容按 UTF-8 计量上限为 256 KiB；达到上限时按 LRU（最近最少使用）淘汰旧映射，不中断会话或强制新建会话，新值与超长单值仍按确定性占位符脱敏且不放行原文。一次性模型调用（包括连接测试）不进入会话缓存。
- MCP 连接按服务器配置复用，聊天结束后保留；初始化的最后一个等待者取消、配置失效或应用退出时关闭。stdio 服务主进程退出后会回收同组后代进程；HTTP 连接关闭时取消流并尝试删除远端会话。
- 技能命令的父进程退出、取消、超时或应用退出时回收进程组，先发送 TERM，最多 500 毫秒后以 KILL 兜底，命令完成后删除临时目录。主动创建新进程会话逃离进程组的脚本不在此回收保证内；需要此隔离级别时使用 Linux cgroups。

## 客户端与事件

管理端、Web、桌面端、移动端、浏览器扩展和 IM 渠道共用 backend runtime。SSE 提供文本、工具进度、确认及运行结果；各入口能力见[AI 助手能力](ai-assistant-capabilities.md)。

## 运行遥测

遥测默认在开发和生产环境启用、测试环境关闭，可通过 `AI_TELEMETRY_ENABLED` 覆盖。配置 Langfuse 环境变量后导出运行用量与工具标识，不包含提示词、回复、工具参数或查询结果。

变量示例见 backend [`.env.example`](../apps/backend/.env.example)。

## 验证

模型评估会调用已配置模型并产生费用。运行后端测试或评估：

```bash
pnpm test:agent-workflows
pnpm --dir apps/backend exec node ace ai:evaluate
```
