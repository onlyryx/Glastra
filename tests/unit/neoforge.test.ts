import { mkdtemp, rm } from 'node:fs/promises'
import path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { NeoForgeService } from '../../src/main/services/neoforge'

const temporaryDirectories: string[] = []

afterEach(async () => {
  await Promise.all(
    temporaryDirectories.splice(0).map((directory) => rm(directory, { recursive: true, force: true }))
  )
})

function mockFetch(): typeof fetch {
  return (async () =>
    new Response(
      JSON.stringify({
        versions: ['26.3.0.100', '26.3.0.113', '26.3.0.99', '21.1.180', '26.3.0.114-beta']
      }),
      { status: 200, headers: { 'content-type': 'application/json' } }
    )) as typeof fetch
}

describe('NeoForgeService', () => {
  it('maps Minecraft versions and returns stable loader versions newest first', async () => {
    const directory = await mkdtemp(path.join(process.cwd(), 'artifacts', 'unit-neoforge-'))
    temporaryDirectories.push(directory)
    const service = new NeoForgeService(() => directory, directory, mockFetch())

    await expect(service.loaderVersions('26.3')).resolves.toEqual([
      '26.3.0.113',
      '26.3.0.100',
      '26.3.0.99'
    ])
    await expect(service.loaderVersions('1.21.1')).resolves.toEqual(['21.1.180'])
    await expect(service.latest('26.3')).resolves.toBe('26.3.0.113')
  })
})
