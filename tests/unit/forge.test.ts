import { mkdtemp, rm } from 'node:fs/promises'
import path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { ForgeService } from '../../src/main/services/forge'

const temporaryDirectories: string[] = []

afterEach(async () => {
  await Promise.all(
    temporaryDirectories.splice(0).map((directory) => rm(directory, { recursive: true, force: true }))
  )
})

function mockFetch(): typeof fetch {
  return (async () =>
    new Response(
      `<?xml version="1.0"?><metadata><versioning><versions>
        <version>26.3-66.1.8</version>
        <version>26.3-66.1.9</version>
        <version>26.3-66.1.9-beta</version>
        <version>1.21.1-52.1.21</version>
      </versions></versioning></metadata>`,
      { status: 200, headers: { 'content-type': 'application/xml' } }
    )) as typeof fetch
}

describe('ForgeService', () => {
  it('filters and sorts Forge builds for the selected Minecraft version', async () => {
    const directory = await mkdtemp(path.join(process.cwd(), 'artifacts', 'unit-forge-'))
    temporaryDirectories.push(directory)
    const service = new ForgeService(() => directory, directory, mockFetch())

    await expect(service.loaderVersions('26.3')).resolves.toEqual([
      '26.3-66.1.9',
      '26.3-66.1.8'
    ])
    await expect(service.loaderVersions('1.21.1')).resolves.toEqual(['1.21.1-52.1.21'])
    await expect(service.latest('26.3')).resolves.toBe('26.3-66.1.9')
  })
})
