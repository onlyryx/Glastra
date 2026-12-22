import { createHash } from 'node:crypto'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import path from 'node:path'
import AdmZip from 'adm-zip'
import { afterEach, describe, expect, it } from 'vitest'
import { InstanceService } from '../../src/main/services/instances'
import { InstanceContentService } from '../../src/main/services/instance-content'
import { ModrinthService } from '../../src/main/services/modrinth'
import { ModpackTrackerService } from '../../src/main/services/modpack-tracker'
import { readMrpackIndex } from '../../src/main/services/mrpack'

const temporaryDirectories: string[] = []

afterEach(async () => {
  await Promise.all(
    temporaryDirectories.splice(0).map((directory) => rm(directory, { recursive: true, force: true }))
  )
})

function sha1(data: Buffer): string {
  return createHash('sha1').update(data).digest('hex')
}

function buildMrpack(modBytes: Buffer): Buffer {
  const zip = new AdmZip()
  zip.addFile(
    'modrinth.index.json',
    Buffer.from(
      JSON.stringify({
        formatVersion: 1,
        game: 'minecraft',
        versionId: '1.0.0',
        name: 'Test Pack',
        summary: 'A pack',
        files: [
          {
            path: 'mods/example.jar',
            hashes: { sha1: sha1(modBytes), sha512: 'a'.repeat(128) },
            downloads: ['https://cdn.test/example.jar'],
            fileSize: modBytes.length
          },
          {
            path: 'mods/server-only.jar',
            hashes: { sha1: sha1(modBytes) },
            downloads: ['https://cdn.test/example.jar'],
            fileSize: modBytes.length,
            env: { client: 'unsupported', server: 'required' }
          }
        ],
        dependencies: { minecraft: '26.3', 'fabric-loader': '0.16.0' }
      })
    )
  )
  zip.addFile('overrides/config/pack.txt', Buffer.from('pack-config'))
  zip.addFile('server-overrides/config/server.txt', Buffer.from('server-only'))
  return zip.toBuffer()
}

describe('mrpack parsing', () => {
  it('reads dependencies and skips client-unsupported files', () => {
    const zip = new AdmZip(buildMrpack(Buffer.from('jar-bytes')))
    const index = readMrpackIndex(zip)

    expect(index.gameVersion).toBe('26.3')
    expect(index.loader).toBe('fabric')
    expect(index.loaderVersion).toBe('0.16.0')
    expect(index.files.map((file) => file.path)).toEqual(['mods/example.jar'])
  })

  it('rejects unsafe file paths', () => {
    const zip = new AdmZip()
    zip.addFile(
      'modrinth.index.json',
      Buffer.from(
        JSON.stringify({
          formatVersion: 1,
          name: 'Bad',
          files: [
            {
              path: '../evil.jar',
              hashes: { sha1: 'a'.repeat(40) },
              downloads: ['https://cdn.test/evil.jar']
            }
          ],
          dependencies: { minecraft: '26.3', 'fabric-loader': '0.16.0' }
        })
      )
    )
    expect(() => readMrpackIndex(zip)).toThrow()
  })
})

