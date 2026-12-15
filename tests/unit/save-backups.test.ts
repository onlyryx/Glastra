import AdmZip from 'adm-zip'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { InstanceService } from '../../src/main/services/instances'
import { SaveBackupService } from '../../src/main/services/save-backups'

const temporaryDirectories: string[] = []

afterEach(async () => {
  await Promise.all(
    temporaryDirectories.splice(0).map((directory) => rm(directory, { recursive: true, force: true }))
  )
})

async function setup(): Promise<{
  root: string
  instances: InstanceService
  backups: SaveBackupService
  instanceId: string
  savesDir: string
}> {
  const root = await mkdtemp(path.join(process.cwd(), 'artifacts', 'unit-saves-'))
  temporaryDirectories.push(root)
  const instances = new InstanceService(
    path.join(root, 'instances.json'),
    path.join(root, 'instances')
  )
  const backups = new SaveBackupService(instances, path.join(root, 'backups'))
  const state = await instances.create({ name: 'Saves', versionId: '26.3' })
  const instanceId = state.activeInstanceId!
  return {
    root,
    instances,
    backups,
    instanceId,
    savesDir: path.join(instances.getDirectory(instanceId), 'saves')
  }
}

async function writeWorld(savesDir: string, name: string): Promise<void> {
  await mkdir(path.join(savesDir, name, 'region'), { recursive: true })
  await writeFile(path.join(savesDir, name, 'level.dat'), 'level-data')
  await writeFile(path.join(savesDir, name, 'region', 'r.0.0.mca'), 'region-bytes')
}

describe('SaveBackupService', () => {
  it('lists only folders that contain level.dat', async () => {
    const { backups, instanceId, savesDir } = await setup()
    await writeWorld(savesDir, 'Survival')
    await mkdir(path.join(savesDir, 'not-a-world'), { recursive: true })

    const saves = await backups.listSaves(instanceId)
    expect(saves.map((save) => save.name)).toEqual(['Survival'])
    expect(saves[0]?.size).toBeGreaterThan(0)
  })

  it('backs up a world and restores it under a free name', async () => {
    const { backups, instanceId, savesDir } = await setup()
    await writeWorld(savesDir, 'Survival')

    const backup = await backups.backup(instanceId, 'Survival')
    expect(backup.fileName).toMatch(/^glastra-save-Survival-.*\.zip$/)
    expect(await readFile(backup.path)).toBeTruthy()

    const listed = await backups.listBackups(instanceId)
    expect(listed.map((entry) => entry.fileName)).toEqual([backup.fileName])

    const restoredName = await backups.restore(instanceId, backup.path)
    expect(restoredName).toBe('Survival (2)')
    expect(await readFile(path.join(savesDir, 'Survival (2)', 'level.dat'), 'utf8')).toBe(
      'level-data'
    )
    // The original world is untouched.
    expect(await readFile(path.join(savesDir, 'Survival', 'level.dat'), 'utf8')).toBe('level-data')
  })

  it('rejects archives without level.dat and removes the partial folder', async () => {
    const { backups, instanceId, savesDir, root } = await setup()
    const archive = path.join(root, 'broken.zip')
    const zip = new AdmZip()
    zip.addFile('readme.txt', Buffer.from('not a world'))
    zip.writeZip(archive)

    await expect(backups.restore(instanceId, archive)).rejects.toThrow()
    const entries = await readFile(path.join(savesDir, 'broken', 'level.dat')).catch(() => null)
    expect(entries).toBeNull()
  })

  it('refuses traversal inside a backup archive', async () => {
    const { backups, instanceId, root } = await setup()
    const archive = path.join(root, 'evil.zip')
    const zip = new AdmZip()
    const evil = zip.addFile('level.dat', Buffer.from('level-data'))!
    evil.entryName = '../../escape.dat'
    zip.writeZip(archive)

    await expect(backups.restore(instanceId, archive)).rejects.toThrow()
  })

  it('removes a backup by file name and rejects unsafe names', async () => {
    const { backups, instanceId, savesDir } = await setup()
    await writeWorld(savesDir, 'Survival')
    const backup = await backups.backup(instanceId, 'Survival')

    await backups.removeBackup(instanceId, backup.fileName)
    expect(await backups.listBackups(instanceId)).toHaveLength(0)
    await expect(backups.removeBackup(instanceId, '../instance.json')).rejects.toThrow()
  })
})