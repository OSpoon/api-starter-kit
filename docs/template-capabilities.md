# Template Capabilities & Package Architecture

Reusable UI, client, and domain capabilities live in `packages/`; backend route groups live in `apps/backend/start/routes/`. Keep the core foundation and select optional capabilities to match the product.

## Core foundation

| Capability          | Location                                   | Purpose                                               |
| ------------------- | ------------------------------------------ | ----------------------------------------------------- |
| Local HTTPS         | `packages/local-https`                     | Certificates and HTTPS dev-server setup               |
| UI system           | `packages/ui`                              | Shared components, editors, and UI utilities          |
| API and auth client | `packages/api-client`                      | Typed API, auth state, SSE, and permissions           |
| Backend system      | `apps/backend/start/routes/core_system.ts` | Authentication, RBAC, audit, profile, and system APIs |

## Optional capabilities

| Capability                | Main location                                               | Backend routes / app                                                            |
| ------------------------- | ----------------------------------------------------------- | ------------------------------------------------------------------------------- |
| Workbench examples        | `packages/workbench-examples`                               | Frontend example routes                                                         |
| AI chat                   | `packages/ai-chat`, `packages/ai-chat-contract`             | `ai_chat.ts`                                                                    |
| Assistant clients         | `packages/assistant-shell`                                  | `assistant-web`, `assistant-desktop`, `assistant-mobile`, `assistant-extension` |
| Agent configuration       | `apps/frontend/src/features/agent-config`                   | `ai_agent_config.ts`                                                            |
| Knowledge base            | `apps/frontend/src/features/knowledge`                      | `ai_knowledge.ts`                                                               |
| Automations and workflows | `apps/frontend/src/features/ai-automations`, `ai-workflows` | `ai_orchestration.ts`                                                           |
| IM channels               | `apps/frontend/src/features/im-config`                      | `im_channels.ts`                                                                |
| NL2SQL data sources       | `packages/nl2sql`                                           | `nl2sql.ts`                                                                     |
| OpenAPI docs UI           | —                                                           | `openapi_docs.ts`                                                               |
| TOTP authenticator        | `apps/authenticator-mobile`                                 | Standalone app                                                                  |

## Removing an optional capability

Remove its backend route registration, frontend route and navigation entries, and unused package dependencies. Remove an app shell only when no other capability depends on it. For capabilities with persisted data, use a new migration and define how existing data is handled; never delete an applied migration. Update affected tests and docs with the product.