describe('modpack install', () => {
  it('creates an instance, downloads files and applies client overrides', async () => {
    const root = await mkdtemp(path.join(process.cwd(), 'artifacts', 'unit-modpack-'))
    temporaryDirectories.push(root)

    const instances = new InstanceService(
      path.join(root, 'instances.json'),
      path.join(root, 'instances')
    )
    const content = new InstanceContentService(instances)

    const modBytes = Buffer.from('jar-bytes')
    const mrpack = buildMrpack(modBytes)

    const fetchImpl = (async (input: string | URL | Request) => {
      const url = String(input instanceof Request ? input.url : input)
      if (url.startsWith('https://api.modrinth.com/v2/project/pack/version')) {
        return new Response(
          JSON.stringify([
            {
              id: 'ver1',
              project_id: 'pack',
              name: 'Test Pack 1.0',
              version_number: '1.0.0',
              game_versions: ['26.3'],
              loaders: ['fabric'],
              date_published: '2026-01-01T00:00:00Z',
              downloads: 10,
              files: [
                {
                  url: 'https://cdn.test/pack.mrpack',
                  filename: 'pack.mrpack',
                  size: mrpack.length,
                  primary: true,
                  hashes: { sha1: sha1(mrpack) }
                }
              ],
              dependencies: []
            }
          ]),
          { status: 200, headers: { 'content-type': 'application/json' } }
        )
      }
      if (url.startsWith('https://api.modrinth.com/v2/project/pack')) {
        return new Response(
          JSON.stringify({
            id: 'pack',
            slug: 'pack',
            title: 'Test Pack',
            description: 'A pack',
            project_type: 'modpack',
            game_versions: ['26.3'],
            loaders: ['fabric'],
            downloads: 100,
            followers: 1,
            categories: []
          }),
          { status: 200, headers: { 'content-type': 'application/json' } }
        )
      }
      if (url === 'https://cdn.test/pack.mrpack') {
        return new Response(mrpack, { status: 200 })
      }
      if (url === 'https://cdn.test/example.jar') {
        return new Response(modBytes, { status: 200 })
      }
      return new Response('not found', { status: 404 })
    }) as typeof fetch

    const modrinth = new ModrinthService(
      instances,
      content,
      path.join(root, 'cache'),
      new ModpackTrackerService(),
      fetchImpl
    )
    const phases: string[] = []
    let lastFileProgress = {
      completed: 0,
      total: 0,
      bytes: 0,
      totalBytes: 0,
      currentFile: null as string | null
    }
    const result = await modrinth.installModpack({ projectId: 'pack' }, (progress) => {
      if (phases[phases.length - 1] !== progress.phase) phases.push(progress.phase)
      if (progress.phase !== 'download-files') return
      lastFileProgress = {
        completed: progress.completed,
        total: progress.total,
        bytes: progress.bytes,
        totalBytes: progress.totalBytes,
        currentFile: progress.currentFile
      }
    })

    expect(phases).toEqual([
      'download-pack',
      'create-instance',
      'download-files',
      'overrides'
    ])
    // The final file-phase event carries per-file and byte detail.
    expect(lastFileProgress.completed).toBe(1)
    expect(lastFileProgress.total).toBe(1)
    expect(lastFileProgress.totalBytes).toBe(modBytes.length)
    expect(lastFileProgress.bytes).toBe(modBytes.length)
    expect(lastFileProgress.currentFile).toBe('example.jar')

    expect(result.name).toBe('Test Pack')
    expect(result.files).toBe(1)
    expect(result.overrides).toBe(1)

    const instance = instances.getInstance(result.instanceId)
    expect(instance.versionId).toBe('26.3')
    expect(instance.loader).toBe('fabric')
    expect(instance.loaderVersion).toBe('0.16.0')

    const directory = instances.getDirectory(result.instanceId)
    expect(await readFile(path.join(directory, 'mods', 'example.jar'), 'utf8')).toBe('jar-bytes')
    expect(await readFile(path.join(directory, 'config', 'pack.txt'), 'utf8')).toBe('pack-config')
    await expect(readFile(path.join(directory, 'mods', 'server-only.jar'))).rejects.toThrow()
    await expect(readFile(path.join(directory, 'config', 'server.txt'))).rejects.toThrow()
  })

  it('installs a local .mrpack archive and records a local tracker', async () => {
    const root = await mkdtemp(path.join(process.cwd(), 'artifacts', 'unit-mrpack-local-'))
    temporaryDirectories.push(root)
    const instances = new InstanceService(
      path.join(root, 'instances.json'),
      path.join(root, 'instances')
    )
    const content = new InstanceContentService(instances)
    const modBytes = Buffer.from('local-jar-bytes')
    const archivePath = path.join(root, 'pack.mrpack')
    await writeFile(archivePath, buildMrpack(modBytes))

    const fetchImpl = (async (input: string | URL | Request) => {
      const url = String(input instanceof Request ? input.url : input)
      if (url === 'https://cdn.test/example.jar') return new Response(modBytes, { status: 200 })
      return new Response('not found', { status: 404 })
    }) as typeof fetch

    const trackerService = new ModpackTrackerService()
    const modrinth = new ModrinthService(
      instances,
      content,
      path.join(root, 'cache'),
      trackerService,
      fetchImpl
    )
    const phases: string[] = []
    const result = await modrinth.installLocalMrpack(archivePath, '本地包', (progress) => {
      if (phases[phases.length - 1] !== progress.phase) phases.push(progress.phase)
    })

    expect(phases).toEqual(['create-instance', 'download-files', 'overrides'])
    expect(result.name).toBe('本地包')
    expect(result.files).toBe(1)
    expect(result.overrides).toBe(1)
    const directory = instances.getDirectory(result.instanceId)
    expect(await readFile(path.join(directory, 'mods', 'example.jar'), 'utf8')).toBe(
      'local-jar-bytes'
    )
    expect(await readFile(path.join(directory, 'config', 'pack.txt'), 'utf8')).toBe('pack-config')
    const tracker = await trackerService.read(directory)
    expect(tracker).toMatchObject({
      source: 'local',
      projectTitle: 'Test Pack',
      versionId: '1.0.0',
      versionNumber: '1.0.0'
    })
  })
})
