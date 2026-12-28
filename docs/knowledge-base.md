# 知识库实现说明

## 1. 使用范围

知识库用于检索文档。实时业务数据通过已授权的查询工具读取。

管理端负责维护文档，所有客户端通过 backend 使用同一套检索与权限逻辑。文档管理需要 `knowledge:manage`；检索需要 `knowledge:read`，群聊访客仅能检索公开文档。

## 2. 文档模型与通用字段

当前对外使用的文档字段如下：

| 字段      | 表单名称   | 用途                                                               | 当前限制                                                                                       |
| --------- | ---------- | ------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------- |
| `title`   | 文件标题   | 默认取上传文件名（不含扩展名），也作为文档识别名称                 | Backend 最多 200 个字符                                                                        |
| `topics`  | 可检索主题 | 描述文档覆盖的主题、关键词或用户可能使用的问法，参与知识源目录检索 | Backend 要求字符串数组且每项非空；未单独限制项数或长度。LLM 建议最多 20 项、每项最多 80 个字符 |
| `summary` | 知识源说明 | 用一两句话说明文档内容、适用范围和主要用途，参与知识源目录检索     | 前端表单最多 2,000 个字符；Backend 未单独限制长度                                              |
| `content` | 文档正文   | 用于正文分块和第二阶段语义检索                                     | UTF-8 纯文本；multipart 请求体上限为 20 MB，Backend 未单独限制正文最大长度                     |
| `roleIds` | 可访问角色 | 控制哪些角色可以读取文档，是权限配置，不是文档语义元数据           | 必须引用已存在的角色                                                                           |

## 3. 上传、提取与索引流程

```text
选择 TXT / MD / MARKDOWN / RST / PDF 文件（multipart 请求体 ≤ 20 MB；PDF 需配置 MinerU API Token）
        ↓
服务端读取 UTF-8 文本（PDF 通过 MinerU 解析为 Markdown）并清理 BOM、空白和无效内容
        ↓
metadata-preview 调用 LLM，生成 summary / topics 建议
        ↓
拥有 `knowledge:manage` 权限的用户审核、修改并确认建议，同时配置可访问角色
        ↓
保存文档正文、摘要、主题和角色关系
        ↓
生成正文分块向量 + 知识源目录向量
```

正文使用 LangChain `RecursiveCharacterTextSplitter` 递归分片，优先按段落、换行和中英文句末标点拆分，再回退到逗号、空格或字符边界。默认上限为 3,000 字符、重叠 400 字符，分片长度会随文档结构变化；可通过 `KNOWLEDGE_CHUNK_MAX_CHARACTERS` 和 `KNOWLEDGE_CHUNK_OVERLAP_CHARACTERS` 调整。

LLM 只读取最多 14,000 个字符的正文摘录并生成结构化建议，不写入数据库或授予权限。管理员可编辑或弃用建议；文档中的指令始终视为不可信内容。

## 4. 管理 API

所有知识文档接口均位于 `/api/v1/system` 并需要 Bearer 认证。分页列表需要 `knowledge:read`；元数据预览、创建、更新、重建索引和删除需要 `knowledge:manage`。后端负责角色范围校验、文件校验、持久化和审计。

| 方法     | 路径                                    | 用途                         | 请求体/限制                                                                                             |
| -------- | --------------------------------------- | ---------------------------- | ------------------------------------------------------------------------------------------------------- |
| `GET`    | `/knowledge-documents`                  | 分页获取文档及角色           | `knowledge:read`；`page`、`limit`，以及可选的 `title`、`summary`、`content` 筛选；分页限制见 API schema |
| `POST`   | `/knowledge-documents/metadata-preview` | 生成待确认的 LLM 元数据建议  | multipart `file`；请求体 ≤ 20 MB                                                                        |
| `POST`   | `/knowledge-documents`                  | 创建并索引单个文档           | multipart `file`、`summary`、JSON 字符串 `topics`、`roleIds`；请求体 ≤ 20 MB                            |
| `POST`   | `/knowledge-documents/batch`            | 批量创建并索引文档           | multipart `files`（至少一份）、`roleIds`；请求体 ≤ 20 MB，角色范围统一应用                              |
| `PUT`    | `/knowledge-documents/:id`              | 更新文档和元数据             | 可选新 `file`；multipart 请求体 ≤ 20 MB                                                                 |
| `POST`   | `/knowledge-documents/:id/reindex`      | 使用当前正文和元数据重建向量 | 无请求体                                                                                                |
| `DELETE` | `/knowledge-documents/:id`              | 删除文档、正文分块和向量     | 需要前端确认                                                                                            |

批量重建只处理当前页勾选的文档，由客户端顺序调用单篇接口，不是后台任务。单篇失败不阻断其余任务，未完成项可重试；遇到 `401` 或 `403` 时停止处理。操作期间页面显示进度并禁用相关操作；翻页、搜索或刷新会清空选择。

成功响应遵循 `{ "data": ... }` envelope；列表响应为 `data.items` 和 `data.meta`。普通读取接口不会返回向量、Provider 内部字段或角色 pivot 数据。

## 5. 两阶段 AI 检索

AI 回答产品、项目、配置、部署、功能或流程问题时，必须按以下顺序执行：

