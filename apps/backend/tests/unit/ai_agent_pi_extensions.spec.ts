import { mkdir, mkdtemp, readFile, realpath, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { test } from '@japa/runner'

import {
  assertInstalledPiPackages,
  assertPiExtensionToolNamesDoNotConflict,
  assertPinnedPiPackages,
  assertTrustedPiExtensionPaths,
  ensurePiHostPackageAliases,
} from '#ai/agent/pi/extensions'
import { migrateLegacyPiAgentHome, migrateLegacyPiSkillsDirectory } from '#ai/agent/pi/paths'

test.group('Pi extension trust boundary', (group) => {
  const workspaces: string[] = []
  group.each.teardown(async () => {
    await Promise.all(
      workspaces.splice(0).map((workspace) => rm(workspace, { recursive: true, force: true }))
    )
  })

  test('accepts exact npm pins and rejects moving or non-npm package sources', ({ assert }) => {
    assert.doesNotThrow(() =>
      assertPinnedPiPackages(['npm:@community/search@1.2.3', { source: 'npm:helper@2.0.0-beta.1' }])
    )
    assert.throws(() => assertPinnedPiPackages(['npm:helper@^2.0.0']))
    assert.throws(() => assertPinnedPiPackages(['git:github.com/community/helper']))
    assert.throws(() => assertPinnedPiPackages({ source: 'npm:helper@1.2.3' }))
    assert.doesNotThrow(() =>
      assertPinnedPiPackages(['npm:helper@^2.0.0', 'git:github.com/community/helper'], {
        allowUnpinned: true,
      })
    )
  })

  test('moves the legacy Pi directory without overwriting an existing home', async ({ assert }) => {
    const root = await mkdtemp(join(tmpdir(), 'api-pi-home-'))
    workspaces.push(root)
    const legacyHome = join(root, 'config', 'pi')
    const agentHome = join(root, 'storage', 'pi')
    await mkdir(join(legacyHome, 'agent'), { recursive: true })
    await writeFile(join(legacyHome, 'agent', 'settings.json'), '{}')

    await migrateLegacyPiAgentHome(legacyHome, agentHome)
    assert.equal(await readFile(join(agentHome, 'agent', 'settings.json'), 'utf8'), '{}')
    await assert.rejects(() => realpath(legacyHome))

    await mkdir(legacyHome, { recursive: true })
    await writeFile(join(legacyHome, 'legacy.txt'), 'preserved')
    await assert.rejects(
      () => migrateLegacyPiAgentHome(legacyHome, agentHome),
      /Both legacy and current Pi agent directories exist/
    )
    assert.equal(await readFile(join(legacyHome, 'legacy.txt'), 'utf8'), 'preserved')
  })

  test('moves legacy Pi skills to the managed skills directory without overwriting', async ({
    assert,
  }) => {
    const agentHome = await mkdtemp(join(tmpdir(), 'api-pi-skills-'))
    workspaces.push(agentHome)
    const legacySkill = join(agentHome, 'skills', '.agents', 'system-info')
    const managedSkill = join(agentHome, 'skills', '.agents', 'skills', 'system-info')
    await mkdir(legacySkill, { recursive: true })
    await writeFile(join(legacySkill, 'SKILL.md'), '---\nname: system-info\n---')

    await migrateLegacyPiSkillsDirectory(agentHome)
    assert.equal(
      await readFile(join(managedSkill, 'SKILL.md'), 'utf8'),
      '---\nname: system-info\n---'
    )
    await assert.rejects(() => realpath(legacySkill))

    await mkdir(legacySkill, { recursive: true })
    await writeFile(join(legacySkill, 'SKILL.md'), 'preserved')
    await assert.rejects(
      () => migrateLegacyPiSkillsDirectory(agentHome),
      /Legacy and current Pi skill directories both exist/
    )
    assert.equal(await readFile(join(legacySkill, 'SKILL.md'), 'utf8'), 'preserved')
  })

  test('prevents extension tools from replacing application tools', ({ assert }) => {
    const extensions = [
      { tools: new Map([['todo', {}]]) },
      {
        tools: new Map([
          ['search', {}],
          ['todo', {}],
        ]),
      },
    ]
    assert.throws(
      () => assertPiExtensionToolNamesDoNotConflict(extensions, ['read', 'search']),
      /cannot override application tools: search/
    )
    assert.doesNotThrow(() => assertPiExtensionToolNamesDoNotConflict(extensions, ['read']))
  })

  test('loads only an installed package with the configured exact version', async ({ assert }) => {
    const agentDir = await mkdtemp(join(tmpdir(), 'api-pi-agent-'))
    workspaces.push(agentDir)
    const packageDir = join(agentDir, 'npm', 'node_modules', '@community', 'search')
    await mkdir(packageDir, { recursive: true })
    await writeFile(
      join(packageDir, 'package.json'),
      JSON.stringify({ name: '@community/search', version: '1.2.3' })
    )

    await assertInstalledPiPackages(['npm:@community/search@1.2.3'], agentDir)
    await assert.rejects(
      () => assertInstalledPiPackages(['npm:@community/search@1.2.4'], agentDir),
      /version does not match/
    )
  })

  test('exposes Pi host packages to native imports without allowing duplicate copies', async ({
    assert,
  }) => {
    const agentDir = await mkdtemp(join(tmpdir(), 'api-pi-agent-'))
    workspaces.push(agentDir)

    await ensurePiHostPackageAliases(agentDir)
    await ensurePiHostPackageAliases(agentDir)

    const nodeModules = join(agentDir, 'npm', 'node_modules')
    assert.equal(
      await realpath(join(nodeModules, '@earendil-works', 'pi-tui')),
      await realpath(join(nodeModules, '@mariozechner', 'pi-tui'))
    )
    assert.equal(
      await realpath(join(nodeModules, 'typebox')),
      await realpath(join(nodeModules, '@sinclair', 'typebox'))
    )

    const conflictingAgentDir = await mkdtemp(join(tmpdir(), 'api-pi-agent-'))
    workspaces.push(conflictingAgentDir)
    const conflictingPackage = join(
      conflictingAgentDir,
      'npm',
      'node_modules',
      '@earendil-works',
      'pi-tui'
    )
    await mkdir(conflictingPackage, { recursive: true })
    await assert.rejects(
      () => ensurePiHostPackageAliases(conflictingAgentDir),
      /alias conflicts with an installed package/
    )
  })

  test('rejects package and extension paths that resolve outside the trusted directory', async ({
    assert,
  }) => {
    const agentDir = await mkdtemp(join(tmpdir(), 'api-pi-agent-'))
    const outsideDir = await mkdtemp(join(tmpdir(), 'api-pi-outside-'))
    workspaces.push(agentDir, outsideDir)
    const outsidePackage = join(outsideDir, 'package')
    await mkdir(outsidePackage)
    await writeFile(
      join(outsidePackage, 'package.json'),
      JSON.stringify({ name: 'helper', version: '1.2.3' })
    )
    await writeFile(join(outsidePackage, 'index.js'), 'export default () => undefined')
    await mkdir(join(agentDir, 'npm', 'node_modules'), { recursive: true })
    await symlink(outsidePackage, join(agentDir, 'npm', 'node_modules', 'helper'))
    await assert.rejects(
      () => assertInstalledPiPackages(['npm:helper@1.2.3'], agentDir),
      /outside the trusted Pi agent directory/
    )

    await assert.rejects(
      () => assertTrustedPiExtensionPaths([{ path: join(outsidePackage, 'index.js') }], agentDir),
      /outside the trusted Pi agent directory/
    )
  })
})
