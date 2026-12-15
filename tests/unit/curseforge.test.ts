import { createHash } from 'node:crypto'
import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import path from 'node:path'
import AdmZip from 'adm-zip'
import { afterEach, describe, expect, it } from 'vitest'
import { InstanceService } from '../../src/main/services/instances'
import { InstanceContentService } from '../../src/main/services/instance-content'
import { CurseForgeService } from '../../src/main/services/curseforge'
import { ModpackTrackerService } from '../../src/main/services/modpack-tracker'
import { SettingsService } from '../../src/main/services/settings'

const temporaryDirectories: string[] = []

afterEach(async () => {
  await Promise.all(
    temporaryDirectories.splice(0).map((directory) => rm(directory, { recursive: true, force: true }))
  )
})

function sha1(bytes: Buffer): string {
  return createHash('sha1').update(bytes).digest('hex')
}

const MOD_BYTES = Buffer.from('curseforge-mod-bytes')
const MOD2_BYTES = Buffer.from('curseforge-mod-v2-bytes')
const OLD_MOD_BYTES = Buffer.from('curseforge-old-mod-bytes')
const RP_BYTES = Buffer.from('curseforge-resourcepack-bytes')
const SHADER_BYTES = Buffer.from('curseforge-shader-bytes')
const SHA1 = sha1(MOD_BYTES)

const searchPayload = {
  data: [
    {
      id: 101,
      name: 'AppleSkin',
      slug: 'appleskin',
      summary: 'Food info',
      downloadCount: 12345,
      logo: { thumbnailUrl: 'https://media.forgecdn.net/logo.png' },
      categories: [{ name: 'Food' }],
      authors: [{ name: 'squeek502' }]
    }
  ],
  pagination: { totalCount: 1 }
}

function projectData(overrides: Record<string, unknown> = {}) {
  return {
    data: {
      id: 101,
      name: 'AppleSkin',
      slug: 'appleskin',
      summary: 'Food info',
      downloadCount: 12345,
      classId: 6,
      logo: { thumbnailUrl: 'https://media.forgecdn.net/logo.png' },
      categories: [{ name: 'Food' }],
      authors: [{ name: 'squeek502' }],
      description: '<p>Shows <b>food</b> values &amp; hunger.</p>',
      links: { websiteUrl: 'https://www.curseforge.com/minecraft/mc-mods/appleskin' },
      ...overrides
    }
  }
}

const projectPayload = projectData()

const filePayload = {
  data: [
    {
      id: 202,
      displayName: 'AppleSkin 1.0.0',
      fileName: 'appleskin-1.0.0.jar',
      fileLength: MOD_BYTES.length,
      releaseType: 1,
      fileDate: '2026-01-02T00:00:00Z',
      gameVersions: ['26.3', 'Fabric'],
      isAvailable: true,
      hashes: [{ algo: 1, value: SHA1 }]
    },
    {
      id: 203,
      displayName: 'Old build',
      fileName: 'old.jar',
      fileLength: 5,
      releaseType: 2,
      fileDate: '2025-01-01T00:00:00Z',
      gameVersions: ['1.20'],
      isAvailable: true,
      hashes: [{ algo: 1, value: 'deadbeef' }]
    },
    {
      id: 204,
      displayName: 'Gone',
      fileName: 'gone.jar',
      fileLength: 5,
      releaseType: 1,
      fileDate: '2025-01-01T00:00:00Z',
      gameVersions: [],
      isAvailable: false,
      hashes: []
    }
  ]
}

const singleFilePayload = { data: filePayload.data[0] }
void singleFilePayload

// Files used by the modpack manifests (v1 install and v2 update).
const MOD2_FILE = {
  id: 205,
  displayName: 'AppleSkin 2.0.0',
  fileName: 'appleskin-1.0.0.jar',
  fileLength: MOD2_BYTES.length,
  releaseType: 1,
  fileDate: '2026-02-01T00:00:00Z',
  gameVersions: ['26.3', 'Fabric'],
  isAvailable: true,
  hashes: [{ algo: 1, value: sha1(MOD2_BYTES) }]
}
const OLD_MOD_FILE = {
  id: 206,
  displayName: 'Old Mod 1.0.0',
  fileName: 'old-mod-1.0.jar',
  fileLength: OLD_MOD_BYTES.length,
  releaseType: 1,
  fileDate: '2026-01-02T00:00:00Z',
  gameVersions: ['26.3', 'Fabric'],
  isAvailable: true,
  hashes: [{ algo: 1, value: sha1(OLD_MOD_BYTES) }]
}

