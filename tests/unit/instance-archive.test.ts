import AdmZip from 'adm-zip'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { InstanceService } from '../../src/main/services/instances'
import { InstanceArchiveService } from '../../src/main/services/instance-archive'

const temporaryDirectories: string[] = []

afterEach(async () => {
  await Promise.all(
    temporaryDirectories.splice(0).map((directory) => rm(directory, { recursive: true, force: true }))
  )
})

async function createStore(): Promise<{
  root: string
  instances: InstanceService
  archive: InstanceArchiveService
}> {
  const root = await mkdtemp(path.join(process.cwd(), 'artifacts', 'unit-archive-'))
  temporaryDirectories.push(root)
  const instances = new InstanceService(path.join(root, 'instances.json'), path.join(root, 'instances'))
  const archive = new InstanceArchiveService(instances)
  return { root, instances, archive }
}

describe('InstanceArchiveService', () => {
  it('exports content and imports it with a fresh instance id', async () => {
    const { root, instances, archive } = await createStore()
    const state = await instances.create({ name: 'Archive Test', versionId: '26.3', loader: 'vanilla' })
    const id = state.activeInstanceId!
    const directory = instances.getDirectory(id)
    await writeFile(path.join(directory, 'mods', 'example.jar'), 'mod-bytes')
    await writeFile(path.join(directory, 'logs', 'latest.log'), 'log-bytes')
    await writeFile(path.join(directory, 'options.txt'), 'resourcePacks:["file/test.zip"]\n')

    const archivePath = path.join(root, 'instance.glastra.zip')
    await archive.export(id, archivePath)

    const zip = new AdmZip(archivePath)
    expect(zip.getEntry('glastra-instance.json')).toBeTruthy()
    expect(zip.getEntry('mods/example.jar')?.getData().toString()).toBe('mod-bytes')
    expect(zip.getEntry('logs/latest.log')).toBeFalsy()

    const result = await archive.import(archivePath)
    const imported = result.instances.find((instance) => instance.id !== id)
    expect(imported?.name).toMatch(/Archive Test/)
    expect(await readFile(path.join(instances.getDirectory(imported!.id), 'mods', 'example.jar'), 'utf8')).toBe(
      'mod-bytes'
    )
  })

  it('round-trips an instance cover through export and import', async () => {
    const { root, instances, archive } = await createStore()
    const state = await instances.create({ name: 'Cover Test', versionId: '26.3', loader: 'vanilla' })
    const id = state.activeInstanceId!
    const coverBytes = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46])
    await writeFile(path.join(instances.getDirectory(id), 'cover.jpg'), coverBytes)

    const archivePath = path.join(root, 'cover.glastra.zip')
    await archive.export(id, archivePath)
    const zip = new AdmZip(archivePath)
    expect(zip.getEntry('cover.jpg')?.getData()).toEqual(coverBytes)

    const result = await archive.import(archivePath)
    const imported = result.instances.find((instance) => instance.id !== id)
    expect(imported).toBeTruthy()
    expect(await readFile(path.join(instances.getDirectory(imported!.id), 'cover.jpg'))).toEqual(coverBytes)
  })

  it('rejects path traversal entries and removes the partial instance', async () => {
    const { root, instances, archive } = await createStore()
    await instances.create({ name: 'Existing', versionId: '26.3', loader: 'vanilla' })
    const archivePath = path.join(root, 'bad.glastra.zip')
    const zip = new AdmZip()
    zip.addFile(
      'glastra-instance.json',
      Buffer.from(
        JSON.stringify({
          format: 'glastra-instance',
          version: 1,
          name: 'Bad',
          versionId: '26.3',
          loader: 'vanilla',
          loaderVersion: null
        })
      )
    )
    const evil = zip.addFile('outside.txt', Buffer.from('nope'))!
    evil.entryName = '../outside.txt'
    zip.writeZip(archivePath)

    await expect(archive.import(archivePath)).rejects.toThrow()
    expect(instances.getState().instances).toHaveLength(1)
  })

  it('round-trips launch overrides and the auto-backup preference', async () => {
    const { root, instances, archive } = await createStore()
    const state = await instances.create({ name: 'Prefs', versionId: '26.3' })
    const id = state.activeInstanceId!
    const saved = await instances.update({
      id,
      name: 'Prefs',
      versionId: '26.3',
      loader: 'vanilla',
      loaderVersion: null,
      launch: { memoryMb: 6144, windowWidth: 1600, windowHeight: 900 },
      autoBackup: false
    })
    expect(saved.instances[0]?.launch?.memoryMb).toBe(6144)

    const archivePath = path.join(root, 'prefs.glastra.zip')
    await archive.export(id, archivePath)
    const manifest = JSON.parse(
      new AdmZip(archivePath).getEntry('glastra-instance.json')!.getData().toString('utf8')
    ) as { launch?: { memoryMb?: number }; autoBackup?: boolean }
    expect(manifest.launch?.memoryMb).toBe(6144)
    expect(manifest.autoBackup).toBe(false)

    const imported = await archive.import(archivePath)
    const copy = imported.instances.find((instance) => instance.id !== id)!
    expect(copy.launch).toEqual({ memoryMb: 6144, windowWidth: 1600, windowHeight: 900 })
    expect(copy.autoBackup).toBe(false)
  })
})
