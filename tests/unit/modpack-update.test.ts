import { createHash } from 'node:crypto'
import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import path from 'node:path'
import AdmZip from 'adm-zip'
import { afterEach, describe, expect, it } from 'vitest'
import { InstanceService } from '../../src/main/services/instances'
import { InstanceContentService } from '../../src/main/services/instance-content'
import { ModrinthService } from '../../src/main/services/modrinth'
import { ModpackTrackerService } from '../../src/main/services/modpack-tracker'
import { SettingsService } from '../../src/main/services/settings'

const temporaryDirectories: string[] = []

afterEach(async () => {
  await Promise.all(
    temporaryDirectories.splice(0).map((directory) => rm(directory, { recursive: true, force: true }))
  )
})

function sha1(data: Buffer): string {
  return createHash('sha1').update(data).digest('hex')
}

const A1 = Buffer.from('mod-a-v1')
const A2 = Buffer.from('mod-a-v2')
const A3 = Buffer.from('mod-a-v3')
const B1 = Buffer.from('mod-b-v1')
const C1 = Buffer.from('mod-c-v1')

function buildPack(
  version: 'v1' | 'v2' | 'v3',
  files: Array<{ path: string; bytes: Buffer }>,
  overrides: Record<string, string>
): Buffer {
  const zip = new AdmZip()
  zip.addFile(
    'modrinth.index.json',
    Buffer.from(
      JSON.stringify({
        formatVersion: 1,
        game: 'minecraft',
        versionId: version,
        name: 'Pack',
        files: files.map((entry) => ({
          path: entry.path,
          hashes: { sha1: sha1(entry.bytes) },
          downloads: [`https://cdn.test/${Buffer.from(entry.path).toString('base64url')}`],
          fileSize: entry.bytes.length
        })),
        dependencies: { minecraft: '26.3', 'fabric-loader': '0.20.1' }
      })
    )
  )
  for (const [name, value] of Object.entries(overrides)) {
    zip.addFile(`overrides/${name}`, Buffer.from(value))
  }
  return zip.toBuffer()
}

const PACK_V1 = buildPack(
  'v1',
  [
    { path: 'mods/a.jar', bytes: A1 },
    { path: 'mods/b.jar', bytes: B1 }
  ],
  { 'config/one.txt': 'v1-config' }
)
const PACK_V2 = buildPack(
  'v2',
  [
    { path: 'mods/a.jar', bytes: A2 },
    { path: 'mods/c.jar', bytes: C1 }
  ],
  { 'config/one.txt': 'v2-config', 'config/two.txt': 'v2-extra' }
)
const PACK_V3 = buildPack(
  'v3',
  [
    { path: 'mods/a.jar', bytes: A3 },
    { path: 'mods/c.jar', bytes: C1 }
  ],
  { 'config/one.txt': 'v3-config' }
)

function versionPayload(
  id: string,
  versionNumber: string,
  pack: Buffer,
  options: {
    versionType?: 'release' | 'beta' | 'alpha'
    datePublished?: string
  } = {}
) {
  return {
    id,
    project_id: 'pack',
    name: `Pack ${versionNumber}`,
    version_number: versionNumber,
    version_type: options.versionType ?? 'release',
    game_versions: ['26.3'],
    loaders: ['fabric'],
    date_published: options.datePublished ?? '2026-01-01T00:00:00Z',
    downloads: 1,
    files: [
      {
        url: `https://cdn.test/${id}.mrpack`,
        filename: `${id}.mrpack`,
        size: pack.length,
        primary: true,
        hashes: { sha1: sha1(pack) }
      }
    ],
    dependencies: []
  }
}

