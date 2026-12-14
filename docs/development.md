# 工程开发指南

常用命令与检查入口。工程规范见根目录 [AGENTS.md](../AGENTS.md)，业务功能组织见[产品扩展指南](customization.md)。

## 工作区命令

```bash
pnpm install
pnpm dev
pnpm build
pnpm typecheck
pnpm lint:check
pnpm format:check
pnpm test
```

本地服务和证书见[快速开始](getting-started.md)。下列客户端与 Bot 按需单独启动。

```bash
pnpm --dir apps/assistant-web dev
pnpm --dir apps/assistant-desktop dev # 先启动 assistant-web
pnpm --dir apps/assistant-extension dev
pnpm --dir apps/assistant-mobile dev

pnpm bot:wecom
pnpm bot:feishu
pnpm bot:dingtalk
```

单独启动后端时，用 `pnpm --dir apps/backend automation:worker` 运行定时助手。Nodemon 监听后端的 `app` 和 `commands` 目录。

## 请求路径

- 管理端从路由元数据读取导航和权限，页面通过 `features/<feature>/` 和 `@/lib/api` 请求后端。
- [后端路由](../apps/backend/start/routes.ts) 绑定中间件和控制器。控制器校验输入，服务处理业务和外部调用，序列化器限定响应字段。
- 新增业务模块见[产品扩展指南](customization.md)。框架与工具版本见[工作区清单](../package.json)、[后端清单](../apps/backend/package.json)和[管理端清单](../apps/frontend/package.json)。

## 技能脚本

本机运行 backend/Bot 技能脚本需安装 `ripgrep` 和 `python3`（macOS），或 Linux 依赖 `bash`、`bubblewrap`、`python3`、`ripgrep`、`socat`。Ubuntu 26 默认 AppArmor 配置可能阻止 sandbox；缺少隔离能力时脚本会失败关闭。Docker 镜像已包含依赖，见[部署指南](deployment.md)。

## Git hooks

安装依赖后会启用本地 Git hooks。提交前，`pre-commit` 格式化暂存文件，并对涉及的应用运行 lint 和 typecheck；推送前，`pre-push` 运行根目录的 `pnpm test`，执行所有定义了测试脚本的 workspace 项目。测试命令不触发构建；构建及其他 CI 检查仍由 CI 执行。

## 检查

按改动运行对应应用的检查；各应用可用脚本见其 `package.json`。`lint` 和 `format` 会写文件，检查时使用 `lint:check` 和 `format:check`。

数据库 schema 改动后检查迁移状态：

```bash
pnpm --dir apps/backend exec node ace migration:status
```

AI Agent 工具、查询或确认流程可运行：

```bash
pnpm test:agent-workflows
pnpm --dir apps/backend exec node ace ai:evaluate
```

`pnpm test:agent-workflows` 当前运行完整 backend 测试套件，并非 Agent 专项过滤器。

桌面端、扩展和移动端的专项说明见[桌面端 README](../apps/assistant-desktop/README.md)、[扩展 README](../apps/assistant-extension/README.md)和[移动端 README](../apps/assistant-mobile/README.md)。

## 发布与提交

`pnpm release` 更新 workspace 版本并生成 `CHANGELOG.md`；该文件为生成文件，不手动维护。

提交信息使用 Conventional Commits：`<type>(<scope>): <subject>`，scope 可省略；每个提交聚焦一个连贯改动。
