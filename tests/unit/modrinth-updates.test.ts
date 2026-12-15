import { createHash } from 'node:crypto'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { InstanceService } from '../../src/main/services/instances'
import { InstanceContentService } from '../../src/main/services/instance-content'
import { ModrinthService } from '../../src/main/services/modrinth'
import { ModpackTrackerService } from '../../src/main/services/modpack-tracker'

const temporaryDirectories: string[] = []

afterEach(async () => {
  await Promise.all(
    temporaryDirectories.splice(0).map((directory) => rm(directory, { recursive: true, force: true }))
  )
})

function sha1(content: Buffer): string {
  return createHash('sha1').update(content).digest('hex')
}

function json(value: unknown, status = 200): Response {
  return new Response(JSON.stringify(value), {
    status,
    headers: { 'content-type': 'application/json' }
  })
}

const OLD_BYTES = Buffer.from('old-mod-bytes')
const NEW_BYTES = Buffer.from('new-mod-bytes')

async function setup(): Promise<{
  root: string
  instances: InstanceService
  content: InstanceContentService
  instanceId: string
  modsDir: string
}> {
  const root = await mkdtemp(path.join(process.cwd(), 'artifacts', 'unit-updates-'))
  temporaryDirectories.push(root)
  const instances = new InstanceService(
    path.join(root, 'instances.json'),
    path.join(root, 'instances')
  )
  const content = new InstanceContentService(instances)
  await instances.create({
    name: 'Updates',
    versionId: '26.3',
    loader: 'fabric',
    loaderVersion: '0.20.1'
  })
  const instanceId = instances.getState().instances[0]!.id
  return { root, instances, content, instanceId, modsDir: content.folderPath(instanceId, 'mods') }
}

function updateFetch(): typeof fetch {
  return (async (input: string | URL | Request) => {
    const url = new URL(String(input))
    if (url.hostname === 'cdn.test') {
      if (url.pathname.includes('new')) return new Response(NEW_BYTES, { status: 200 })
      return new Response(OLD_BYTES, { status: 200 })
    }
    if (url.pathname === `/v2/version_file/${sha1(OLD_BYTES)}`) {
      return json({
        id: 'sodium-v1',
        project_id: 'sodium',
        name: 'Sodium 1.0',
        version_number: '1.0.0',
        game_versions: ['26.3'],
        loaders: ['fabric'],
        date_published: '2026-01-01T00:00:00Z',
        downloads: 5,
        files: [
          {
            url: 'https://cdn.test/old-sodium.jar',
            filename: 'sodium-1.0.0.jar',
            size: OLD_BYTES.length,
            primary: true,
            hashes: { sha1: sha1(OLD_BYTES) }
          }
        ],
        dependencies: []
      })
    }
    if (url.pathname === '/v2/project/sodium') {
      return json({
        id: 'sodium',
        slug: 'sodium',
        title: 'Sodium',
        description: 'Renderer',
        project_type: 'mod',
        game_versions: ['26.3'],
        loaders: ['fabric'],
        downloads: 100,
        followers: 10,
        categories: ['fabric']
      })
    }
    if (url.pathname === '/v2/project/sodium/version') {
      return json([
        {
          id: 'sodium-v2',
          project_id: 'sodium',
          name: 'Sodium 2.0',
          version_number: '2.0.0',
          game_versions: ['26.3'],
          loaders: ['fabric'],
          date_published: '2026-02-01T00:00:00Z',
          downloads: 20,
          files: [
            {
              url: 'https://cdn.test/new-sodium.jar',
              filename: 'sodium-2.0.0.jar',
              size: NEW_BYTES.length,
              primary: true,
              hashes: { sha1: sha1(NEW_BYTES) }
            }
          ],
          dependencies: []
        },
        {
          id: 'sodium-v1',
          project_id: 'sodium',
          name: 'Sodium 1.0',
          version_number: '1.0.0',
          game_versions: ['26.3'],
          loaders: ['fabric'],
          date_published: '2026-01-01T00:00:00Z',
          downloads: 5,
          files: [],
          dependencies: []
        }
      ])
    }
    return json({ error: 'not_found' }, 404)
  }) as typeof fetch
}

