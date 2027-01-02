import { lookup as dnsLookup } from 'node:dns/promises'
import type { IncomingHttpHeaders } from 'node:http'
import { request as httpsRequest } from 'node:https'
import { isIP } from 'node:net'

export class OutboundUrlError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'OutboundUrlError'
  }
}

export class OutboundResponseTooLargeError extends OutboundUrlError {
  constructor(message = '目标地址响应超过大小限制') {
    super(message)
    this.name = 'OutboundResponseTooLargeError'
  }
}

export interface OutboundUrlOptions {
  /** Allow http:// in addition to https:// (for self-hosted AI endpoints). Defaults to false (https only). */
  allowHttp?: boolean
  /** Allow loopback and RFC1918/ULA private addresses (for self-hosted AI endpoints). Cloud metadata and link-local remain blocked. Defaults to false. */
  allowPrivate?: boolean
  /** Require https:// explicitly (alias for allowHttp: false). */
  requireHttps?: boolean
  /** Reject URL fragments (#...). */
  rejectHash?: boolean
}

export interface ResolvedHostAddress {
  address: string
  family: number
}

const METADATA_HOSTNAMES = new Set([
  'metadata.google.internal',
  'metadata.goog',
  '169.254.169.254',
  '100.100.100.200',
  'fd00:ec2::254',
])

function stripIpv6Brackets(hostname: string) {
  return hostname.replace(/^\[|\]$/g, '').toLowerCase()
}

function ipv4ToInt(ip: string): number {
  const parts = ip.split('.').map(Number)
  return ((parts[0]! << 24) | (parts[1]! << 16) | (parts[2]! << 8) | parts[3]!) >>> 0
}

function inIpv4Cidr(ip: string, network: string, prefixBits: number): boolean {
  const mask = prefixBits === 0 ? 0 : (0xffffffff << (32 - prefixBits)) >>> 0
  return (ipv4ToInt(ip) & mask) === (ipv4ToInt(network) & mask)
}

function expandIpv6(ip: string): number[] | null {
  const normalized = ip.toLowerCase().split('%')[0]!
  const halves = normalized.split('::')
  if (halves.length > 2) return null
  const parsePart = (part: string, allowTrailingIpv4: boolean): number[] | null => {
    if (!part) return []
    const segments = part.split(':')
    const result: number[] = []
    for (let i = 0; i < segments.length; i++) {
      const seg = segments[i]!
      if (allowTrailingIpv4 && i === segments.length - 1 && seg.includes('.')) {
        if (isIP(seg) !== 4) return null
        const octets = seg.split('.').map(Number)
        result.push((octets[0]! << 8) | octets[1]!, (octets[2]! << 8) | octets[3]!)
        continue
      }
      if (!/^[0-9a-f]{1,4}$/.test(seg)) return null
      result.push(Number.parseInt(seg, 16))
    }
    return result
  }
  const hasCompression = halves.length === 2
  const left = parsePart(halves[0]!, !hasCompression)
  const right = hasCompression ? parsePart(halves[1]!, true) : []
  if (!left || !right) return null
  const missing = 8 - left.length - right.length
  if (!hasCompression && missing !== 0) return null
  if (missing < 0) return null
  return [...left, ...Array<number>(missing).fill(0), ...right]
}

function extractEmbeddedIpv4(groups: number[]): string | null {
  const isIpv4Mapped =
    groups[0] === 0 &&
    groups[1] === 0 &&
    groups[2] === 0 &&
    groups[3] === 0 &&
    groups[4] === 0 &&
    groups[5] === 0xffff
  const isIpv4Compatible =
    groups[0] === 0 &&
    groups[1] === 0 &&
    groups[2] === 0 &&
    groups[3] === 0 &&
    groups[4] === 0 &&
    groups[5] === 0 &&
    (groups[6]! !== 0 || groups[7]! > 1)
  const isNat64 =
    groups[0] === 0x0064 &&
    groups[1] === 0xff9b &&
    groups[2] === 0 &&
    groups[3] === 0 &&
    groups[4] === 0 &&
    groups[5] === 0

  if (!isIpv4Mapped && !isIpv4Compatible && !isNat64) return null
  const hi = groups[6]!
  const lo = groups[7]!
  return `${(hi >> 8) & 0xff}.${hi & 0xff}.${(lo >> 8) & 0xff}.${lo & 0xff}`
}

