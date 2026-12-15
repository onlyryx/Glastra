import { mkdtemp, readFile, rm } from 'node:fs/promises'
import path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { FabricService } from '../../src/main/services/fabric'
import type { VersionEntry } from '../../src/shared/models'

const temporaryDirectories: string[] = []
const baseEntry: VersionEntry = {
  id: '26.3',
  type: 'release',
  url: 'https://example.com/26.3.json',
  releaseTime: '2026-09-15T00:00:00Z'
}

async function temporaryDirectory(): Promise<string> {
  const directory = await mkdtemp(path.join(process.cwd(), 'artifacts', 'unit-fabric-'))
  temporaryDirectories.push(directory)
  return directory
}

afterEach(async () => {
  await Promise.all(
    temporaryDirectories.splice(0).map((directory) => rm(directory, { recursive: true, force: true }))
  )
})

function mockFetch(responses: Record<string, unknown>): typeof fetch {
  return (async (input: string | URL | Request) => {
    const url = String(input)
    if (!(url in responses)) return new Response('not found', { status: 404 })
    return new Response(JSON.stringify(responses[url]), {
      status: 200,
      headers: { 'content-type': 'application/json' }
    })
  }) as typeof fetch
}

describe('FabricService', () => {
  it('merges Fabric libraries and arguments into a vanilla version', async () => {
    const directory = await temporaryDirectory()
    const fetchImpl = mockFetch({
      'https://example.com/26.3.json': {
        id: '26.3',
        type: 'release',
        mainClass: 'net.minecraft.client.main.Main',
        assets: '26.3',
        assetIndex: { id: '26.3', url: 'https://example.com/assets.json' },
        downloads: { client: { url: 'https://example.com/client.jar' } },
        arguments: {
          game: ['--username', '${auth_player_name}'],
          jvm: ['-Dbase=true']
        },
        libraries: [
          { name: 'com.example:base:1.0' },
          { name: 'org.ow2.asm:asm:9.0' }
        ]
      },
      'https://meta.fabricmc.net/v2/versions/loader/26.3/0.20.1/profile/json': {
        id: 'fabric-loader-0.20.1-26.3',
        inheritsFrom: '26.3',
        mainClass: 'net.fabricmc.loader.impl.launch.knot.KnotClient',
        arguments: { game: [], jvm: ['-DFabricMcEmu=net.minecraft.client.main.Main'] },
        libraries: [
          {
            name: 'org.ow2.asm:asm:9.10.1',
            url: 'https://maven.fabricmc.net/',
            sha1: 'abc',
            size: 123
          },
          {
            name: 'net.fabricmc:fabric-loader:0.20.1',
            url: 'https://maven.fabricmc.net/'
          }
        ]
      }
    })

    const service = new FabricService(() => directory, fetchImpl)
    const entry = await service.prepare(baseEntry, '26.3', '0.20.1')
    expect(entry.id).toBe('fabric-loader-0.20.1-26.3')

    const merged = JSON.parse(
      await readFile(
        path.join(directory, 'versions', entry.id, `${entry.id}.json`),
        'utf8'
      )
    ) as {
      mainClass: string
      libraries: Array<{ name: string; downloads?: { artifact?: { url: string } } }>
      arguments: { jvm: string[]; game: string[] }
      downloads?: { client?: { url: string } }
      assetIndex?: { id: string }
    }

    expect(merged.mainClass).toContain('KnotClient')
    expect(merged.libraries).toHaveLength(3)
    expect(merged.libraries.find((library) => library.name === 'org.ow2.asm:asm:9.10.1')).toBeTruthy()
    expect(merged.libraries.find((library) => library.name === 'org.ow2.asm:asm:9.0')).toBeUndefined()
    expect(
      merged.libraries.find((library) => library.name.includes('fabric-loader'))?.downloads?.artifact
        ?.url
    ).toContain('maven.fabricmc.net')
    expect(merged.arguments.jvm).toEqual([
      '-Dbase=true',
      '-DFabricMcEmu=net.minecraft.client.main.Main'
    ])
    expect(merged.downloads?.client?.url).toBe('https://example.com/client.jar')
    expect(merged.assetIndex?.id).toBe('26.3')
  })

  it('returns stable loader versions', async () => {
    const fetchImpl = mockFetch({
      'https://meta.fabricmc.net/v2/versions/loader/26.3': [
        { loader: { version: '0.20.1', stable: true } },
        { loader: { version: '0.20.2-beta', stable: false } }
      ]
    })
    const service = new FabricService(() => process.cwd(), fetchImpl)
    await expect(service.loaderVersions('26.3')).resolves.toEqual([
      { version: '0.20.1', stable: true },
      { version: '0.20.2-beta', stable: false }
    ])
  })
})
