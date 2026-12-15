import { createHash } from 'node:crypto'
import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import path from 'node:path'
import AdmZip from 'adm-zip'
import { afterEach, describe, expect, it } from 'vitest'
import { InstanceService } from '../../src/main/services/instances'
import { InstanceContentService } from '../../src/main/services/instance-content'
import { ModrinthService } from '../../src/main/services/modrinth'
import { ModpackTrackerService } from '../../src/main/services/modpack-tracker'

const temporaryDirectories: string[] = []
const rootBytes = Buffer.from('root mod bytes')
const depBytes = Buffer.from('dependency bytes')

function sha1(content: Buffer): string {
  return createHash('sha1').update(content).digest('hex')
}

function json(value: unknown): Response {
  return new Response(JSON.stringify(value), {
    status: 200,
    headers: { 'content-type': 'application/json' }
  })
}

afterEach(async () => {
  await Promise.all(
    temporaryDirectories.splice(0).map((directory) => rm(directory, { recursive: true, force: true }))
  )
})

describe('ModrinthService', () => {
  it('installs a mod and its required dependency with hash verification', async () => {
    const root = await mkdtemp(path.join(process.cwd(), 'artifacts', 'unit-modrinth-'))
    temporaryDirectories.push(root)
    const instances = new InstanceService(
      path.join(root, 'instances.json'),
      path.join(root, 'instances')
    )
    const content = new InstanceContentService(instances)
    await instances.create({
      name: 'Modrinth Test',
      versionId: '26.3',
      loader: 'fabric',
      loaderVersion: '0.20.1'
    })
    const instanceId = instances.getState().instances[0]!.id

    const fetchImpl = (async (input: string | URL | Request) => {
      const url = new URL(String(input))
      if (url.hostname === 'cdn.test') {
        const bytes = url.pathname.includes('dep') ? depBytes : rootBytes
        return new Response(bytes, { status: 200 })
      }

      const response = {
        '/v2/project/root': {
          id: 'root',
          slug: 'root',
          title: 'Root Mod',
          description: 'Root',
          body: '',
          project_type: 'mod',
          game_versions: ['26.3'],
          loaders: ['fabric'],
          downloads: 10,
          followers: 1,
          categories: ['fabric']
        },
        '/v2/project/root/version': [
          {
            id: 'root-v1',
            project_id: 'root',
            name: 'Root 1',
            version_number: '1.0.0',
            game_versions: ['26.3'],
            loaders: ['fabric'],
            date_published: '2026-01-01T00:00:00Z',
            downloads: 10,
            files: [
              {
                url: 'https://cdn.test/root.jar',
                filename: 'root.jar',
                size: rootBytes.length,
                primary: true,
                hashes: { sha1: sha1(rootBytes) }
              }
            ],
            dependencies: [
              { project_id: 'dep', version_id: null, file_name: null, dependency_type: 'required' }
            ]
          }
        ],
        '/v2/project/dep': {
          id: 'dep',
          slug: 'dep',
          title: 'Dep Mod',
          description: 'Dep',
          body: '',
          project_type: 'mod',
          game_versions: ['26.3'],
          loaders: ['fabric'],
          downloads: 5,
          followers: 1,
          categories: []
        },
        '/v2/project/dep/version': [
          {
            id: 'dep-v1',
            project_id: 'dep',
            name: 'Dep 1',
            version_number: '2.0.0',
            game_versions: ['26.3'],
            loaders: ['fabric'],
            date_published: '2026-01-01T00:00:00Z',
            downloads: 5,
            files: [
              {
                url: 'https://cdn.test/dep.jar',
                filename: 'dep.jar',
                size: depBytes.length,
                primary: true,
                hashes: { sha1: sha1(depBytes) }
              }
            ],
            dependencies: []
          }
        ]
      } as Record<string, unknown>

      const value = response[url.pathname]
      if (value === undefined) return new Response('not found', { status: 404 })
      return json(value)
    }) as typeof fetch

    const modrinth = new ModrinthService(instances, content, path.join(instances.getDirectory(instanceId), '..', 'cache'), new ModpackTrackerService(), fetchImpl)
    const result = await modrinth.install({
      instanceId,
      projectId: 'root'
    })

    expect(result.installed.map((entry) => entry.fileName).sort()).toEqual([
      'dep.jar',
      'root.jar'
    ])
    expect(result.content.mods).toHaveLength(2)
    expect(await readFile(path.join(instances.getDirectory(instanceId), 'mods', 'root.jar'))).toEqual(
      rootBytes
    )
    expect(
      await readFile(path.join(instances.getDirectory(instanceId), 'mods', 'dep.jar'))
    ).toEqual(depBytes)

    const second = await modrinth.install({ instanceId, projectId: 'root' })
    expect(second.installed).toHaveLength(0)
    expect(second.skipped.length).toBeGreaterThan(0)
    expect(second.alreadyInstalled).toBe(true)
  })

  it('switches a mod version in place, records provenance and reports already-installed cleanly', async () => {
    const root = await mkdtemp(path.join(process.cwd(), 'artifacts', 'unit-modrinth-'))
    temporaryDirectories.push(root)
    const instances = new InstanceService(path.join(root, 'instances.json'), path.join(root, 'instances'))
    const content = new InstanceContentService(instances)
    await instances.create({
      name: 'Version Switch',
      versionId: '26.3',
      loader: 'fabric',
      loaderVersion: '0.20.1'
    })
    const instanceId = instances.getState().instances[0]!.id
    const modsDir = path.join(instances.getDirectory(instanceId), 'mods')

    const files = new Map<string, Buffer>([
      ['/demo-1.jar', Buffer.from('demo one')],
      ['/demo-2.jar', Buffer.from('demo two')],
      ['/lib-1.jar', Buffer.from('library one')]
    ])
    const version = (
      id: string,
      projectId: string,
      versionNumber: string,
      file: string,
      dependencies: unknown[] = []
    ) => {
      const bytes = files.get(`/${file}`)!
      return {
        id,
        project_id: projectId,
        name: `${projectId} ${versionNumber}`,
        version_number: versionNumber,
        game_versions: ['26.3'],
        loaders: ['fabric'],
        date_published: '2026-01-01T00:00:00Z',
        downloads: 1,
        files: [
          {
            url: `https://cdn.test/${file}`,
            filename: file,
            size: bytes.length,
            primary: true,
            hashes: { sha1: sha1(bytes) }
          }
        ],
        dependencies
      }
    }
    const demoV1 = version('demo-v1', 'demo', '1.0.0', 'demo-1.jar', [
      { project_id: 'lib', version_id: null, file_name: null, dependency_type: 'required' }
    ])
    const demoV2 = version('demo-v2', 'demo', '2.0.0', 'demo-2.jar', [
      { project_id: 'lib', version_id: null, file_name: null, dependency_type: 'required' }
    ])
    const libV1 = version('lib-v1', 'lib', '1.0.0', 'lib-1.jar')
    const project = (id: string, title: string) => ({
      id,
      slug: id,
      title,
      description: title,
      body: '',
      project_type: 'mod',
      game_versions: ['26.3'],
      loaders: ['fabric'],
      downloads: 1,
      followers: 1,
      categories: ['fabric']
    })
    const fetchImpl = (async (input: string | URL | Request) => {
      const url = new URL(String(input))
      if (url.hostname === 'cdn.test') {
        return new Response(files.get(url.pathname) ?? Buffer.alloc(0), { status: 200 })
      }
      const routes: Record<string, unknown> = {
        '/v2/project/demo': project('demo', 'Demo Mod'),
        '/v2/project/lib': project('lib', 'Demo Library'),
        '/v2/project/demo/version': [demoV2, demoV1],
        '/v2/project/lib/version': [libV1],
        '/v2/version/demo-v1': demoV1,
        '/v2/version/demo-v2': demoV2,
        '/v2/version/lib-v1': libV1
      }
      const value = routes[url.pathname]
      return value === undefined ? new Response('not found', { status: 404 }) : json(value)
    }) as typeof fetch

    const modrinth = new ModrinthService(
      instances,
      content,
      path.join(root, 'cache'),
      new ModpackTrackerService(),
      fetchImpl
    )

    const first = await modrinth.install({ instanceId, projectId: 'demo', versionId: 'demo-v1' })
    expect(first.alreadyInstalled).toBe(false)
    expect(first.installed.map((item) => item.fileName).sort()).toEqual(['demo-1.jar', 'lib-1.jar'])
    expect(first.skipped).toHaveLength(0)

    const repeat = await modrinth.install({ instanceId, projectId: 'demo', versionId: 'demo-v1' })
    expect(repeat.alreadyInstalled).toBe(true)
    expect(repeat.installed).toHaveLength(0)

    const switched = await modrinth.install({ instanceId, projectId: 'demo', versionId: 'demo-v2' })
    expect(switched.alreadyInstalled).toBe(false)
    expect(switched.installed.map((item) => item.fileName)).toEqual(['demo-2.jar'])
    // The already-installed dependency is skipped internally but must not
    // prevent the success toast in the UI.
    expect(switched.skipped.map((item) => item.title)).toEqual(['Demo Library'])
    expect(await readdir(modsDir).then((names) => names.sort())).toEqual(['demo-2.jar', 'lib-1.jar'])
    expect(switched.content.mods.map((mod) => mod.fileName).sort()).toEqual([
      'demo-2.jar',
      'lib-1.jar'
    ])

    const tracker = JSON.parse(
      await readFile(path.join(instances.getDirectory(instanceId), '.glastra-mods.json'), 'utf8')
    ) as { projects: Record<string, { versionId: string; files: string[] }> }
    expect(tracker.projects.demo).toMatchObject({ versionId: 'demo-v2', files: ['demo-2.jar'] })
    expect(tracker.projects.lib).toMatchObject({ versionId: 'lib-v1', files: ['lib-1.jar'] })

    const switchedAgain = await modrinth.install({
      instanceId,
      projectId: 'demo',
      versionId: 'demo-v2'
    })
    expect(switchedAgain.alreadyInstalled).toBe(true)
    expect(switchedAgain.installed).toHaveLength(0)
  })

  it('replaces a pre-tracker install when its mod id differs from the project slug', async () => {
    const root = await mkdtemp(path.join(process.cwd(), 'artifacts', 'unit-modrinth-'))
    temporaryDirectories.push(root)
    const instances = new InstanceService(path.join(root, 'instances.json'), path.join(root, 'instances'))
    const content = new InstanceContentService(instances)
    await instances.create({
      name: 'Legacy Mod',
      versionId: '26.3',
      loader: 'fabric',
      loaderVersion: '0.20.1'
    })
    const instanceId = instances.getState().instances[0]!.id
    const modsDir = path.join(instances.getDirectory(instanceId), 'mods')
    const oldJar = new AdmZip()
    oldJar.addFile(
      'fabric.mod.json',
      Buffer.from(JSON.stringify({ id: 'legacy-mod-id', name: 'Legacy Mod', version: '0.9.0' }))
    )
    const oldBytes = oldJar.toBuffer()
    await writeFile(path.join(modsDir, 'legacy-old.jar'), oldBytes)

    const newBytes = Buffer.from('legacy new bytes')
    const version = {
      id: 'legacy-v1',
      project_id: 'legacy',
      name: 'Legacy 1.0',
      version_number: '1.0.0',
      game_versions: ['26.3'],
      loaders: ['fabric'],
      date_published: '2026-01-01T00:00:00Z',
      downloads: 1,
      files: [
        {
          url: 'https://cdn.test/legacy-1.jar',
          filename: 'legacy-1.jar',
          size: newBytes.length,
          primary: true,
          hashes: { sha1: sha1(newBytes) }
        }
      ],
      dependencies: []
    }
    const oldVersion = {
      ...version,
      id: 'legacy-v0',
      name: 'Legacy 0.9',
      version_number: '0.9.0',
      files: [
        {
          url: 'https://cdn.test/legacy-old.jar',
          filename: 'legacy-old.jar',
          size: oldBytes.length,
          primary: true,
          hashes: { sha1: sha1(oldBytes) }
        }
      ]
    }
    const fetchImpl = (async (input: string | URL | Request) => {
      const url = new URL(String(input))
      if (url.hostname === 'cdn.test') return new Response(newBytes, { status: 200 })
      if (url.pathname === '/v2/project/legacy') {
        return json({
          id: 'legacy',
          slug: 'legacy',
          title: 'Legacy Mod',
          description: 'Legacy',
          body: '',
          project_type: 'mod',
          game_versions: ['26.3'],
          loaders: ['fabric'],
          downloads: 1,
          followers: 1,
          categories: ['fabric']
        })
      }
      if (url.pathname === '/v2/project/legacy/version') return json([version, oldVersion])
      if (url.pathname === '/v2/version/legacy-v1') return json(version)
      return new Response('not found', { status: 404 })
    }) as typeof fetch

    const modrinth = new ModrinthService(
      instances,
      content,
      path.join(root, 'cache'),
      new ModpackTrackerService(),
      fetchImpl
    )
    const result = await modrinth.install({
      instanceId,
      projectId: 'legacy',
      versionId: 'legacy-v1'
    })

    expect(result.installed.map((item) => item.fileName)).toEqual(['legacy-1.jar'])
    expect(await readdir(modsDir)).toEqual(['legacy-1.jar'])
  })
})
