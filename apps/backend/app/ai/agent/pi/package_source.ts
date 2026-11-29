const exactNpmPackage =
  /^npm:(?<name>@[^/@]+\/[^/@]+|[^/@]+)@(?<version>\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?)$/

export function parsePinnedAiAgentPiExtensionSource(source: string) {
  const match = exactNpmPackage.exec(source.trim())
  if (!match?.groups) {
    throw new Error('扩展包源必须使用精确版本，例如 npm:@scope/package@1.2.3')
  }
  return { source: source.trim(), name: match.groups.name!, version: match.groups.version! }
}

export function assertPinnedPiPackages(packages: unknown) {
  if (packages === undefined) return
  if (!Array.isArray(packages)) throw new Error('Pi 扩展包配置必须是数组')
  for (const entry of packages) {
    const source =
      typeof entry === 'string'
        ? entry
        : entry && typeof entry === 'object' && !Array.isArray(entry)
          ? (entry as Record<string, unknown>).source
          : undefined
    if (typeof source !== 'string') throw new Error('Pi 扩展包配置无效')
    parsePinnedAiAgentPiExtensionSource(source)
  }
}