export function isMetadataOrLinkLocalIp(ip: string): boolean {
  const clean = stripIpv6Brackets(ip)
  const version = isIP(clean)
  if (version === 4) {
    return (
      inIpv4Cidr(clean, '169.254.0.0', 16) || // link-local & AWS/Azure/GCP metadata
      clean === '100.100.100.200' // Alibaba Cloud metadata
    )
  }
  if (version === 6) {
    const groups = expandIpv6(clean)
    if (!groups) return true
    const embedded = extractEmbeddedIpv4(groups)
    if (embedded) return isMetadataOrLinkLocalIp(embedded)
    const isLinkLocal = (groups[0]! & 0xffc0) === 0xfe80 // fe80::/10 link-local
    const isAwsIpv6Imds =
      groups[0] === 0xfd00 &&
      groups[1] === 0x0ec2 &&
      groups[2] === 0 &&
      groups[3] === 0 &&
      groups[4] === 0 &&
      groups[5] === 0 &&
      groups[6] === 0 &&
      groups[7] === 0x0254 // fd00:ec2::254 AWS IPv6 IMDS
    return isLinkLocal || isAwsIpv6Imds
  }
  return false
}

export function isPrivateOrReservedIp(ip: string): boolean {
  const clean = stripIpv6Brackets(ip)
  const version = isIP(clean)
  if (version === 4) {
    return (
      inIpv4Cidr(clean, '0.0.0.0', 8) || // unspecified
      inIpv4Cidr(clean, '10.0.0.0', 8) || // RFC1918
      inIpv4Cidr(clean, '100.64.0.0', 10) || // CGNAT & Alibaba metadata
      inIpv4Cidr(clean, '127.0.0.0', 8) || // loopback
      inIpv4Cidr(clean, '169.254.0.0', 16) || // link-local & metadata
      inIpv4Cidr(clean, '172.16.0.0', 12) || // RFC1918
      inIpv4Cidr(clean, '192.168.0.0', 16) // RFC1918
    )
  }
  if (version === 6) {
    const groups = expandIpv6(clean)
    if (!groups) return true
    const embedded = extractEmbeddedIpv4(groups)
    if (embedded) return isPrivateOrReservedIp(embedded)
    const allZero = groups.every((g) => g === 0)
    const isLoopback = groups.slice(0, 7).every((g) => g === 0) && groups[7] === 1
    const isUniqueLocal = (groups[0]! & 0xfe00) === 0xfc00 // fc00::/7
    const isLinkLocal = (groups[0]! & 0xffc0) === 0xfe80 // fe80::/10
    return allZero || isLoopback || isUniqueLocal || isLinkLocal
  }
  return false
}

function isDisallowedHostname(hostname: string, allowPrivate: boolean): boolean {
  const clean = stripIpv6Brackets(hostname).replace(/\.$/, '')
  if (!clean) return true
  if (METADATA_HOSTNAMES.has(clean)) return true
  if (isIP(clean)) {
    if (isMetadataOrLinkLocalIp(clean)) return true
    return !allowPrivate && isPrivateOrReservedIp(clean)
  }
  if (!allowPrivate && (clean === 'localhost' || clean.endsWith('.localhost'))) {
    return true
  }
  return false
}

export function validateOutboundUrl(raw: string, options: OutboundUrlOptions = {}): URL {
  const allowHttp = options.requireHttps ? false : Boolean(options.allowHttp)
  const allowPrivate = Boolean(options.allowPrivate)

  let url: URL
  try {
    url = new URL(raw)
  } catch {
    throw new OutboundUrlError('目标地址无效')
  }

  const allowedProtocol = url.protocol === 'https:' || (allowHttp && url.protocol === 'http:')
  if (!allowedProtocol) {
    throw new OutboundUrlError(
      allowHttp ? '目标地址仅支持 HTTP 或 HTTPS 协议' : '目标地址必须使用 HTTPS 协议'
    )
  }
  if (url.username || url.password) {
    throw new OutboundUrlError('目标地址不支持嵌入凭据')
  }
  if (options.rejectHash && url.hash) {
    throw new OutboundUrlError('目标地址不支持片段标识符')
  }
  if (isDisallowedHostname(url.hostname, allowPrivate)) {
    throw new OutboundUrlError('目标地址不允许访问内网、本地或元数据地址')
  }
  return url
}