describe('Modrinth update checks', () => {
  it('finds a newer compatible version and reports untracked files', async () => {
    const { instances, content, instanceId, modsDir, root } = await setup()
    await writeFile(path.join(modsDir, 'sodium-1.0.0.jar'), OLD_BYTES)
    await writeFile(path.join(modsDir, 'local-only.jar'), Buffer.from('local bytes'))

    const modrinth = new ModrinthService(instances, content, path.join(root, 'cache'), new ModpackTrackerService(), updateFetch())
    const result = await modrinth.checkUpdates(instanceId)

    expect(result.checked).toBe(1)
    expect(result.untracked).toBe(1)
    expect(result.updates).toHaveLength(1)
    expect(result.updates[0]).toMatchObject({
      projectId: 'sodium',
      title: 'Sodium',
      latestVersionId: 'sodium-v2',
      latestVersionNumber: '2.0.0',
      latestFileName: 'sodium-2.0.0.jar',
      currentFileName: 'sodium-1.0.0.jar'
    })
  })

  it('applies an update, removes the old jar and keeps the new one', async () => {
    const { instances, content, instanceId, modsDir, root } = await setup()
    await writeFile(path.join(modsDir, 'sodium-1.0.0.jar'), OLD_BYTES)

    const modrinth = new ModrinthService(instances, content, path.join(root, 'cache'), new ModpackTrackerService(), updateFetch())
    const updated = await modrinth.applyUpdates(instanceId, ['sodium'])

    expect(updated.mods.map((mod) => mod.fileName)).toEqual(['sodium-2.0.0.jar'])
    expect(await readFile(path.join(modsDir, 'sodium-2.0.0.jar'))).toEqual(NEW_BYTES)
    await expect(readFile(path.join(modsDir, 'sodium-1.0.0.jar'))).rejects.toThrow()
  })

  it('scopes the check to the requested folders', async () => {
    const { instances, content, instanceId, modsDir, root } = await setup()
    await writeFile(path.join(modsDir, 'sodium-1.0.0.jar'), OLD_BYTES)
    const packsDir = content.folderPath(instanceId, 'resourcepacks')
    await (await import('node:fs/promises')).mkdir(packsDir, { recursive: true })
    await writeFile(path.join(packsDir, 'local-pack.zip'), Buffer.from('pack bytes'))

    const service = new ModrinthService(instances, content, path.join(root, 'cache'), new ModpackTrackerService(), updateFetch())

    const modsOnly = await service.checkUpdates(instanceId, ['mods'])
    expect(modsOnly.checked).toBe(1)
    expect(modsOnly.untracked).toBe(0)

    const packsOnly = await service.checkUpdates(instanceId, ['resourcepacks'])
    expect(packsOnly.checked).toBe(0)
    expect(packsOnly.untracked).toBe(1)
    expect(packsOnly.updates).toHaveLength(0)
  })

  it('returns an empty list when every mod is current', async () => {
    const { instances, content, instanceId, modsDir, root } = await setup()
    const modrinth = new ModrinthService(instances, content, path.join(root, 'cache'), new ModpackTrackerService(), updateFetch())
    const fetchCurrent = (async (input: string | URL | Request) => {
      const url = new URL(String(input))
      if (url.pathname.startsWith('/v2/version_file/')) {
        return json({
          id: 'sodium-v2',
          project_id: 'sodium',
          name: 'Sodium 2.0',
          version_number: '2.0.0',
          game_versions: ['26.3'],
          loaders: ['fabric'],
          files: [],
          dependencies: []
        })
      }
      if (url.pathname.startsWith('/v2/project/')) return updateFetch()(input as string)
      return json({
        id: 'sodium-v2',
        project_id: 'sodium',
        name: 'Sodium 2.0',
        version_number: '2.0.0',
        game_versions: ['26.3'],
        loaders: ['fabric'],
        date_published: '2026-02-01T00:00:00Z',
        downloads: 1,
        files: [],
        dependencies: []
      })
    }) as typeof fetch

    const service = new ModrinthService(
      instances,
      content,
      path.join(root, 'cache'),
      new ModpackTrackerService(),
      fetchCurrent
    )
    await writeFile(path.join(modsDir, 'sodium-2.0.0.jar'), NEW_BYTES)
    const result = await service.checkUpdates(instanceId)
    expect(result.updates).toHaveLength(0)
    expect(modrinth).toBeTruthy()
  })
})