function mockFetch(): { fetch: typeof fetch; setVersion: (version: 'v1' | 'v2' | 'v3') => void } {
  let serving: 'v1' | 'v2' | 'v3' = 'v1'
  const byPath = new Map<string, { v1: Buffer; v2: Buffer; v3: Buffer }>([
    ['mods/a.jar', { v1: A1, v2: A2, v3: A3 }],
    ['mods/b.jar', { v1: B1, v2: B1, v3: B1 }],
    ['mods/c.jar', { v1: C1, v2: C1, v3: C1 }]
  ])

  const impl = (async (input: string | URL | Request) => {
    const url = new URL(String(input))
    if (url.hostname === 'cdn.test') {
      const name = url.pathname.slice(1)
      if (name === 'v1.mrpack') return new Response(PACK_V1, { status: 200 })
      if (name === 'v2.mrpack') return new Response(PACK_V2, { status: 200 })
      if (name === 'v3.mrpack') return new Response(PACK_V3, { status: 200 })
      const entry = [...byPath.entries()].find(
        ([filePath]) => Buffer.from(filePath).toString('base64url') === name
      )
      if (!entry) return new Response('not found', { status: 404 })
      return new Response(entry[1][serving], { status: 200 })
    }
    if (url.pathname === '/v2/project/pack') {
      return new Response(
        JSON.stringify({
          id: 'pack',
          slug: 'pack',
          title: 'Pack',
          description: '',
          project_type: 'modpack',
          game_versions: ['26.3'],
          loaders: ['fabric'],
          downloads: 1,
          followers: 1,
          categories: []
        }),
        { status: 200, headers: { 'content-type': 'application/json' } }
      )
    }
    if (url.pathname === '/v2/project/pack/version') {
      return new Response(
        JSON.stringify([
          versionPayload('v3', '3.0.0-alpha', PACK_V3, {
            versionType: 'alpha',
            datePublished: '2026-02-01T00:00:00Z'
          }),
          versionPayload('v2', '2.0.0', PACK_V2, { datePublished: '2026-01-15T00:00:00Z' }),
          versionPayload('v1', '1.0.0', PACK_V1, { datePublished: '2026-01-01T00:00:00Z' })
        ]),
        { status: 200, headers: { 'content-type': 'application/json' } }
      )
    }
    return new Response('not found', { status: 404 })
  }) as typeof fetch

  return { fetch: impl, setVersion: (version) => {
    serving = version
  } }
}

async function setup(): Promise<{
  root: string
  instances: InstanceService
  content: InstanceContentService
  modrinth: ModrinthService
  tracker: ModpackTrackerService
  settings: SettingsService
  setVersion: (version: 'v1' | 'v2' | 'v3') => void
}> {
  const root = await mkdtemp(path.join(process.cwd(), 'artifacts', 'unit-modpack-update-'))
  temporaryDirectories.push(root)
  const instances = new InstanceService(
    path.join(root, 'instances.json'),
    path.join(root, 'instances')
  )
  const content = new InstanceContentService(instances)
  const tracker = new ModpackTrackerService()
  const settings = new SettingsService(path.join(root, 'settings.json'), 'en-US')
  const mock = mockFetch()
  const modrinth = new ModrinthService(
    instances,
    content,
    path.join(root, 'cache'),
    tracker,
    mock.fetch,
    settings
  )
  return {
    root,
    instances,
    content,
    modrinth,
    tracker,
    settings,
    setVersion: mock.setVersion
  }
}