export async function assertOutboundUrlAllowed(
  raw: string,
  options: OutboundUrlOptions & {
    lookup?: (hostname: string) => Promise<ResolvedHostAddress[]>
  } = {}
): Promise<{ url: URL; hostname: string; addresses: ResolvedHostAddress[] }> {
  const url = validateOutboundUrl(raw, options)
  const allowPrivate = Boolean(options.allowPrivate)
  const hostname = stripIpv6Brackets(url.hostname)
  const ipVersion = isIP(hostname)
  if (ipVersion) {
    return { url, hostname, addresses: [{ address: hostname, family: ipVersion }] }
  }

  const lookup =
    options.lookup ?? ((host: string) => dnsLookup(host, { all: true, verbatim: true }))
  const addresses = await lookup(hostname)
  if (!addresses.length) {
    throw new OutboundUrlError('目标地址域名无法解析')
  }
  for (const entry of addresses) {
    if (isMetadataOrLinkLocalIp(entry.address)) {
      throw new OutboundUrlError('目标地址解析到了受禁止的元数据或链路本地地址')
    }
    if (!allowPrivate && isPrivateOrReservedIp(entry.address)) {
      throw new OutboundUrlError('目标地址解析到了受禁止的内网或本地地址')
    }
  }
  return { url, hostname, addresses }
}

export async function pinnedHttpsRequest(
  rawUrl: string,
  options: Omit<OutboundUrlOptions, 'allowHttp' | 'requireHttps'> & {
    method?: 'GET' | 'POST' | 'PUT'
    headers?: Record<string, string | number>
    body?: string | Buffer
    timeoutMs?: number
    maxResponseBytes?: number
    lookup?: (hostname: string) => Promise<ResolvedHostAddress[]>
  } = {}
): Promise<{ statusCode: number; headers: IncomingHttpHeaders; body: Buffer }> {
  const { url, hostname, addresses } = await assertOutboundUrlAllowed(rawUrl, {
    ...options,
    requireHttps: true,
  })
  const pinnedAddress = addresses[0]!
  const timeoutMs = options.timeoutMs ?? 15_000
  const maxResponseBytes = options.maxResponseBytes ?? 1024 * 1024
  const bodyBuffer =
    options.body === undefined
      ? undefined
      : Buffer.isBuffer(options.body)
        ? options.body
        : Buffer.from(options.body)
  const headers: Record<string, string | number> = { ...options.headers }
  if (bodyBuffer !== undefined && headers['content-length'] === undefined) {
    headers['content-length'] = bodyBuffer.byteLength
  }

  return new Promise((resolve, reject) => {
    let settled = false
    const finish = (
      err?: Error,
      result?: { statusCode: number; headers: IncomingHttpHeaders; body: Buffer }
    ) => {
      if (settled) return
      settled = true
      clearTimeout(deadlineTimer)
      if (err) reject(err)
      else resolve(result!)
    }

    const request = httpsRequest(
      {
        protocol: 'https:',
        hostname,
        port: url.port ? Number(url.port) : 443,
        servername: isIP(hostname) ? undefined : hostname,
        path: `${url.pathname}${url.search}`,
        method: options.method ?? 'GET',
        headers,
        lookup: (_host, lookupOptions, callback) => {
          if (typeof lookupOptions === 'object' && lookupOptions !== null && lookupOptions.all) {
            callback(null, addresses)
            return
          }
          callback(null, pinnedAddress.address, pinnedAddress.family)
        },
      },
      (response) => {
        const statusCode = response.statusCode ?? 0
        if (statusCode < 200 || statusCode >= 300) {
          response.destroy()
          finish(undefined, { statusCode, headers: response.headers, body: Buffer.alloc(0) })
          return
        }
        const chunks: Buffer[] = []
        let size = 0
        response.on('data', (chunk: Buffer) => {
          size += chunk.byteLength
          if (size > maxResponseBytes) {
            request.destroy(new OutboundResponseTooLargeError())
            return
          }
          chunks.push(chunk)
        })
        response.on('end', () => {
          finish(undefined, {
            statusCode,
            headers: response.headers,
            body: Buffer.concat(chunks, size),
          })
        })
        response.on('error', (error) => {
          finish(error instanceof Error ? error : new Error(String(error)))
        })
      }
    )

    const deadlineTimer = setTimeout(
      () => request.destroy(new Error('Outbound HTTPS request timed out')),
      timeoutMs
    )
    request.setTimeout(timeoutMs, () =>
      request.destroy(new Error('Outbound HTTPS request timed out'))
    )
    request.once('error', (error) =>
      finish(error instanceof Error ? error : new Error(String(error)))
    )
    if (bodyBuffer !== undefined) {
      request.end(bodyBuffer)
    } else {
      request.end()
    }
  })
}

export function isSameOrigin(a: string | null | undefined, b: string | null | undefined): boolean {
  if (!a?.trim() || !b?.trim()) return false
  try {
    return new URL(a.trim()).origin === new URL(b.trim()).origin
  } catch {
    return false
  }
}
