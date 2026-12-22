import { createHash } from 'node:crypto'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import path from 'node:path'
import AdmZip from 'adm-zip'
import { afterEach, describe, expect, it } from 'vitest'
import { LocalModpackService } from '../../src/main/services/local-modpack'
import type { CurseForgeService } from '../../src/main/services/curseforge'
import type { ModrinthService } from '../../src/main/services/modrinth'

const temporaryDirectories: string[] = []

afterEach(async () => {
  await Promise.all(
    temporaryDirectories.splice(0).map((directory) => rm(directory, { recursive: true, force: true }))
  )
})

function service(): LocalModpackService {
  // Inspection never touches the catalog services.
  return new LocalModpackService({} as ModrinthService, {} as CurseForgeService)
}

function mrpackArchive(modBytes: Buffer): Buffer {
  const zip = new AdmZip()
  zip.addFile(
    'modrinth.index.json',
    Buffer.from(
      JSON.stringify({
        formatVersion: 1,
        game: 'minecraft',
        versionId: '2.4.0',
        name: 'Packed Garden',
        summary: 'A cozy pack',
        files: [
          {
            path: 'mods/garden.jar',
            hashes: { sha1: createHash('sha1').update(modBytes).digest('hex') },
            downloads: ['https://cdn.test/garden.jar'],
            fileSize: modBytes.length
          }
        ],
        dependencies: { minecraft: '26.3', 'fabric-loader': '0.16.0' }
      })
    )
  )
  zip.addFile('overrides/config/garden.toml', Buffer.from('enabled = true'))
  return zip.toBuffer()
}

function curseForgeArchive(): Buffer {
  const zip = new AdmZip()
  zip.addFile(
    'manifest.json',
    Buffer.from(
      JSON.stringify({
        manifestType: 'minecraftModpack',
        manifestVersion: 1,
        name: 'Forge Bazaar',
        version: '3.1.0',
        author: 'someone',
        minecraft: {
          version: '1.21.4',
          modLoaders: [{ id: 'forge-54.0.0', primary: true }]
        },
        files: [
          { projectID: 101, fileID: 202, required: true },
          { projectID: 103, fileID: 204, required: true }
        ],
        overrides: 'overrides'
      })
    )
  )
  zip.addFile('overrides/config/bazaar.cfg', Buffer.from('cfg'))
  return zip.toBuffer()
}

describe('LocalModpackService inspection', () => {
  it('describes a Modrinth .mrpack and a CurseForge zip', async () => {
    const root = await mkdtemp(path.join(process.cwd(), 'artifacts', 'unit-local-modpack-'))
    temporaryDirectories.push(root)
    const local = service()

    const mrpackPath = path.join(root, 'garden.mrpack')
    await writeFile(mrpackPath, mrpackArchive(Buffer.from('jar-bytes')))
    const mrpack = await local.inspect(mrpackPath)
    expect(mrpack).toMatchObject({
      kind: 'mrpack',
      name: 'Packed Garden',
      version: '2.4.0',
      summary: 'A cozy pack',
      gameVersion: '26.3',
      loader: 'fabric',
      loaderVersion: '0.16.0',
      fileCount: 1,
      needsNetwork: true
    })
    expect(mrpack.fileSize).toBeGreaterThan(0)

    const cursePath = path.join(root, 'bazaar.zip')
    await writeFile(cursePath, curseForgeArchive())
    const curse = await local.inspect(cursePath)
    expect(curse).toMatchObject({
      kind: 'curseforge',
      name: 'Forge Bazaar',
      version: '3.1.0',
      gameVersion: '1.21.4',
      loader: 'forge',
      loaderVersion: '1.21.4-54.0.0',
      fileCount: 2,
      needsNetwork: true
    })
  })

  it('rejects unrelated archives and Glastra instance archives', async () => {
    const root = await mkdtemp(path.join(process.cwd(), 'artifacts', 'unit-local-modpack-bad-'))
    temporaryDirectories.push(root)
    const local = service()

    const randomPath = path.join(root, 'random.zip')
    const zip = new AdmZip()
    zip.addFile('readme.txt', Buffer.from('hello'))
    await writeFile(randomPath, zip.toBuffer())
    await expect(local.inspect(randomPath)).rejects.toThrow(/not a supported modpack/i)

    const instancePath = path.join(root, 'instance.zip')
    const instanceZip = new AdmZip()
    instanceZip.addFile('glastra-instance.json', Buffer.from('{}'))
    await writeFile(instancePath, instanceZip.toBuffer())
    await expect(local.inspect(instancePath)).rejects.toThrow(/Import instance/i)

    const missingPath = path.join(root, 'missing.mrpack')
    await expect(local.inspect(missingPath)).rejects.toThrow(/does not exist/i)
  })
})
