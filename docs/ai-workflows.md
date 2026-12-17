# AI Visual Workflow Orchestration

This document describes the current visual workflow orchestration capability (`流程编排`) built with LangGraph (`@langchain/langgraph`) on the backend and Vue Flow (`@vue-flow/core`) on the frontend.

## Capabilities

- **Infinite Canvas & 7 Core Node Types**:
  - `start`: Entry node with optional typed `inputSchema` (`string`, `number`, `boolean`, `json`).
  - `llm`: Invokes the configured runtime chat model with `prompt`, optional `systemPrompt`, `temperature`, `responseFormat` (`text` / `json`), `outputKey`, `timeoutMs`, `retryCount`, and Token usage accounting. Fails explicitly when no runtime chat model or API key is configured.
  - `tool`: Invokes registered AI tools (builtin, OpenAPI, MCP, skills) with JSON-AST template interpolation (safe against quotes/newlines) and `timeoutMs` / cancellation enforcement. For `search_knowledge`, automatically resolves `documentIds` via `search_knowledge_catalog` when omitted.
  - `transform`: Deterministic template/JSON mapping node (`outputFormat`: `text` / `json`, `outputKey`) for extracting, restructuring, or formatting upstream variables without invoking an LLM.
  - `condition`: Evaluates boolean/comparison expressions (`&&`, `||`, `contains`, `==`, `!=`, `>`, `>=`, `<`, `<=`) with dual `true` / `false` outgoing handles.
  - `confirm`: Suspends execution (`waiting_confirmation`) using LangGraph `interrupt()` + persisted checkpoint state, and resumes directly from the interrupted node upon approval or rejection without re-running upstream nodes. Supports multiple sequential confirmation nodes in chat and auto-expires stale confirmations after 24 hours. Headless scheduled automations reject `confirm` nodes explicitly.
  - `end`: Renders the final workflow output template (supporting nested JSON path expressions like `{{payload.items[0].name}}`).
  - `llm` and `tool` nodes support an optional `error` fallback handle that routes failures (after retries) with `lastError` injected into workflow variables.
- **Snapshot Mode Isolation**:
  - Saving in the canvas updates the draft `graph` without affecting live consumers. Pure layout changes (`viewport` and node `position`) do not trigger unpublished draft drift.
  - Publishing (`POST /api/v1/system/ai-workflows/:id/publish`) creates an immutable snapshot in `ai_workflow_versions` and promotes it to `published_graph` / `published_version`.
  - Azhe chat (`@<workflow-code>`) and scheduled automations (`ai_automations.workflow_id`, routed through standard automation delivery) always execute the published snapshot.
  - Supports listing snapshots and rolling back to draft or live production.
- **Live Execution, Cancel & Observability**:
  - Canvas runs stream node-by-node progress via SSE (`?stream=1`), lock editing while running, and support manual cancellation (`POST /api/v1/system/ai-workflows/runs/:runId/cancel`).
  - Active runs synchronize automatically via polling after page refresh.
  - Workflow mutations (create, publish, rollback, delete, cancel run) record events in `audit_logs`.
  - List view displays published version, unpublished draft badge, total runs, success rate, and average duration.

## Permissions & API Endpoints

Protected by `middleware.auth()` and least-privilege RBAC permissions:

- `ai-workflows:read`: `GET /api/v1/system/ai-workflows`, `GET /api/v1/system/ai-workflows/tools`, `GET /api/v1/system/ai-workflows/:id`, `GET /api/v1/system/ai-workflows/:id/versions`, `GET /api/v1/system/ai-workflows/:id/runs`
- `ai-workflows:manage`: `POST /api/v1/system/ai-workflows`, `PUT /api/v1/system/ai-workflows/:id`, `POST /api/v1/system/ai-workflows/:id/publish`, `POST /api/v1/system/ai-workflows/:id/rollback`, `DELETE /api/v1/system/ai-workflows/:id` (returns `409` if referenced by an active automation)
- `ai-workflows:run`: `POST /api/v1/system/ai-workflows/:id/run`, `POST /api/v1/system/ai-workflows/runs/:runId/resume`, `POST /api/v1/system/ai-workflows/runs/:runId/cancel`