describe('modpack tracking and updates', () => {
  it('records provenance on install and reports a newer pack version', async () => {
    const { instances, modrinth, tracker } = await setup()
    const result = await modrinth.installModpack({ projectId: 'pack', versionId: 'v1' })
    const directory = instances.getDirectory(result.instanceId)

    const recorded = await tracker.read(directory)
    expect(recorded?.versionNumber).toBe('1.0.0')
    expect(recorded?.files.map((file) => file.path).sort()).toEqual(['mods/a.jar', 'mods/b.jar'])

    const status = await modrinth.modpackStatus(result.instanceId)
    expect(status.tracked).toBe(true)
    expect(status.currentVersionNumber).toBe('1.0.0')
    expect(status.latestVersionNumber).toBe('2.0.0')
    expect(status.updateAvailable).toBe(true)
    expect(status.gameVersionChanges).toBe(false)
  })

  it('honours the update channel and never proposes a downgrade', async () => {
    const { instances, modrinth, tracker, settings, setVersion } = await setup()
    const installed = await modrinth.installModpack({ projectId: 'pack', versionId: 'v1' })
    const directory = instances.getDirectory(installed.instanceId)

    // Default channel is release: the newer alpha (v3) is ignored.
    expect(settings.get().modpackUpdateChannel).toBe('release')
    const releaseStatus = await modrinth.modpackStatus(installed.instanceId)
    expect(releaseStatus).toMatchObject({
      latestVersionId: 'v2',
      latestVersionNumber: '2.0.0',
      updateAvailable: true
    })

    // Beta channel includes alpha builds.
    settings.update({ modpackUpdateChannel: 'beta' })
    const betaStatus = await modrinth.modpackStatus(installed.instanceId)
    expect(betaStatus).toMatchObject({
      latestVersionId: 'v3',
      latestVersionNumber: '3.0.0-alpha',
      updateAvailable: true
    })

    setVersion('v3')
    const updated = await modrinth.updateModpack(installed.instanceId)
    expect(updated).toMatchObject({ updated: true, versionNumber: '3.0.0-alpha' })
    expect(await readFile(path.join(directory, 'mods', 'a.jar'))).toEqual(A3)
    expect((await tracker.read(directory))?.versionDate).toBe('2026-02-01T00:00:00Z')

    // Switching back to release must not offer the older release build.
    settings.update({ modpackUpdateChannel: 'release' })
    const afterSwitch = await modrinth.modpackStatus(installed.instanceId)
    expect(afterSwitch).toMatchObject({
      updateAvailable: false,
      currentVersionId: 'v3',
      latestVersionId: 'v2'
    })
    expect((await modrinth.updateModpack(installed.instanceId)).updated).toBe(false)
    expect(await readFile(path.join(directory, 'mods', 'a.jar'))).toEqual(A3)
  })

  it('reports CurseForge-tracked packs as tracked but not auto-updatable', async () => {
    const { instances, modrinth, tracker } = await setup()
    const state = await instances.create({
      name: 'CF Pack',
      versionId: '26.3',
      loader: 'fabric',
      loaderVersion: '0.20.1'
    })
    const instanceId = state.activeInstanceId!
    await tracker.write(instances.getDirectory(instanceId), {
      schemaVersion: 1,
      source: 'curseforge',
      projectId: '501',
      projectTitle: 'Fancy Pack',
      versionId: '502',
      versionNumber: '1.0.0',
      gameVersion: '26.3',
      loader: 'fabric',
      loaderVersion: '0.20.1',
      installedAt: Date.now(),
      files: []
    })

    const status = await modrinth.modpackStatus(instanceId)
    expect(status).toMatchObject({
      tracked: true,
      source: 'curseforge',
      projectId: '501',
      projectTitle: 'Fancy Pack',
      currentVersionNumber: '1.0.0',
      latestVersionNumber: '1.0.0',
      updateAvailable: false
    })
    await expect(modrinth.updateModpack(instanceId)).rejects.toMatchObject({ code: 'VALIDATION' })
  })

  it('updates changed and added files, drops removed ones and keeps user edits', async () => {
    const { instances, modrinth, tracker, setVersion } = await setup()
    const installed = await modrinth.installModpack({ projectId: 'pack', versionId: 'v1' })
    const directory = instances.getDirectory(installed.instanceId)

    setVersion('v2')

    // User drops in a custom mod and edits a pack-provided file.
    await writeFile(path.join(directory, 'mods', 'user.jar'), 'custom')
    await writeFile(path.join(directory, 'mods', 'b.jar'), 'user-edited')

    const progress: string[] = []
    const result = await modrinth.updateModpack(installed.instanceId, (event) => {
      if (progress[progress.length - 1] !== event.phase) progress.push(event.phase)
    })

    expect(result.updated).toBe(true)
    expect(result.versionNumber).toBe('2.0.0')
    expect(result.added).toBe(1) // mods/c.jar
    expect(result.replaced).toBe(1) // mods/a.jar
    expect(result.preserved).toBe(1) // mods/b.jar was edited by the user
    expect(result.removed).toBe(0)
    expect(progress).toContain('update-files')

    expect(await readFile(path.join(directory, 'mods', 'a.jar'))).toEqual(A2)
    expect(await readFile(path.join(directory, 'mods', 'c.jar'))).toEqual(C1)
    expect(await readFile(path.join(directory, 'mods', 'b.jar'), 'utf8')).toBe('user-edited')
    expect(await readFile(path.join(directory, 'mods', 'user.jar'), 'utf8')).toBe('custom')
    expect(await readFile(path.join(directory, 'config', 'one.txt'), 'utf8')).toBe('v2-config')
    expect(await readFile(path.join(directory, 'config', 'two.txt'), 'utf8')).toBe('v2-extra')

    const recorded = await tracker.read(directory)
    expect(recorded?.versionId).toBe('v2')

    const status = await modrinth.modpackStatus(installed.instanceId)
    expect(status.updateAvailable).toBe(false)

    const again = await modrinth.updateModpack(installed.instanceId)
    expect(again.updated).toBe(false)
  })

  it('removes unmodified files that the new pack version no longer ships', async () => {
    const { instances, modrinth, setVersion } = await setup()
    const installed = await modrinth.installModpack({ projectId: 'pack', versionId: 'v1' })
    const directory = instances.getDirectory(installed.instanceId)

    setVersion('v2')
    const result = await modrinth.updateModpack(installed.instanceId)
    expect(result.removed).toBe(1)
    await expect(readFile(path.join(directory, 'mods', 'b.jar'))).rejects.toThrow()
  })

  it('cancels an in-flight update without touching the installed pack', async () => {
    const { root, instances, content, tracker, setVersion } = await setup()
    const base = mockFetch()
    const installed = await new ModrinthService(
      instances,
      content,
      path.join(root, 'cache-cancel'),
      tracker,
      base.fetch
    ).installModpack({ projectId: 'pack', versionId: 'v1' })
    const directory = instances.getDirectory(installed.instanceId)
    setVersion('v2')

    const controller = new AbortController()
    let fileRequests = 0
    const abortingFetch = (async (input: string | URL | Request, init?: RequestInit) => {
      const url = String(input)
      if (url.startsWith('https://cdn.test/') && !url.endsWith('.mrpack')) {
        fileRequests += 1
        if (fileRequests === 1) controller.abort()
      }
      return base.fetch(input as string, init)
    }) as typeof fetch

    const service = new ModrinthService(
      instances,
      content,
      path.join(root, 'cache-cancel'),
      tracker,
      abortingFetch
    )

    await expect(
      service.updateModpack(installed.instanceId, undefined, controller.signal)
    ).rejects.toMatchObject({ code: 'CANCELLED' })

    // Old pack intact: version, files and no temporary replacements left behind.
    const recorded = await tracker.read(directory)
    expect(recorded?.versionId).toBe('v1')
    expect(await readFile(path.join(directory, 'mods', 'a.jar'))).toEqual(A1)
    expect(await readFile(path.join(directory, 'mods', 'b.jar'))).toEqual(B1)
    const leftovers = (await readdir(directory, { recursive: true })).filter((name) =>
      String(name).includes('.glastra-update')
    )
    expect(leftovers).toEqual([])
  })

  it('removes the half-created instance when an install is cancelled', async () => {
    const { root, instances, content, tracker } = await setup()
    const base = mockFetch()
    const controller = new AbortController()
    let fileRequests = 0
    const abortingFetch = (async (input: string | URL | Request, init?: RequestInit) => {
      const url = String(input)
      if (url.startsWith('https://cdn.test/') && !url.endsWith('.mrpack')) {
        fileRequests += 1
        if (fileRequests === 1) controller.abort()
      }
      return base.fetch(input as string, init)
    }) as typeof fetch

    const service = new ModrinthService(
      instances,
      content,
      path.join(root, 'cache-install-cancel'),
      tracker,
      abortingFetch
    )

    await expect(
      service.installModpack(
        { projectId: 'pack', versionId: 'v1' },
        undefined,
        controller.signal
      )
    ).rejects.toMatchObject({ code: 'CANCELLED' })

    expect(instances.getState().instances).toHaveLength(0)
  })
})