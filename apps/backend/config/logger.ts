import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

import { defineConfig, targets } from '@adonisjs/core/logger'
import app from '@adonisjs/core/services/app'

import { appName } from '#config/app'
import env from '#start/env'
import { redactLog } from '#support/log_redaction'
import { logContext } from '#support/request_correlation'

export const logServices = ['api', 'automation', 'wecom', 'feishu', 'dingtalk'] as const
const service = process.argv.includes('ai:automation:worker')
  ? 'automation'
  : (logServices.find((name) => process.argv.includes(name + ':bot')) ??
    (app.inTest
      ? 'test'
      : process.argv[1]?.endsWith('/ace') && !process.argv.includes('serve')
        ? 'cli'
        : 'api'))

function positiveInteger(value: number) {
  if (!Number.isSafeInteger(value) || value < 1) throw new Error('Invalid log limit')
  return value
}
export const slowRequestMs = positiveInteger(env.get('HTTP_SLOW_MS') ?? 2000)

const configDirectory = dirname(fileURLToPath(import.meta.url))
export const logRoot = app.inTest
  ? resolve(configDirectory, '../tmp/test-logs')
  : resolve(env.get('STORAGE_ROOT') ?? resolve(configDirectory, '../storage'), 'logs')
const logDirectory = resolve(logRoot, service)
export const backendLogFilePath = resolve(logDirectory, 'backend')
export const backendLogStreamPath = resolve(logDirectory, 'current.log')

const loggerConfig = defineConfig({
  /**
   * Default logger name used by ctx.logger and app logger calls.
   */
  default: 'app',

  loggers: {
    app: {
      /**
       * Toggle this logger on/off.
       */
      enabled: true,

      /**
       * Logger name shown in log records.
       */
      name: appName,

      /**
       * Minimum level to output (trace, debug, info, warn, error, fatal).
       */
      level: env.get('LOG_LEVEL'),

      mixin: () => ({ service, ...logContext.getStore() }),
      formatters: { log: redactLog },
      transport: {
        targets: [
          app.inProduction ? targets.file({ destination: 1 }) : targets.pretty({ sync: true }),
          {
            target: resolve(configDirectory, '../log-transport.mjs'),
            options: {
              file: backendLogFilePath,
              // Finish reopening in the transport worker before pino-roll counts files.
              sync: true,
              frequency: 'daily',
              dateFormat: 'yyyy-MM-dd',
              size: positiveInteger(env.get('LOG_SIZE_MB') ?? 50),
              limit: {
                count: positiveInteger(env.get('LOG_ARCHIVES') ?? 10) + 1,
                removeOtherLogFiles: true,
              },
              symlink: true,
              mkdir: true,
              mode: 0o600,
            },
          },
        ],
        sync: !app.inProduction,
      },
    },
  },
})

export default loggerConfig

/**
 * Inferring types for the list of loggers you have configured
 * in your application.
 */
declare module '@adonisjs/core/types' {
  export interface LoggersList extends InferLoggers<typeof loggerConfig> {}
}