// Resource pack project 301.
const RP_PAYLOAD = projectData({
  id: 301,
  name: 'Fancy Pack',
  slug: 'fancy-pack',
  classId: 12,
  description: '<p>Resource pack</p>',
  links: { websiteUrl: 'https://www.curseforge.com/minecraft/texture-packs/fancy-pack' }
})
const RP_FILE = {
  id: 302,
  displayName: 'Fancy Pack 1.0',
  fileName: 'fancy-pack-1.0.zip',
  fileLength: RP_BYTES.length,
  releaseType: 1,
  fileDate: '2026-01-02T00:00:00Z',
  gameVersions: ['26.3'],
  isAvailable: true,
  hashes: [{ algo: 1, value: sha1(RP_BYTES) }]
}

// Shader project 401.
const SHADER_PAYLOAD = projectData({
  id: 401,
  name: 'Fancy Shader',
  slug: 'fancy-shader',
  classId: 6552,
  description: '<p>Shader</p>',
  links: { websiteUrl: 'https://www.curseforge.com/minecraft/shaders/fancy-shader' }
})
const SHADER_FILE = {
  id: 402,
  displayName: 'Fancy Shader 1.0',
  fileName: 'fancy-shader-1.0.zip',
  fileLength: SHADER_BYTES.length,
  releaseType: 1,
  fileDate: '2026-01-02T00:00:00Z',
  gameVersions: ['26.3'],
  isAvailable: true,
  hashes: [{ algo: 1, value: sha1(SHADER_BYTES) }]
}

// Modpack project 501 with a manifest zip.
function buildModpackZip(): Buffer {
  const zip = new AdmZip()
  zip.addFile(
    'manifest.json',
    Buffer.from(
      JSON.stringify({
        minecraft: {
          version: '26.3',
          modLoaders: [{ id: 'fabric-0.20.1', primary: true }]
        },
        manifestType: 'minecraftModpack',
        manifestVersion: 1,
        name: 'Fancy Pack',
        version: '1.0.0',
        author: 'Tester',
        overrides: 'overrides',
        files: [
          { projectID: 101, fileID: 202, required: true },
          { projectID: 301, fileID: 302, required: true },
          { projectID: 101, fileID: 206, required: true },
          { projectID: 999, fileID: 998, required: false }
        ]
      })
    )
  )
  zip.addFile('overrides/config/fancy.toml', Buffer.from('key = "value"'))
  zip.addFile('overrides/options.txt', Buffer.from('lang:en_us\n'))
  return zip.toBuffer()
}

// v2 of the pack: replaces appleskin (same file name, new bytes), adds a shader,
// drops old-mod and drops the resource pack (so user edits can be preserved).
function buildModpackZipV2(): Buffer {
  const zip = new AdmZip()
  zip.addFile(
    'manifest.json',
    Buffer.from(
      JSON.stringify({
        minecraft: {
          version: '26.3',
          modLoaders: [{ id: 'fabric-0.20.1', primary: true }]
        },
        manifestType: 'minecraftModpack',
        manifestVersion: 1,
        name: 'Fancy Pack',
        version: '2.0.0',
        author: 'Tester',
        overrides: 'overrides',
        files: [
          { projectID: 101, fileID: 205, required: true },
          { projectID: 401, fileID: 402, required: true }
        ]
      })
    )
  )
  zip.addFile('overrides/config/fancy.toml', Buffer.from('key = "v2"'))
  zip.addFile('overrides/config/extra.toml', Buffer.from('extra = true'))
  return zip.toBuffer()
}

const PACK_ZIP = buildModpackZip()
const PACK_SHA1 = sha1(PACK_ZIP)
const PACK_V2_ZIP = buildModpackZipV2()
const PACK_V2_SHA1 = sha1(PACK_V2_ZIP)

// v3 is an alpha build on a newer Minecraft version, only visible on the beta channel.
function buildModpackZipV3(): Buffer {
  const zip = new AdmZip()
  zip.addFile(
    'manifest.json',
    Buffer.from(
      JSON.stringify({
        minecraft: {
          version: '26.4',
          modLoaders: [{ id: 'fabric-0.20.1', primary: true }]
        },
        manifestType: 'minecraftModpack',
        manifestVersion: 1,
        name: 'Fancy Pack',
        version: '2.1.0-alpha.1',
        author: 'Tester',
        overrides: 'overrides',
        files: [
          { projectID: 101, fileID: 205, required: true },
          { projectID: 401, fileID: 402, required: true }
        ]
      })
    )
  )
  zip.addFile('overrides/config/fancy.toml', Buffer.from('key = "v3"'))
  zip.addFile('overrides/config/three.toml', Buffer.from('three = true'))
  return zip.toBuffer()
}