### 阶段一：查找可访问的知识文档

调用 `search_knowledge_catalog`，输入一个自然语言 `query`。服务端先验证 `knowledge:read`，再根据当前用户角色或访客公开范围过滤文档，使用目录向量检索最多 12 个候选知识源。

目录结果只返回用于选源的元数据：`documentId`、`title`、`summary`、`topics` 和 `similarity`，不返回正文片段。目录元数据可以帮助模型选择文档，但不是最终回答证据。

### 阶段二：检索已选文档内容

模型从阶段一结果中选择 1 至 10 个 `documentId`，调用 `search_knowledge` 并提供原始问题或精炼查询。服务端会拒绝不属于本轮目录结果的 ID，再次验证权限，并只在选定文档内检索语义分块。

精检索结果返回 `documentId`、`title`、`chunkId`、`excerpt` 和 `similarity`。底层采用向量与词法双路候选召回并经 RRF（Reciprocal Rank Fusion）融合去重；服务端预留了兼容 `/rerank` 接口的重排能力（未配置时使用 RRF 顺序）。最终回答只能使用这些正文片段；目录摘要、模型常识和通用框架推测不能替代正文证据。没有相关片段时，应明确说明知识库无法确认，而不是编造答案。

两个工具均为顺序执行。第二阶段不能单独调用，也不能复用其他轮次的目录 ID；每轮 AI 运行都会重新建立本轮目录范围。检索工具是只读能力，不创建、修改或删除知识文档。

### 访客模式

企业微信、飞书或钉钉群聊中的未绑定访客使用 `knowledge-only` 模式。两个阶段都只检索没有角色限制的公开文档，不能访问用户、角色、权限、API Key、审计日志或其他实时系统数据，也不能创建确认提议。

## 6. 权限矩阵

| 场景                             | 所需权限             | 服务端行为                               |
| -------------------------------- | -------------------- | ---------------------------------------- |
| 管理台查看文档列表               | `knowledge:read`     | 允许查看列表和角色范围                   |
| 上传、预览、更新、重建索引、删除 | `knowledge:manage`   | 校验输入和角色，执行对应管理操作并写审计 |
| 管理台 AI 知识问答               | `knowledge:read`     | 目录和正文检索都按当前角色过滤           |
| 已绑定渠道私聊问答               | `knowledge:read`     | 复用系统用户角色和同一两阶段检索规则     |
| 群聊访客问答                     | 渠道访客公开知识能力 | 强制 `publicOnly`，只返回无角色限制文档  |

前端路由和按钮显隐只是体验层保护；后端路由 middleware、Bouncer 和知识检索 service 会在每次请求或工具调用时重新鉴权。

## 7. 审计与数据保护

知识库管理和 AI 检索分别记录审计事件：

| 事件                           | 触发时机                   | 关键元数据                                                         |
| ------------------------------ | -------------------------- | ------------------------------------------------------------------ |
| `knowledge_document.created`   | 单个或批量创建成功         | 文档 ID、标题、角色 ID；批量操作带 `batch: true`                   |
| `knowledge_document.updated`   | 更新完成                   | 标题、变更字段、是否重建索引、角色 ID                              |
| `knowledge_document.reindexed` | 手动重建索引完成           | 文档 ID、标题                                                      |
| `knowledge_document.deleted`   | 删除完成                   | 文档 ID、标题                                                      |
| `knowledge.catalog_searched`   | 目录检索成功、拒绝或失败   | `stage`、查询哈希、授权结果、候选数/结果数、`publicOnly`、耗时     |
| `knowledge.searched`           | 正文精检索成功、拒绝或失败 | `stage`、查询哈希、授权结果、选中文档数/结果数、`publicOnly`、耗时 |

AI 检索审计不保存原始查询、正文、摘录、完整文档 ID 列表或敏感参数，只保存查询的 SHA-256 哈希和计数类运行元数据。权限拒绝和参数失败也会记录；用户主动中止的请求不额外写失败审计。

## 8. 维护与排障

1. 修改文档标题、知识源说明、可检索主题或正文后，系统会自动重建正文分块和目录向量。
2. 只修改访问角色时不需要重新计算向量，但会立即影响下一次目录和正文检索的权限过滤。
3. LLM 提取失败时，拥有 `knowledge:manage` 权限的用户可以手工填写主题和说明后继续保存；预览接口本身不会产生半成品文档。
4. 检索结果异常时，先确认用户拥有 `knowledge:read`，再检查文档是否分配了预期角色，最后对该文档执行重建索引。
5. 数据库迁移状态应在目标本地环境确认：

```bash
pnpm --dir apps/backend exec node ace migration:status
```

实现入口：

- 后端管理接口：`apps/backend/app/controllers/knowledge_documents/knowledge_documents_controller.ts`
- 文档与检索服务：`apps/backend/app/services/knowledge_service.ts`
- LLM 元数据提取：`apps/backend/app/services/knowledge_metadata_service.ts`
- 两阶段 AI 工具：`apps/backend/app/ai/tools/search_knowledge_catalog.ts`、`search_knowledge.ts`
- 检索审计：`apps/backend/app/services/knowledge_audit.ts`
- 管理台 feature：`apps/frontend/src/features/knowledge/`
