import { mkdir } from 'node:fs/promises'
import { dirname } from 'node:path'
import { Writable } from 'node:stream'
import roll from 'pino-roll'

// Runs in Pino's transport worker. Keep stdout alive even when local storage fails.
export default async function fileTransport(options) {
  let file
  let failed = false
  function disable(error) {
    if (failed) return
    failed = true
    process.stderr.write(
      JSON.stringify({ level: 50, msg: 'File logging disabled until restart', code: error.code }) +
        '\n'
    )
    file?.destroy()
  }
  try {
    await mkdir(dirname(options.file), { recursive: true, mode: 0o700 })
    file = await roll(options)
    file.on('error', disable)
  } catch (error) {
    disable(error)
  }
  return new Writable({
    write(chunk, encoding, done) {
      try {
        if (!failed) file.write(chunk)
      } catch (error) {
        disable(error)
      }
      done()
    },
    final(done) {
      try {
        if (!failed) file.end()
      } catch (error) {
        disable(error)
      }
      done()
    },
  })
}