const PACK_V3_ZIP = buildModpackZipV3()
const PACK_V3_SHA1 = sha1(PACK_V3_ZIP)

const PACK_PROJECT = projectData({
  id: 501,
  name: 'Fancy Pack',
  slug: 'fancy-pack-modpack',
  classId: 4471,
  description: '<p>Modpack</p>'
})
const PACK_FILE = {
  id: 502,
  displayName: 'Fancy Pack 1.0.0',
  fileName: 'FancyPack-1.0.0.zip',
  fileLength: PACK_ZIP.length,
  releaseType: 1,
  fileDate: '2026-01-02T00:00:00Z',
  gameVersions: ['26.3'],
  isAvailable: true,
  hashes: [{ algo: 1, value: PACK_SHA1 }]
}
const PACK_FILE_V2 = {
  id: 503,
  displayName: '2.0.0 for 26.3',
  fileName: 'FancyPack-2.0.0.zip',
  fileLength: PACK_V2_ZIP.length,
  releaseType: 1,
  fileDate: '2026-02-01T00:00:00Z',
  gameVersions: ['26.3', 'Fabric'],
  isAvailable: true,
  hashes: [{ algo: 1, value: PACK_V2_SHA1 }]
}
const PACK_FILE_V3 = {
  id: 504,
  displayName: '2.1.0-alpha.1 for 26.4',
  fileName: 'FancyPack-2.1.0-alpha.zip',
  fileLength: PACK_V3_ZIP.length,
  releaseType: 3,
  fileDate: '2026-03-01T00:00:00Z',
  gameVersions: ['26.4', 'Fabric'],
  isAvailable: true,
  hashes: [{ algo: 1, value: PACK_V3_SHA1 }]
}

const EDGE_BYTES: Record<string, Buffer> = {
  'appleskin-1.0.0.jar': MOD_BYTES,
  'fancy-pack-1.0.zip': RP_BYTES,
  'fancy-shader-1.0.zip': SHADER_BYTES,
  'FancyPack-1.0.0.zip': PACK_ZIP,
  'FancyPack-2.0.0.zip': PACK_V2_ZIP,
  'FancyPack-2.1.0-alpha.zip': PACK_V3_ZIP,
  'old-mod-1.0.jar': OLD_MOD_BYTES
}

// v2 reuses the appleskin file name with different bytes; the /v2/ prefix lets
// the mock serve the newer content for that URL.
const EDGE_V2_BYTES: Record<string, Buffer> = {
  'appleskin-1.0.0.jar': MOD2_BYTES
}

const ALL_PROJECTS: Record<string, ReturnType<typeof projectData>> = {
  '101': projectPayload,
  '301': RP_PAYLOAD,
  '401': SHADER_PAYLOAD,
  '501': PACK_PROJECT
}

function json(payload: unknown, status = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { 'content-type': 'application/json' }
  })
}

function findFile(id: number): (typeof filePayload.data)[number] | null {
  return [
    ...filePayload.data,
    RP_FILE,
    SHADER_FILE,
    PACK_FILE,
    PACK_FILE_V2,
    PACK_FILE_V3,
    MOD2_FILE,
    OLD_MOD_FILE
  ].find((file) => file.id === id) ?? null
}

