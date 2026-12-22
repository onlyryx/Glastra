import { mkdir, mkdtemp, readdir, rm, utimes, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { InstanceService } from '../../src/main/services/instances'
import { InstanceContentService } from '../../src/main/services/instance-content'
import { SaveBackupService } from '../../src/main/services/save-backups'
import { InstanceCleanupService, KEEP_BACKUPS } from '../../src/main/services/instance-cleanup'

const temporaryDirectories: string[] = []

afterEach(async () => {
  await Promise.all(
    temporaryDirectories.splice(0).map((directory) => rm(directory, { recursive: true, force: true }))
  )
})

async function setup(): Promise<{
  instances: InstanceService
  cleanup: InstanceCleanupService
  backups: SaveBackupService
  backupsRoot: string
  instanceId: string
}> {
  const root = await mkdtemp(path.join(process.cwd(), 'artifacts', 'unit-cleanup-'))
  temporaryDirectories.push(root)
  const instances = new InstanceService(
    path.join(root, 'instances.json'),
    path.join(root, 'instances')
  )
  const backupsRoot = path.join(root, 'backups')
  const backups = new SaveBackupService(instances, backupsRoot)
  const content = new InstanceContentService(instances)
  const cleanup = new InstanceCleanupService(instances, content, backups)
  const state = await instances.create({
    name: 'Cleanup',
    versionId: '26.3',
    loader: 'vanilla',
    loaderVersion: null
  })
  return { instances, cleanup, backups, backupsRoot, instanceId: state.activeInstanceId! }
}

async function write(pathname: string, bytes: number): Promise<void> {
  await mkdir(path.dirname(pathname), { recursive: true })
  await writeFile(pathname, Buffer.alloc(bytes, 1))
}

describe('instance cleanup', () => {
  it('offers logs, stale backups and disabled packs, then removes exactly those', async () => {
    const { instances, cleanup, backupsRoot, instanceId } = await setup()
    const directory = instances.getDirectory(instanceId)

    await write(path.join(directory, 'logs', 'a.log'), 100)
    await write(path.join(directory, 'logs', 'b.log'), 200)

    const backupDirectory = path.join(backupsRoot, instanceId)
    await mkdir(backupDirectory, { recursive: true })
    for (let index = 1; index <= KEEP_BACKUPS + 2; index += 1) {
      const file = path.join(backupDirectory, `glastra-save-world-2026010${index}.zip`)
      await write(file, index * 10)
      const time = new Date(2026, 0, index)
      await utimes(file, time, time)
    }

    await write(path.join(directory, 'resourcepacks', 'enabled.zip'), 50)
    await write(path.join(directory, 'resourcepacks', 'disabled.zip'), 70)
    await writeFile(
      path.join(directory, 'options.txt'),
      'resourcePacks:["file/enabled.zip"]\n',
      'utf8'
    )

    const preview = await cleanup.preview(instanceId)
    const logs = preview.targets.find((target) => target.kind === 'logs')
    const backups = preview.targets.find((target) => target.kind === 'backups')
    const packs = preview.targets.find((target) => target.kind === 'disabled-packs')

    expect(logs).toMatchObject({ files: 2, bytes: 300 })
    expect(backups?.files).toBe(2)
    expect(backups?.bytes).toBe(30)
    expect(packs).toMatchObject({ files: 1, bytes: 70 })
    expect(preview.totalBytes).toBe(400)

    const result = await cleanup.execute(instanceId, ['logs', 'backups', 'disabled-packs'])
    expect(result).toMatchObject({ removedFiles: 5, freedBytes: 400, failures: 0 })

    expect(await readdir(path.join(directory, 'logs'))).toEqual([])
    expect((await readdir(backupDirectory)).length).toBe(KEEP_BACKUPS)
    expect(await readdir(path.join(directory, 'resourcepacks'))).toEqual(['enabled.zip'])

    const after = await cleanup.preview(instanceId)
    expect(after.totalBytes).toBe(0)
  })

  it('only touches the kinds that were requested', async () => {
    const { cleanup, instanceId, instances } = await setup()
    const directory = instances.getDirectory(instanceId)
    await write(path.join(directory, 'logs', 'a.log'), 100)
    await write(path.join(directory, 'resourcepacks', 'disabled.zip'), 70)

    const result = await cleanup.execute(instanceId, ['logs'])
    expect(result.removedFiles).toBe(1)
    expect(await readdir(path.join(directory, 'resourcepacks'))).toEqual(['disabled.zip'])
  })

  it('does not offer or delete automatic backups during storage cleanup', async () => {
    const { cleanup, backupsRoot, instanceId } = await setup()
    const backupDirectory = path.join(backupsRoot, instanceId)
    await mkdir(backupDirectory, { recursive: true })
    for (let index = 1; index <= KEEP_BACKUPS + 1; index += 1) {
      const file = path.join(backupDirectory, `glastra-save-world-2026010${index}.zip`)
      await write(file, index * 10)
      const time = new Date(2026, 0, index)
      await utimes(file, time, time)
    }
    for (let index = 1; index <= 4; index += 1) {
      const file = path.join(
        backupDirectory,
        `glastra-auto-world-2026-01-0${index}T00-00-00-000Z.zip`
      )
      await write(file, index * 10)
      const time = new Date(2026, 0, index)
      await utimes(file, time, time)
    }

    const preview = await cleanup.preview(instanceId)
    const target = preview.targets.find((entry) => entry.kind === 'backups')
    expect(target?.files).toBe(1)
    expect(target?.samples.every((name) => name.startsWith('glastra-save-'))).toBe(true)

    await cleanup.execute(instanceId, ['backups'])
    const remaining = await readdir(backupDirectory)
    expect(remaining.filter((name) => name.startsWith('glastra-save-'))).toHaveLength(KEEP_BACKUPS)
    expect(remaining.filter((name) => name.startsWith('glastra-auto-'))).toHaveLength(4)
  })
})
