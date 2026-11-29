/*
|--------------------------------------------------------------------------
| Ace entry point
|--------------------------------------------------------------------------
|
| The "console.ts" file is the entrypoint for booting the AdonisJS
| command-line framework and executing commands.
|
| Commands do not boot the application, unless the currently running command
| has "options.startApp" flag set to true.
|
*/

import { fileURLToPath } from 'node:url'

await import('reflect-metadata')
const { Ignitor, prettyPrintError } = await import('@adonisjs/core')
const APP_ROOT = new URL('../', import.meta.url)
const { default: env } = await import('#start/env')
const { migrateLegacyPiAgentHome, migrateLegacyPiSkillsDirectory } =
  await import('#ai/agent/pi/paths')

if (!env.get('PI_AGENT_HOME')) {
  await migrateLegacyPiAgentHome(
    fileURLToPath(new URL('config/pi', APP_ROOT)),
    fileURLToPath(new URL('storage/pi', APP_ROOT))
  )
}
await migrateLegacyPiSkillsDirectory(
  env.get('PI_AGENT_HOME') ?? fileURLToPath(new URL('storage/pi', APP_ROOT))
)

/**
 * The importer is used to import files in context of the
 * application.
 */
const IMPORTER = (filePath: string) => {
  if (filePath.startsWith('./') || filePath.startsWith('../')) {
    return import(new URL(filePath, APP_ROOT).href)
  }
  return import(filePath)
}

new Ignitor(APP_ROOT, { importer: IMPORTER })
  .tap((app) => {
    app.booting(async () => {
      await import('#start/env')
    })
    app.listen('SIGTERM', () => app.terminate())
    app.listenIf(app.managedByPm2, 'SIGINT', () => app.terminate())
  })
  .ace()
  .handle(process.argv.splice(2))
  .catch((error) => {
    process.exitCode = 1
    prettyPrintError(error)
  })