function mockFetch(
  seenUrls: string[],
  options: {
    emptyDownloadUrlFor?: number[]
    onRequest?: (url: URL) => void
  } = {}
): typeof fetch {
  return (async (input: string | URL | Request, init?: RequestInit) => {
    const url = new URL(String(input))
    seenUrls.push(url.toString())
    options.onRequest?.(url)
    const body =
      typeof init?.body === 'string' && init.body.length > 0
        ? (JSON.parse(init.body) as Record<string, unknown>)
        : null

    if (url.hostname === 'edge.forgecdn.net' || url.hostname === 'edge.test') {
      const isV2 = url.pathname.startsWith('/v2/')
      const name = decodeURIComponent(url.pathname.split('/').pop() ?? '')
      const bytes = (isV2 ? EDGE_V2_BYTES[name] : undefined) ?? EDGE_BYTES[name]
      return bytes ? new Response(bytes, { status: 200 }) : new Response('not found', { status: 404 })
    }
    if (url.pathname.endsWith('/mods/search')) {
      return json(searchPayload)
    }
    if (url.pathname.endsWith('/mods/files') && body) {
      const ids = (body.fileIds as number[]) ?? []
      return json({ data: ids.map((id) => findFile(id)).filter(Boolean) })
    }
    if (url.pathname.endsWith('/mods') && body) {
      const ids = (body.modIds as number[]) ?? []
      return json({
        data: ids
          .map((id) => ALL_PROJECTS[String(id)]?.data)
          .filter((entry) => Boolean(entry))
      })
    }
    const downloadUrlMatch = url.pathname.match(/\/mods\/(\d+)\/files\/(\d+)\/download-url$/)
    if (downloadUrlMatch) {
      const fileId = Number(downloadUrlMatch[2])
      const file = findFile(fileId)
      if (!file) return json({ data: '' })
      if (options.emptyDownloadUrlFor?.includes(fileId)) return json({ data: '' })
      const downloadUrl =
        fileId === 205
          ? 'https://edge.test/v2/appleskin-1.0.0.jar'
          : `https://edge.test/${file.fileName}`
      return json({ data: downloadUrl })
    }
    const singleFileMatch = url.pathname.match(/\/mods\/(\d+)\/files\/(\d+)$/)
    if (singleFileMatch) {
      const file = findFile(Number(singleFileMatch[2]))
      return file ? json({ data: file }) : new Response('not found', { status: 404 })
    }
    const filesMatch = url.pathname.match(/\/mods\/(\d+)\/files$/)
    if (filesMatch) {
      const projectId = Number(filesMatch[1])
      if (projectId === 101) return json(filePayload)
      if (projectId === 501) return json({ data: [PACK_FILE_V3, PACK_FILE_V2, PACK_FILE] })
      return json({ data: [] })
    }
    const projectMatch = url.pathname.match(/\/mods\/(\d+)$/)
    if (projectMatch) {
      const payload = ALL_PROJECTS[projectMatch[1]!]
      return payload ? json(payload) : new Response('not found', { status: 404 })
    }
    return new Response('not found', { status: 404 })
  }) as typeof fetch
}

async function setup(options: {
  emptyDownloadUrlFor?: number[]
} = {}): Promise<{
  root: string
  service: CurseForgeService
  settings: SettingsService
  instances: InstanceService
  content: InstanceContentService
  tracker: ModpackTrackerService
  instanceId: string
  seenUrls: string[]
}> {
  const root = await mkdtemp(path.join(process.cwd(), 'artifacts', 'unit-curseforge-'))
  temporaryDirectories.push(root)
  const settings = new SettingsService(path.join(root, 'settings.json'), 'en-US')
  const instances = new InstanceService(
    path.join(root, 'instances.json'),
    path.join(root, 'instances')
  )
  const content = new InstanceContentService(instances)
  const tracker = new ModpackTrackerService()
  const state = await instances.create({
    name: 'CF',
    versionId: '26.3',
    loader: 'fabric',
    loaderVersion: '0.20.1'
  })
  const seenUrls: string[] = []
  const service = new CurseForgeService(
    settings,
    instances,
    content,
    tracker,
    path.join(root, 'cache'),
    mockFetch(seenUrls, options)
  )
  return {
    root,
    service,
    settings,
    instances,
    content,
    tracker,
    instanceId: state.activeInstanceId!,
    seenUrls
  }
}

