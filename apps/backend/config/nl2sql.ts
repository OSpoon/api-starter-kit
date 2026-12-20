import env from '#start/env'

const nl2sqlConfig = {
  maxRetry: Number(process.env.NL2SQL_MAX_RETRY ?? 2),
  retrievalTopK: Number(process.env.NL2SQL_RETRIEVAL_TOP_K ?? 8),
  previewMaxRows: Number(process.env.NL2SQL_PREVIEW_MAX_ROWS ?? 20),
  statementTimeoutMs: Number(process.env.NL2SQL_STATEMENT_TIMEOUT_MS ?? 15_000),
  primaryDatabase: {
    host: env.get('DB_HOST'),
    port: Number(env.get('DB_PORT')),
    database: env.get('DB_DATABASE'),
  },
}

export default nl2sqlConfig
