import { readFile, realpath, stat } from 'node:fs/promises'
import { isAbsolute, relative, resolve, sep } from 'node:path'

import { isRecord } from '#support/is_record'

export function isWithinDirectory(root: string, candidate: string) {
  const path = relative(root, candidate)
  return path === '' || (path !== '..' && !path.startsWith(`..${sep}`) && !isAbsolute(path))
}

export async function readVerifiedPiPackageManifest(
  trustedRoot: string,
  packageDir: string,
  source: string
) {
  let installedDir: string
  try {
    installedDir = await realpath(packageDir)
  } catch {
    throw new Error(`Pi extension package is not installed in PI_AGENT_HOME/agent: ${source}`)
  }
  if (!isWithinDirectory(trustedRoot, installedDir)) {
    throw new Error(`Pi extension package is outside the trusted Pi agent directory: ${source}`)
  }
  const manifestPath = await realpath(resolve(installedDir, 'package.json'))
  if (!isWithinDirectory(trustedRoot, manifestPath)) {
    throw new Error(
      `Pi extension package manifest is outside the trusted Pi agent directory: ${source}`
    )
  }
  const [manifestText, manifestStat] = await Promise.all([
    readFile(manifestPath, 'utf8'),
    stat(manifestPath),
  ])
  const parsed: unknown = JSON.parse(manifestText)
  return {
    installedDir,
    manifestPath,
    manifestStat,
    manifest: isRecord(parsed) ? parsed : null,
  }
}