describe('CurseForge proxy service', () => {
  it('searches through the configured proxy and maps results', async () => {
    const { service, seenUrls } = await setup()
    const result = await service.search('apple', 'mod')

    expect(result.total).toBe(1)
    expect(result.projects[0]).toMatchObject({
      id: 101,
      name: 'AppleSkin',
      downloads: 12345,
      logoUrl: 'https://media.forgecdn.net/logo.png',
      authors: ['squeek502']
    })
    expect(seenUrls[0]).toContain('mod.mcimirror.top/curseforge/v1/mods/search')
    expect(seenUrls[0]).toContain('classId=6')
  })

  it('searches resource packs and shaders with their class ids', async () => {
    const { service, seenUrls } = await setup()
    const { curseForgeSearchSchema } = await import('../../src/shared/schemas')
    for (const projectType of ['mod', 'resourcepack', 'shader', 'modpack']) {
      expect(curseForgeSearchSchema.safeParse({ query: 'fancy', projectType }).success).toBe(true)
    }
    await service.search('fancy', 'resourcepack')
    await service.search('fancy', 'shader')
    await service.search('fancy', 'modpack')
    expect(seenUrls[0]).toContain('classId=12')
    expect(seenUrls[1]).toContain('classId=6552')
    expect(seenUrls[2]).toContain('classId=4471')
  })

  it('uses the proxy URL from settings', async () => {
    const { service, settings, seenUrls } = await setup()
    settings.update({ curseForgeProxyUrl: 'https://proxy.test/cf/' })
    await service.search('apple', 'mod')
    expect(seenUrls.at(-1)).toContain('proxy.test/cf/v1/mods/search')
  })

  it('maps project details, strips HTML and hides unavailable files', async () => {
    const { service } = await setup()
    const detail = await service.project(101)

    expect(detail.description).toBe('Shows food values & hunger.')
    expect(detail.files.map((file) => file.id)).toEqual([202, 203])
    expect(detail.files[0]?.sha1).toBe(SHA1)
    expect(detail.websiteUrl).toContain('curseforge.com')
    expect(detail.projectType).toBe('mod')
    expect(detail.classId).toBe(6)
  })

  it('detects resource pack and shader project types from the class id', async () => {
    const { service } = await setup()
    const pack = await service.project(301)
    const shader = await service.project(401)
    expect(pack.projectType).toBe('resourcepack')
    expect(shader.projectType).toBe('shader')
    expect(pack.websiteUrl).toContain('/texture-packs/')
  })

  it('downloads and installs a mod file into the instance', async () => {
    const { service, instances, instanceId } = await setup()
    const result = await service.install(instanceId, 101, 202)

    expect(result.installed).toBe(true)
    expect(result.fileName).toBe('appleskin-1.0.0.jar')
    expect(result.folder).toBe('mods')
    expect(result.content.mods.map((mod) => mod.fileName)).toContain('appleskin-1.0.0.jar')
    expect(
      await readFile(path.join(instances.getDirectory(instanceId), 'mods', 'appleskin-1.0.0.jar'))
    ).toEqual(MOD_BYTES)

    // Installing again is a no-op because the SHA-1 already matches.
    const again = await service.install(instanceId, 101, 202)
    expect(again.installed).toBe(false)
    expect(again.content.mods.filter((mod) => mod.fileName === 'appleskin-1.0.0.jar')).toHaveLength(
      1
    )
  })

  it('installs resource packs and shaders into their folders, using the CDN fallback URL', async () => {
    const { service, instances, content, instanceId } = await setup({ emptyDownloadUrlFor: [402] })

    const pack = await service.install(instanceId, 301, 302)
    expect(pack).toMatchObject({ fileName: 'fancy-pack-1.0.zip', folder: 'resourcepacks', installed: true })
    expect(
      await readFile(
        path.join(instances.getDirectory(instanceId), 'resourcepacks', 'fancy-pack-1.0.zip')
      )
    ).toEqual(RP_BYTES)
    expect(pack.content.resourcePacks.map((entry) => entry.fileName)).toContain('fancy-pack-1.0.zip')

    // The shader download-url endpoint returns an empty payload in this mock,
    // so the deterministic edge.forgecdn.net path must be used instead.
    const shader = await service.install(instanceId, 401, 402)
    expect(shader).toMatchObject({ fileName: 'fancy-shader-1.0.zip', folder: 'shaderpacks', installed: true })
    expect(
      await readFile(path.join(instances.getDirectory(instanceId), 'shaderpacks', 'fancy-shader-1.0.zip'))
    ).toEqual(SHADER_BYTES)
    expect((await content.getContent(instanceId)).shaderPacks[0]?.fileName).toBe('fancy-shader-1.0.zip')
  })

  it('rejects wrong file types for packs and modpacks', async () => {
    const { service, instanceId } = await setup()
    // A resource pack file cannot be installed as a mod (project 301 → class 12,
    // so calling install with a mod project id but a zip file is invalid).
    await expect(service.install(instanceId, 101, 302)).rejects.toMatchObject({
      code: 'VALIDATION'
    })
    await expect(service.install(instanceId, 501, 502)).rejects.toMatchObject({
      code: 'VALIDATION'
    })
  })

  it('installs a CurseForge modpack: manifest, files, overrides and tracker', async () => {
    const { service, instances, tracker, root } = await setup()
    const progress: Array<{
      phase: string
      completed: number
      total: number
      bytes: number
      totalBytes: number
      currentFile: string | null
    }> = []

    const result = await service.installModpack({ projectId: 501, fileId: 502 }, (event) => {
      progress.push({
        phase: event.phase,
        completed: event.completed,
        total: event.total,
        bytes: event.bytes,
        totalBytes: event.totalBytes,
        currentFile: event.currentFile
      })
    })

    expect(result.name).toBe('Fancy Pack')
    expect(result.files).toBe(3)
    expect(result.overrides).toBe(2)
    const instance = instances.getInstance(result.instanceId)
    expect(instance).toMatchObject({
      versionId: '26.3',
      loader: 'fabric',
      loaderVersion: '0.20.1'
    })

    const directory = instances.getDirectory(result.instanceId)
    expect(await readFile(path.join(directory, 'mods', 'appleskin-1.0.0.jar'))).toEqual(MOD_BYTES)
    expect(await readFile(path.join(directory, 'mods', 'old-mod-1.0.jar'))).toEqual(OLD_MOD_BYTES)
    expect(await readFile(path.join(directory, 'resourcepacks', 'fancy-pack-1.0.zip'))).toEqual(RP_BYTES)
    expect(await readFile(path.join(directory, 'config', 'fancy.toml'), 'utf8')).toBe('key = "value"')
    expect(await readFile(path.join(directory, 'options.txt'), 'utf8')).toBe('lang:en_us\n')
    // The optional manifest file is skipped.
    expect((await readdir(path.join(directory, 'mods'))).sort()).toEqual([
      'appleskin-1.0.0.jar',
      'old-mod-1.0.jar'
    ])

    const recorded = await tracker.read(directory)
    expect(recorded).toMatchObject({
      source: 'curseforge',
      projectId: '501',
      projectTitle: 'Fancy Pack',
      versionId: '502',
      versionNumber: '1.0.0',
      gameVersion: '26.3',
      loader: 'fabric',
      loaderVersion: '0.20.1'
    })
    expect(recorded?.files.map((file) => file.path).sort()).toEqual([
      'mods/appleskin-1.0.0.jar',
      'mods/old-mod-1.0.jar',
      'resourcepacks/fancy-pack-1.0.zip'
    ])

    const phases = progress.map((event) => event.phase)
    expect(phases).toContain('download-pack')
    expect(phases).toContain('create-instance')
    expect(phases).toContain('download-files')
    expect(phases).toContain('overrides')
    const fileEvents = progress.filter((event) => event.phase === 'download-files')
    const lastFileEvent = fileEvents[fileEvents.length - 1]
    expect(lastFileEvent?.completed).toBe(3)
    expect(lastFileEvent?.total).toBe(3)
    expect(lastFileEvent?.bytes).toBeGreaterThan(0)
    expect(lastFileEvent?.totalBytes).toBe(
      MOD_BYTES.length + RP_BYTES.length + OLD_MOD_BYTES.length
    )
    expect(fileEvents.some((event) => event.currentFile === 'appleskin-1.0.0.jar')).toBe(true)

    // The pack archive is cached for reuse.
    expect(await readFile(path.join(root, 'cache', 'modpacks', 'cf-502.zip'))).toEqual(PACK_ZIP)
  })

  it('normalises a Forge modpack loader id and rejects unsupported loaders', async () => {
    const zip = new AdmZip()
    zip.addFile(
      'manifest.json',
      Buffer.from(
        JSON.stringify({
          minecraft: {
            version: '26.3',
            modLoaders: [{ id: 'neoforge-26.3.0.113', primary: true }]
          },
          manifestType: 'minecraftModpack',
          manifestVersion: 1,
          name: 'Neo Pack',
          version: '2.0.0',
          files: []
        })
      )
    )
    const { readCurseForgeManifest } = await import('../../src/main/services/curseforge-manifest')
    expect(readCurseForgeManifest(zip)).toMatchObject({
      loader: 'neoforge',
      loaderVersion: '26.3.0.113',
      name: 'Neo Pack',
      version: '2.0.0'
    })

    const forgeZip = new AdmZip()
    forgeZip.addFile(
      'manifest.json',
      Buffer.from(
        JSON.stringify({
          minecraft: {
            version: '1.20.1',
            modLoaders: [{ id: 'forge-47.2.0', primary: true }]
          },
          manifestType: 'minecraftModpack',
          manifestVersion: 1,
          name: 'Forge Pack',
          version: '1.0.0',
          files: []
        })
      )
    )
    expect(readCurseForgeManifest(forgeZip)).toMatchObject({
      loader: 'forge',
      loaderVersion: '1.20.1-47.2.0'
    })

    const quiltZip = new AdmZip()
    quiltZip.addFile(
      'manifest.json',
      Buffer.from(
        JSON.stringify({
          minecraft: { version: '1.20.1', modLoaders: [{ id: 'quilt-0.26.0', primary: true }] },
          manifestType: 'minecraftModpack',
          manifestVersion: 1,
          name: 'Quilt Pack',
          version: '1.0.0',
          files: []
        })
      )
    )
    expect(() => readCurseForgeManifest(quiltZip)).toThrow(/Quilt/)
  })

  it('cancels an in-flight modpack install and removes the half-created instance', async () => {
    const root = await mkdtemp(path.join(process.cwd(), 'artifacts', 'unit-cf-cancel-'))
    temporaryDirectories.push(root)
    const settings = new SettingsService(path.join(root, 'settings.json'), 'en-US')
    const instances = new InstanceService(
      path.join(root, 'instances.json'),
      path.join(root, 'instances')
    )
    const content = new InstanceContentService(instances)
    const tracker = new ModpackTrackerService()
    const controller = new AbortController()
    let edgeRequests = 0
    const fetchImpl = mockFetch([], {
      onRequest: (url) => {
        if (url.hostname.includes('edge')) {
          edgeRequests += 1
          if (edgeRequests === 1) controller.abort()
        }
      }
    })
    const service = new CurseForgeService(
      settings,
      instances,
      content,
      tracker,
      path.join(root, 'cache'),
      fetchImpl
    )

    await expect(
      service.installModpack({ projectId: 501, fileId: 502 }, undefined, controller.signal)
    ).rejects.toMatchObject({ code: 'CANCELLED' })
    expect(instances.getState().instances).toHaveLength(0)
  })

  it('detects a CurseForge modpack update and applies it while preserving user edits', async () => {
    const { service, instances, tracker } = await setup()
    const installed = await service.installModpack({ projectId: 501, fileId: 502 })
    const directory = instances.getDirectory(installed.instanceId)

    // Before updating, the newest manifest file (v2, id 503) is reported.
    const before = await service.modpackStatus(installed.instanceId)
    expect(before).toMatchObject({
      tracked: true,
      source: 'curseforge',
      projectId: '501',
      projectTitle: 'Fancy Pack',
      currentVersionId: '502',
      currentVersionNumber: '1.0.0',
      latestVersionId: '503',
      latestVersionNumber: '2.0.0',
      latestGameVersion: '26.3',
      updateAvailable: true,
      checkFailed: false,
      gameVersionChanges: false
    })

    // A file the user edited is dropped by v2 and must survive; old-mod is
    // untouched and should be removed by the update.
    await writeFile(path.join(directory, 'resourcepacks', 'fancy-pack-1.0.zip'), 'user-edited-pack')

    const progress: Array<{
      phase: string
      completed: number
      total: number
      bytes: number
      currentFile: string | null
    }> = []
    const result = await service.updateModpack(installed.instanceId, (event) => {
      progress.push({
        phase: event.phase,
        completed: event.completed,
        total: event.total,
        bytes: event.bytes,
        currentFile: event.currentFile
      })
    })

    expect(result).toMatchObject({
      updated: true,
      versionNumber: '2.0.0',
      added: 1, // shader
      replaced: 1, // appleskin (same name, new bytes)
      removed: 1, // old-mod
      preserved: 1, // fancy-pack edited by the user
      skipped: 0
    })

    expect(await readFile(path.join(directory, 'mods', 'appleskin-1.0.0.jar'))).toEqual(MOD2_BYTES)
    await expect(readFile(path.join(directory, 'mods', 'old-mod-1.0.jar'))).rejects.toThrow()
    expect(
      await readFile(path.join(directory, 'resourcepacks', 'fancy-pack-1.0.zip'), 'utf8')
    ).toBe('user-edited-pack')
    expect(
      await readFile(path.join(directory, 'shaderpacks', 'fancy-shader-1.0.zip'))
    ).toEqual(SHADER_BYTES)
    expect(await readFile(path.join(directory, 'config', 'fancy.toml'), 'utf8')).toBe('key = "v2"')
    expect(await readFile(path.join(directory, 'config', 'extra.toml'), 'utf8')).toBe('extra = true')

    const recorded = await tracker.read(directory)
    expect(recorded).toMatchObject({
      source: 'curseforge',
      projectId: '501',
      versionId: '503',
      versionNumber: '2.0.0'
    })
    expect(recorded?.files.map((file) => file.path).sort()).toEqual([
      'mods/appleskin-1.0.0.jar',
      'shaderpacks/fancy-shader-1.0.zip'
    ])

    const updateEvents = progress.filter((event) => event.phase === 'update-files')
    expect(updateEvents.length).toBeGreaterThan(0)
    const lastUpdate = updateEvents[updateEvents.length - 1]
    expect(lastUpdate?.completed).toBe(2)
    expect(lastUpdate?.total).toBe(2)
    expect(lastUpdate?.bytes).toBeGreaterThan(0)
    expect(updateEvents.some((event) => event.currentFile === 'appleskin-1.0.0.jar')).toBe(true)

    const after = await service.modpackStatus(installed.instanceId)
    expect(after).toMatchObject({
      updateAvailable: false,
      currentVersionId: '503',
      currentVersionNumber: '2.0.0'
    })
    const again = await service.updateModpack(installed.instanceId)
    expect(again.updated).toBe(false)
  })

  it('honours the update channel for CurseForge modpacks and never downgrades', async () => {
    const { service, settings, instances, tracker } = await setup()
    const installed = await service.installModpack({ projectId: 501, fileId: 502 })

    // Default release channel: the alpha build (504) is skipped; 2.0.0 (503) is next.
    expect(settings.get().modpackUpdateChannel).toBe('release')
    let status = await service.modpackStatus(installed.instanceId)
    expect(status).toMatchObject({
      latestVersionId: '503',
      latestVersionNumber: '2.0.0',
      updateAvailable: true
    })

    // Beta channel includes alpha builds and reports the Minecraft jump.
    settings.update({ modpackUpdateChannel: 'beta' })
    status = await service.modpackStatus(installed.instanceId)
    expect(status).toMatchObject({
      latestVersionId: '504',
      latestVersionNumber: '2.1.0-alpha.1',
      latestGameVersion: '26.4',
      updateAvailable: true,
      gameVersionChanges: true
    })

    const result = await service.updateModpack(installed.instanceId)
    expect(result).toMatchObject({ updated: true, versionNumber: '2.1.0-alpha.1' })
    const instance = instances.getInstance(installed.instanceId)
    expect(instance.versionId).toBe('26.4')
    const directory = instances.getDirectory(installed.instanceId)
    expect(await readFile(path.join(directory, 'config', 'fancy.toml'), 'utf8')).toBe('key = "v3"')
    expect(await readFile(path.join(directory, 'config', 'three.toml'), 'utf8')).toBe('three = true')
    const recorded = await tracker.read(directory)
    expect(recorded).toMatchObject({
      versionId: '504',
      versionNumber: '2.1.0-alpha.1',
      versionDate: '2026-03-01T00:00:00Z'
    })

    // Back on release: the latest release predates the installed alpha, so no downgrade.
    settings.update({ modpackUpdateChannel: 'release' })
    status = await service.modpackStatus(installed.instanceId)
    expect(status).toMatchObject({
      updateAvailable: false,
      currentVersionId: '504',
      latestVersionId: '503'
    })
    expect((await service.updateModpack(installed.instanceId)).updated).toBe(false)
  })

  it('cancels an in-flight CurseForge modpack update without touching the installed pack', async () => {
    const root = await mkdtemp(path.join(process.cwd(), 'artifacts', 'unit-cf-update-cancel-'))
    temporaryDirectories.push(root)
    const settings = new SettingsService(path.join(root, 'settings.json'), 'en-US')
    const instances = new InstanceService(
      path.join(root, 'instances.json'),
      path.join(root, 'instances')
    )
    const content = new InstanceContentService(instances)
    const tracker = new ModpackTrackerService()
    const controller = new AbortController()
    let armed = false
    let edgeRequests = 0
    const fetchImpl = mockFetch([], {
      onRequest: (url) => {
        if (!armed || !url.hostname.includes('edge')) return
        edgeRequests += 1
        if (edgeRequests === 1) controller.abort()
      }
    })
    const service = new CurseForgeService(
      settings,
      instances,
      content,
      tracker,
      path.join(root, 'cache'),
      fetchImpl
    )

    const installed = await service.installModpack({ projectId: 501, fileId: 502 })
    const directory = instances.getDirectory(installed.instanceId)
    armed = true

    await expect(
      service.updateModpack(installed.instanceId, undefined, controller.signal)
    ).rejects.toMatchObject({ code: 'CANCELLED' })

    // Old pack intact: tracker, files and no temporary replacements left behind.
    const recorded = await tracker.read(directory)
    expect(recorded?.versionId).toBe('502')
    expect(await readFile(path.join(directory, 'mods', 'appleskin-1.0.0.jar'))).toEqual(MOD_BYTES)
    expect(await readFile(path.join(directory, 'mods', 'old-mod-1.0.jar'))).toEqual(OLD_MOD_BYTES)
    const leftovers = (await readdir(directory, { recursive: true })).filter((name) =>
      String(name).includes('.glastra-update')
    )
    expect(leftovers).toEqual([])
    expect(instances.getState().instances).toHaveLength(1)
  })

  it('reports checkFailed when the CurseForge proxy cannot be reached', async () => {
    const { instances, tracker, root, settings } = await setup()
    const state = await instances.create({
      name: 'Broken Proxy',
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
    const failingFetch = (async () => new Response('upstream down', { status: 503 })) as typeof fetch
    const service = new CurseForgeService(
      settings,
      instances,
      new InstanceContentService(instances),
      tracker,
      path.join(root, 'cache-failing'),
      failingFetch
    )
    const status = await service.modpackStatus(instanceId)
    expect(status).toMatchObject({
      tracked: true,
      source: 'curseforge',
      checkFailed: true,
      updateAvailable: false,
      currentVersionNumber: '1.0.0'
    })
  })
})
