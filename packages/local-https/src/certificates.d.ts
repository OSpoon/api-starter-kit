export type DevHttpsProvider = 'mkcert' | 'openssl'

export type DevHttpsMaterial = {
  enabled: true
  provider: DevHttpsProvider
  keyPath: string
  certPath: string
  caPath: string | null
  mkcertCaInstalled: boolean
}

export function listLanIpv4Addresses(): string[]
export function listensOnAllInterfaces(host: string | undefined): boolean
export function createLocalHttpsCertificates(env?: NodeJS.ProcessEnv): DevHttpsMaterial
