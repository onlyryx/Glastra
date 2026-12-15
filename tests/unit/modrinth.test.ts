import { createHash } from 'node:crypto'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import path from 'node:path'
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
  })
})
