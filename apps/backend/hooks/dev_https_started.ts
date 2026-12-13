import { execFile } from 'node:child_process'

import type { DevServer } from '@adonisjs/assembler'
import { hooks } from '@adonisjs/core/app'

import {
  ensureDevHttps,
  listDevServerNetworkUrls,
  resolveDevServerLocalUrl,
} from '../app/support/local_https/dev_server.js'
import { resolveDevHttpsEnv, resolveDevServerProtocol } from '../app/support/local_https/env.js'

let openShortcutTakenOver = false

function openUrl(url: string) {
  if (process.platform === 'darwin') {
    execFile('open', [url])
    return
  }
  if (process.platform === 'win32') {
    execFile('cmd', ['/c', 'start', '', url])
    return
  }
  execFile('xdg-open', [url])
}

function takeOverOpenShortcut(getUrl: () => string) {
  if (openShortcutTakenOver || !process.stdin.isTTY) {
    return
  }

  const listeners = process.stdin.listeners('data')
  for (const listener of listeners) {
    process.stdin.off('data', listener as (...args: unknown[]) => void)
    process.stdin.on('data', (chunk) => {
      if (chunk.toString() === 'o') {
        openUrl(getUrl())
        return
      }
      listener(chunk)
    })
  }

  openShortcutTakenOver = true
}

function renderDevServerBanner(
  server: DevServer,
  port: number,
  instructions: { render: () => void }
) {
  const state = ensureDevHttps()
  const protocol = resolveDevServerProtocol()
  const localUrl = resolveDevServerLocalUrl(port)
  const networkUrls = listDevServerNetworkUrls(port, protocol, resolveDevHttpsEnv().HOST)
  const banner = server.ui.sticker()

  banner.add(`Local: ${server.ui.colors.cyan(localUrl)}`)
  for (const url of networkUrls) {
    banner.add(`Network: ${server.ui.colors.cyan(url)}`)
  }
  banner.add(`Mode: ${server.ui.colors.cyan(server.mode)}`)
  banner.add(`Press ${server.ui.colors.dim('h')} to show help`)

  if (!state.enabled) {
    banner.add('HTTPS: disabled (HTTP fallback)')
  } else {
    banner.add(`HTTPS certificates: ${state.provider}`)
    if (state.provider === 'mkcert' && !state.mkcertCaInstalled) {
      banner.add('Browsers may warn until the local mkcert CA is trusted')
    }
    if (state.provider === 'openssl') {
      banner.add('Using a local OpenSSL CA; browsers may warn until the CA is trusted')
    }
  }

  instructions.render = () => {
    banner.render()
  }
}

export default hooks.devServerStarted((server, info, instructions) => {
  takeOverOpenShortcut(() => resolveDevServerLocalUrl(info.port))
  renderDevServerBanner(server, info.port, instructions)
})
