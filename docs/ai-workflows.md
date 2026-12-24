# AI Visual Workflow Orchestration

This document describes the current visual workflow orchestration capability (`流程编排`) built with LangGraph (`@langchain/langgraph`) on the backend and Vue Flow (`@vue-flow/core`) on the frontend.

## Capabilities

- **Infinite Canvas & 9 Core Node Types**:
  - `start`: Entry node with optional typed `inputSchema` (`string`, `number`, `boolean`, `json`).
  - `llm`: Invokes the configured runtime chat model with `prompt`, optional `systemPrompt`, `temperature`, `responseFormat` (`text` / `json`, parsed and validated against optional `outputSchema`), `outputKey`, `timeoutMs`, `retryCount`, and Token usage accounting. Fails explicitly when no runtime chat model or API key is configured.
  - `tool`: Invokes registered AI tools (builtin, OpenAPI, MCP, skills) with JSON-AST template interpolation (safe against quotes/newlines) and `timeoutMs` / cancellation enforcement. For `search_knowledge`, automatically resolves `documentIds` via `search_knowledge_catalog` when omitted.
  - `transform`: Deterministic template/JSON mapping node (`outputFormat`: `text` / `json`, `outputKey`) for extracting, restructuring, or formatting upstream variables without invoking an LLM.
  - `condition`: Evaluates boolean/comparison expressions (`&&`, `||`, `contains`, `==`, `!=`, `>`, `>=`, `<`, `<=`) with dual `true` / `false` outgoing handles.
  - `loop`: Counts entries, exposes the count via `outputKey`, and takes the `true` handle while within `maxIterations` (default 3, integer 1–10), then the `false` handle. Connect a body/error edge back to this node for bounded repair loops. The runner also enforces a 250-step graph limit.
  - `fail`: Terminates the run with failed status and a rendered `message` template.
  - `confirm`: Suspends execution (`waiting_confirmation`) using LangGraph `interrupt()` + persisted checkpoint state, and resumes directly from the interrupted node upon approval or rejection without re-running upstream nodes. Supports multiple sequential confirmation nodes in chat and auto-expires stale confirmations after 24 hours. Headless scheduled automations reject `confirm` nodes explicitly.
  - `end`: Renders the final workflow output template (supporting nested JSON path expressions like `{{payload.items[0].name}}`).
  - `llm` and `tool` nodes support an optional `error` fallback handle that routes failures (after retries) with `lastError` injected into workflow variables.
- **Canvas Layout & Editing**:
  - Drag nodes by their title icon or card header outside the editable name field. Dragging, adding/deleting nodes, and changing connections support undo/redo. Select nodes or edges and use the contextual delete button, right-click deletion, or Delete/Backspace; deleting a node removes its attached edges in the same undo step. Start nodes cannot be deleted and do not open an empty context menu.
  - Connect ordinary output ports, condition/loop true/false ports, or LLM/tool error ports to a node's input. New connections reject self-links, incoming start links, outgoing end/fail links, invalid handles and multiple destinations on the same output port. To change an existing destination, delete the edge and reconnect. Existing edges remain intact when opening a graph.
  - Editing requires workflow management permission and is disabled while running.
  - Auto layout uses measured card dimensions, keeps merged branches after their inputs, and places failure cards below the main path. Return edges route below cards; edges that skip intermediate nodes route above them.
  - Long text stays in scrollable card fields. JSON mapping templates display with indentation and can be expanded into the shared code editor with JSON highlighting and line numbers. Output schemas are under LLM advanced settings.
  - Start fields use the shared validated form controls. Start and condition cards are wider: variable/name/type and variable/operator/value stay on one row. Conditions support visual AND/OR groups, with an advanced expression editor for existing expressions outside the visual grammar. Tool output selectors fill their available width.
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

The assistant receives enabled published workflow metadata (`code`, `name`, `description`, and start-node `inputSchema`) via `<available-workflows>` and selects the best-matching enabled capability by semantic fit without a fixed priority order. When invoking `run_ai_workflow`, `input` is forwarded verbatim to the start node without assuming a `prompt` field; omitting `code` still lists published workflows and their schemas.

Workflow-only tool providers register through `workflowToolProviders` in `apps/backend/app/ai/registry/ai_agent_tool_registry.ts`, keeping them out of regular chat turns. Domain-specific workflow tool metadata, parameter enrichment, and compatibility pre-execution hooks live in `apps/backend/app/ai/registry/ai_workflow_tool_adapters.ts`, keeping `ai_workflow_runner_service.ts` domain-agnostic.

## Built-in NL2SQL Workflow

`builtin-nl2sql` is provisioned by migration with an initial published snapshot. It has no user owner, is marked `isBuiltin` in API responses, and cannot be deleted (the backend returns `409`, and the UI hides deletion). Administrators can edit, publish, roll back, or disable it using existing workflow permissions. Existing user workflows remain deletable.

The assistant invokes this workflow's published snapshot via `run_ai_workflow` under the requesting user's identity (requiring `ai-workflows:run`). Its graph contains source selection, schema retrieval, SQL generation, bounded repair and query execution as separate editable steps. Lower-level data tools reuse the existing tool registry and are available only to workflow executions. Every query enforces `nl2sql:query` and checks the current data source independently of graph configuration. See [NL2SQL](nl2sql.md) for limits and execution boundaries.
