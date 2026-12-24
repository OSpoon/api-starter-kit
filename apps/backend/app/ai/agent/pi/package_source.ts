const exactNpmPackage =
  /^npm:(?<name>@[^/@]+\/[^/@]+|[^/@]+)@(?<version>\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?)$/

export type PiExtensionSourcePolicy = {
  /**
   * When false (default), only exact `npm:name@x.y.z` package specs are allowed.
   * Can be toggled via `PI_EXTENSION_ALLOW_UNPINNED=true` for trusted environments.
   */
  allowUnpinned?: boolean
}

export function isPiExtensionUnpinnedAllowed(policy?: PiExtensionSourcePolicy) {
  return policy?.allowUnpinned ?? process.env.PI_EXTENSION_ALLOW_UNPINNED === 'true'
}

export function parsePinnedAiAgentPiExtensionSource(source: string) {
  const match = exactNpmPackage.exec(source.trim())
  if (!match?.groups) {
    throw new Error('扩展包源必须使用精确版本，例如 npm:@scope/package@1.2.3')
  }
  return { source: source.trim(), name: match.groups.name!, version: match.groups.version! }
}

export function assertPinnedPiPackages(packages: unknown, policy?: PiExtensionSourcePolicy) {
  if (packages === undefined) return
  if (!Array.isArray(packages)) throw new Error('Pi 扩展包配置必须是数组')
  const allowUnpinned = isPiExtensionUnpinnedAllowed(policy)
  for (const entry of packages) {
    const source =
      typeof entry === 'string'
        ? entry
        : entry && typeof entry === 'object' && !Array.isArray(entry)
          ? (entry as Record<string, unknown>).source
          : undefined
    if (typeof source !== 'string' || !source.trim()) throw new Error('Pi 扩展包配置无效')
    if (!allowUnpinned) parsePinnedAiAgentPiExtensionSource(source)
  }
}
