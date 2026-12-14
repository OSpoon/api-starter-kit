# 企业微信、飞书与钉钉 AI 机器人对接指南

本文介绍企业微信、飞书和钉钉 Bot 的配置、绑定、消息处理与排障。Bot 与 Web、桌面、移动端和扩展客户端共用 backend AI runtime；能力对比和客户端边界见[AI 助手能力](../ai-assistant-capabilities.md)。

私聊首次使用时，按机器人提示获取一次性绑定码。绑定后沿用系统用户权限。群聊统一使用公开知识库，不能执行管理操作。

## 2. 入站图片

每条消息最多一张 JPEG、PNG 或 WebP 图片，最大 20 MB，可附文字。渠道适配器下载并校验文件签名后交给共享 AI 服务。

| 渠道     | 图片消息                             | 图片下载方式                                                                                                                                   |
| -------- | ------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| 企业微信 | `image` 和 `mixed`（图文混排）事件   | 使用官方 SDK 的 `downloadFile(url, aeskey)` 下载并解密；群聊需按平台规则 @ 机器人，单独图片消息以私聊为准。                                    |
| 飞书     | `image` 消息和含图片的 `post` 富文本 | 使用消息 ID 与 `image_key` 调用 `im.v1.messageResource.get({ type: 'image' })`，读取消息资源流；不使用仅适用于应用自己上传图片的图片下载 API。 |
| 钉钉     | `picture` 消息和 `richText` 富文本   | 使用消息中的 `downloadCode` 调用 `/v1.0/robot/messageFiles/download`，再从 HTTPS 临时下载地址读取图片；群聊须 @ 机器人。                       |

多图消息会提示用户拆开发送。图片超过 20 MB、格式不支持或平台下载失败时，Bot 会返回可操作的错误提示。机器人图片与聊天消息一并存储，因此会包含在数据库备份中。

## 3. 官方文档

### 企业微信

