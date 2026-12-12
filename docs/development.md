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

`pnpm dev` 启动 backend 和管理端 frontend；数据库可用 `pnpm docker` 菜单启动。其他应用按需运行：

```bash
pnpm --dir apps/assistant-web dev
pnpm --dir apps/assistant-desktop dev # 先启动 assistant-web
pnpm --dir apps/assistant-extension dev
pnpm --dir apps/assistant-mobile dev
pnpm --dir apps/assistant-mobile build
pnpm --dir apps/assistant-mobile cap:sync
pnpm --dir apps/assistant-mobile cap open ios
pnpm --dir apps/assistant-mobile cap open android
pnpm bot:wecom
pnpm bot:feishu
pnpm bot:dingtalk
pnpm --dir apps/backend automation:worker
```

`pnpm dev` 会同时启动 backend、frontend 和定时助手 worker。单独运行 backend 时，可在另一个终端启动 worker：

```bash
pnpm --dir apps/backend automation:worker
```

`automation:worker` 通过 Nodemon 监听 backend 的 `app` 和 `commands`，代码变化后会重启 worker。
通过 `pnpm docker` 启动应用、助手 Web 或 IM Bot 服务组时，会同时启动定时助手 worker。

assistant-web 默认端口为 `17070`，移动端开发服务器为 `17080`，管理端为 `18080`。桌面端和移动端复用 assistant-web 的路由、共享聊天 UI 与 API 客户端；移动端生产构建生成自己的 Capacitor `dist/`，不要求先构建 Web 包。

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
