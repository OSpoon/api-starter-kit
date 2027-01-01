/*
|--------------------------------------------------------------------------
| Environment variables service
|--------------------------------------------------------------------------
|
| The `Env.create` method creates an instance of the Env service. The
| service validates the environment variables and also cast values
| to JavaScript data types.
|
*/

import { Env } from '@adonisjs/core/env'

export default await Env.create(new URL('../', import.meta.url), {
  // Node
  NODE_ENV: Env.schema.enum(['development', 'production', 'test'] as const),
  PORT: Env.schema.number(),
  HOST: Env.schema.string({ format: 'host' }),
  LOG_SIZE_MB: Env.schema.number.optional(),
  LOG_ARCHIVES: Env.schema.number.optional(),
  HTTP_SLOW_MS: Env.schema.number.optional(),
  LOG_LEVEL: Env.schema.string(),
  HTTP_BODY_ROUTES: Env.schema.string.optional(),
  HTTPS_ENABLED: Env.schema.boolean.optional(),

  // App
  APP_NAME: Env.schema.string.optional(),
  APP_KEY: Env.schema.secret(),
  APP_PREVIOUS_KEYS: Env.schema.secret.optional(),
  APP_URL: Env.schema.string({ format: 'url', tld: false }),
  TRUST_PROXY: Env.schema.string.optional(),
  ACCESS_TOKEN_EXPIRES_IN: Env.schema.string.optional(),

  // Admin
  ADMIN_EMAIL: Env.schema.string.optional(),
  ADMIN_PASSWORD: Env.schema.string.optional(),
  ADMIN_FULL_NAME: Env.schema.string.optional(),

  // Session
  SESSION_DRIVER: Env.schema.enum(['cookie', 'memory', 'database'] as const),

  // Database
  DB_HOST: Env.schema.string({ format: 'host' }),
  DB_PORT: Env.schema.number(),
  DB_USER: Env.schema.string(),
  DB_PASSWORD: Env.schema.string(),
  DB_DATABASE: Env.schema.string(),

  // CORS
  CORS_ORIGIN: Env.schema.string.optional(),

  // GitHub OAuth
  GITHUB_CLIENT_ID: Env.schema.string.optional(),
  GITHUB_CLIENT_SECRET: Env.schema.secret.optional(),
  GITHUB_OAUTH_FRONTEND_URL: Env.schema.string.optional({ format: 'url', tld: false }),

  // Cloudflare Turnstile
  TURNSTILE_ENABLED: Env.schema.boolean.optional(),
  TURNSTILE_SECRET_KEY: Env.schema.secret.optional(),

  // OpenAPI docs
  OPENAPI_DOCS_ENABLED: Env.schema.boolean.optional(),

  // AI
  KNOWLEDGE_PROVIDER: Env.schema.string.optional(),
  KNOWLEDGE_CHUNK_MAX_CHARACTERS: Env.schema.number.optional(),
  KNOWLEDGE_CHUNK_OVERLAP_CHARACTERS: Env.schema.number.optional(),
  AI_AGENT_CONTEXT_SUMMARY_ENABLED: Env.schema.boolean.optional(),
  AI_AGENT_CONTEXT_KEEP_RECENT_TOKENS: Env.schema.number.optional(),
  STORAGE_ROOT: Env.schema.string.optional(),
  PI_AGENT_HOME: Env.schema.string.optional(),

  // Observability
  METRICS_ENABLED: Env.schema.boolean.optional(),
  METRICS_BEARER_TOKEN: Env.schema.secret.optional(),

  // AI telemetry
  AI_TELEMETRY_ENABLED: Env.schema.boolean.optional(),
  LANGFUSE_BASE_URL: Env.schema.string.optional({ format: 'url', tld: false }),
  LANGFUSE_PUBLIC_KEY: Env.schema.string.optional(),
  LANGFUSE_SECRET_KEY: Env.schema.secret.optional(),
})