- [企业微信智能机器人 API：WebSocket 长连接](https://open.work.weixin.qq.com/help2/pc/21704)
- [企业微信智能机器人：接收消息](https://developer.work.weixin.qq.com/document/path/100719)
- [企业微信官方 Node.js SDK：`@wecom/aibot-node-sdk`](https://github.com/WecomTeam/aibot-node-sdk)

官方 SDK README 说明了智能机器人 WebSocket 的认证、心跳、断线重连、流式回复、模板卡片和事件回调能力。企业微信普通 Webhook 机器人仍适合通知推送；本项目的双向 AI 对话使用智能机器人 API 的 WebSocket 长连接。

### 飞书

- [飞书服务端 SDK：Node.js SDK 与长连接](https://open.feishu.cn/document/server-docs/server-side-sdk)
- [飞书发送消息 API](https://open.feishu.cn/document/server-docs/im-v1/message/create)
- [飞书更新应用发送的消息卡片](https://open.feishu.cn/document/server-docs/im-v1/message-card/patch)
- [飞书消息资源概述](https://open.feishu.cn/document/uAjLw4CM/ukTMukTMukTM/reference/im-v1)
- [飞书消息卡片概述](https://open.feishu.cn/document/common-capabilities/message-card/overview)
- [飞书官方 Node.js SDK：`@larksuiteoapi/node-sdk`](https://github.com/larksuite/node-sdk)

飞书官方 SDK 的 WebSocket 长连接用于接收事件；回复通过发送消息 API 完成。需要逐步展示内容时，应先发送卡片，再调用更新消息卡片 API 刷新内容。飞书卡片支持的 Markdown 语法不是完整 CommonMark，复杂 Markdown 需要降级或转换。

### 钉钉

- [钉钉 Stream 模式概述](https://opensource.dingtalk.com/developerpedia/docs/learn/stream/overview)
- [钉钉机器人接收消息类型](https://opensource.dingtalk.com/developerpedia/docs/learn/bot/message/)
- [钉钉 Stream 开发教程](https://opensource.dingtalk.com/developerpedia/docs/explore/tutorials/stream/overview)
- [钉钉官方 Node.js Stream SDK](https://github.com/open-dingtalk/dingtalk-stream-sdk-nodejs)
- [钉钉互动卡片示例](https://github.com/open-dingtalk/dingtalk-card-examples)
- [创建并投放互动卡片](https://open.dingtalk.com/document/orgapp/create-and-deliver-cards)
- [互动卡片更新接口](https://open.dingtalk.com/document/orgapp/interactive-card-update-interface)
- [互动卡片事件回调](https://open.dingtalk.com/document/orgapp/event-callback-card)

钉钉使用 Stream WebSocket 接收消息和回调。每个 Client ID 仅运行一个 Stream 连接，互动卡片使用 `STREAM` 回调。普通回复通过会话 Webhook 发送。

## 4. 运行时配置

在「Agent管理 → Bot 渠道」新增或启停机器人。每个平台支持多个实例，凭据加密保存且不回显。

### 企业微信字段

| 字段          | 说明                                                               |
| ------------- | ------------------------------------------------------------------ |
| Bot ID        | 企微机器人后台获取的机器人 ID                                      |
| Bot Secret    | 企微机器人后台获取的 Secret，后端加密保存                          |
| WebSocket URL | 长连接地址；通常使用官方默认地址，私有部署按企业后台提供的地址填写 |

身份绑定和会话隔离使用各机器人配置的唯一标识：企业微信 Bot ID、飞书 App ID、钉钉 Client ID。同一企业配置多个机器人或应用时，每个实例需要分别绑定账号。

### 飞书字段

| 字段       | 说明                                                    |
| ---------- | ------------------------------------------------------- |
| App ID     | 飞书企业自建应用的 App ID                               |
| App Secret | 飞书企业自建应用的 App Secret，后端加密保存             |
| Domain     | 国内飞书通常留空；国际版或 Lark 环境按官方 SDK 要求填写 |

### 钉钉字段

| 字段                      | 说明                                                        |
| ------------------------- | ----------------------------------------------------------- |
| Client ID / AppKey        | 钉钉企业内部应用的 Client ID 或 AppKey                      |
| Client Secret / AppSecret | 钉钉企业内部应用的 Client Secret 或 AppSecret，后端加密保存 |
| 受控操作互动卡片模板 ID   | 已发布到同一应用的互动卡片模板 ID；受控操作确认卡必填       |
| 流式回复互动卡片模板 ID   | 已发布到同一应用的互动卡片模板 ID；普通问答流式输出必填     |

## 5. 企业微信配置

1. 在企业微信管理后台创建或打开智能机器人。
2. 进入智能机器人 API 配置，取得 Bot ID、Secret 和 WebSocket 地址。
3. 在本系统「Agent管理 → Bot 渠道」新增企业微信机器人，填写名称和对应凭据。
4. 启动企业微信 Bot worker；平台下启用的机器人由同一 worker 进程分别连接。
5. 向机器人发送消息，首次回复会包含一次性绑定码。
6. 登录本系统，在「个人设置 → AI 渠道绑定 → 企微机器人」点击绑定，使用 Input OTP 组件输入 8 位绑定码。

企业微信绑定码具有以下安全属性：

- 8 位字母或数字；
- 有效期 10 分钟；
- 明文只在机器人回复中出现，不写入数据库；
- 数据库只保存哈希；
- 重新发送未绑定消息时会轮换绑定码，旧码立即失效；
- 绑定成功后可在个人设置中使用密码确认解绑。

## 6. 飞书配置

1. 在[飞书开放平台](https://open.feishu.cn/)创建企业自建应用。
2. 启用机器人能力。
3. 创建应用版本，并将测试用户加入可用范围。
4. 在「事件与回调」中选择「使用长连接接收事件」。
5. 添加事件 `接收消息 v2.0`，事件标识为 `im.message.receive_v1`。
6. 如需直接私聊机器人，开通权限「读取用户发给机器人的单聊消息」（`im:message.p2p_msg`）。
7. 如需群聊触发，开通群聊中 @ 机器人的消息权限，并在群里使用 `@机器人` 测试。
8. 在「权限管理」中开通以应用身份发送消息所需的消息权限。
9. 发布应用版本；仅保存开发者后台配置但未发布时，权限和可见范围可能不会生效。
10. 在本系统「Agent管理 → Bot 渠道」新增飞书机器人，配置 App ID、App Secret 和 Domain。
11. 启动飞书 Bot worker。
12. 私聊机器人获取一次性绑定码，并在本系统个人设置中绑定。

### 飞书单聊权限排查

如果日志中没有 `Feishu message event received`，优先检查：

- 是否开通 `im:message.p2p_msg`；
- 应用版本是否已经发布；
- 当前飞书账号是否在应用可用范围；
- 事件订阅是否为长连接模式；
- 是否启动了 `bot:feishu` 进程；
- 是否保存了正确的 App ID 和 App Secret。

如果群聊能收到消息、私聊收不到消息，通常是只开通了群聊 @ 机器人权限而未开通单聊权限。

## 7. 钉钉配置

1. 在[钉钉开放平台](https://open.dingtalk.com/)创建企业内部应用并启用机器人能力。
2. 按 Stream 文档配置机器人消息接收；本项目使用长连接，不需要公网回调服务器。
3. 开通机器人接收消息文件下载所需的 OpenAPI 权限，并发布应用版本。
4. 按[受控操作卡片模板](./dingtalk-controlled-action-confirmation-template.example.json)配置按钮、私有回调参数和 Markdown 描述。回调需保留操作、任务、会话、用户和实例标识。
5. 如需普通问答流式输出，再创建并发布流式回复互动卡片模板。模板只需要接收 `content`，卡片标题使用模板中的固定文本，系统通过官方卡片更新接口更新 `content`。标准示例见 [`dingtalk-streaming-reply-template.example.json`](./dingtalk-streaming-reply-template.example.json)。
6. 在本系统「Agent管理 → Bot 渠道」新增钉钉机器人，保存 Client ID、Client Secret，以及对应的受控操作和流式回复卡片模板 ID。
7. 仅启动一个 `bot:dingtalk` 进程，向机器人发送消息获取一次性绑定码，并在个人设置中绑定。

如果日志显示 Stream 已认证但收不到消息，检查机器人能力、应用发布状态、消息事件订阅和当前用户可见范围；如果普通消息正常但没有确认卡，检查卡片模板 ID、模板发布状态、卡片回调主题和按钮回传参数。

## 8. 启动与监控

`pnpm dev` 不启动渠道进程。每个平台单独运行一个 worker，管理该平台所有启用的实例。

| 平台     | 本地命令            | Compose 服务   |
| -------- | ------------------- | -------------- |
| 企业微信 | `pnpm bot:wecom`    | `wecom-bot`    |
| 飞书     | `pnpm bot:feishu`   | `feishu-bot`   |
| 钉钉     | `pnpm bot:dingtalk` | `dingtalk-bot` |

- 本地由 Nodemon 监听代码。配置保存后，worker 通过 PostgreSQL 通知重新加载配置并重建连接。
- Docker 启动见[部署指南](../deployment.md)。独立部署时，worker 与后端需共享技能目录并满足脚本隔离条件。
- 系统状态页每 10 秒接收一次心跳，超过 30 秒未收到时显示离线。确认平台连接还需查看日志。

## 9. 统一绑定与权限模型

绑定记录由渠道、机器人/应用实例标识和外部用户身份共同确定：

```text
channel + externalTenantId（机器人/应用 ID） + externalUserId → system user
```

多个渠道身份可以绑定到同一系统用户。绑定后，私聊沿用该用户的权限、查询范围和确认流程；外部渠道不能自行授予系统权限。MCP 工具目前不提供给 IM Bot。

### 群聊访客模式

群聊不要求绑定系统账号。群聊消息使用以下逻辑会话范围：

```text
bot instance + channel + externalTenantId + externalConversationKey + externalUserId
```

同群不同用户、不同机器人实例的上下文相互隔离。群聊只能依次调用 `search_knowledge_catalog` 和 `search_knowledge` 检索公开文档。查询系统数据或执行变更须转到已绑定的私聊。

三个机器人均支持精确发送 `/new` 新建会话。系统会保留旧会话历史，但将当前渠道映射切换到新的 AI 会话，后续消息不会继续携带旧会话上下文；旧确认卡也不会在新会话中执行。

不要把 Bot Secret、API Key、绑定码明文或外部平台令牌写入 AI 消息、普通日志、浏览器状态或普通查询结果。

## 10. 消息、Markdown、卡片与流式输出

### 企业微信

企业微信 SDK 原生支持 WebSocket 流式回复和模板卡片。当前适配器将 AI 生成过程映射到企业微信流式回复，并在受控操作场景发送确认卡片；用户点击确认或取消后，再执行统一的确认解析流程。

### 飞书

飞书普通 `text` 消息不会自动渲染 Markdown。当前适配器行为为：

- 纯文本回复使用 `text` 消息；
- 检测到标题、列表、代码块、加粗或链接等 Markdown 时，发送含 `markdown` 元素的 Interactive Card；
- 受控操作发送带确认/取消按钮的 Interactive Card；
- 需要流式体验时，应创建一张卡片并通过更新消息卡片 API 增量刷新内容。

飞书卡片更新不是普通 WebSocket 文本流，而是“卡片消息 + 更新接口”的模拟流式。卡片 Markdown 语法有限，生成内容需要允许降级为纯文本。

## 11. 日志与故障定位

### 企业微信关键日志

```text
[wecom-bot] Authenticated
[wecom-bot] server -> plugin
WeCom AI turn completed
WeCom confirmation resolution completed
Confirmation card sent via stream
```

### 飞书关键日志

```text
WebSocket authenticated
Feishu message event received
Feishu message normalized; handing off to AI bridge
Feishu AI reply sent
```

规范化消息日志还包含：

```text
messageId
conversationKey
externalUserId
contentLength
contentPreview
```

`contentPreview` 有长度上限，只用于本地排查。生产环境应根据隐私和敏感信息策略降低日志级别或关闭正文预览。

### 常见问题

| 现象                       | 检查方向                                                                       |
| -------------------------- | ------------------------------------------------------------------------------ |
| Bot 无法启动               | 检查 IM 配置是否完整、迁移是否完成、对应 worker 是否启动                       |
| 连接成功但没有消息         | 检查事件订阅、应用发布、用户范围和单聊/群聊权限                                |
| 飞书私聊无响应、群聊有响应 | 开通 `im:message.p2p_msg` 并重新发布应用                                       |
| 收到消息但无法绑定         | 重新向未绑定账号发送一条消息获取新绑定码；旧码会在轮换后失效                   |
| Markdown 原样显示          | 确认回复是否走 Interactive Card；复杂 Markdown 语法可能需要降级                |
| 确认卡片不显示             | 检查飞书卡片 JSON、发送 API 错误码和 `Feishu bot event handler failed`         |
| 确认卡片显示但点击无效     | 检查飞书卡片回调配置；长连接模式主要接收事件，卡片回调能力需按官方配置单独验证 |
| 机器人回复重复             | 检查消息 ID 去重、是否重复启动两个同渠道 worker                                |
| 日志只有发送成功没有正文   | 查看 `Feishu message normalized...` 记录中的 `contentPreview`                  |

验证命令见[开发指南](../development.md)。发布前在测试租户验证绑定、群聊隔离、卡片确认和取消。
