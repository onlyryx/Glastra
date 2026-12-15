import AdmZip from 'adm-zip'
import { mkdir, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises'
import path from 'node:path'
import type { SaveBackup, SaveEntry } from '@shared/models'
import { AppError } from '../errors'
import { assertSafeArchivePath } from './archive-path'
import type { InstanceService } from './instances'

const BACKUP_PREFIX = 'glastra-save-'
const BACKUP_EXTENSION = '.zip'
const MAX_RESTORE_BYTES = 2 * 1024 * 1024 * 1024

/**
 * Backs up and restores individual world folders. Backups live outside the
 * instance so exporting or deleting an instance never silently drops them.
 */
export class SaveBackupService {
  constructor(
    private readonly instances: InstanceService,
    private readonly backupRoot: string
  ) {}

  async listSaves(instanceId: string): Promise<SaveEntry[]> {
    const directory = path.join(this.instances.getDirectory(instanceId), 'saves')
    let entries
    try {
      entries = await readdir(directory, { withFileTypes: true })
    } catch {
      return []
    }

    const saves: SaveEntry[] = []
    for (const entry of entries) {
      if (!entry.isDirectory()) continue
      const savePath = path.join(directory, entry.name)
      const levelDat = path.join(savePath, 'level.dat')
      try {
        const info = await stat(levelDat)
        saves.push({
          name: entry.name,
          size: await directorySize(savePath),
          lastModified: info.mtimeMs
        })
      } catch {
        // A folder without level.dat is not a world; ignore it.
      }
    }

    return saves.sort((a, b) => b.lastModified - a.lastModified)
  }

  async listBackups(instanceId: string): Promise<SaveBackup[]> {
    const directory = this.instanceBackupDirectory(instanceId)
    let files
    try {
      files = await readdir(directory)
    } catch {
      return []
    }

    const backups: SaveBackup[] = []
    for (const file of files) {
      if (!file.startsWith(BACKUP_PREFIX) || !file.endsWith(BACKUP_EXTENSION)) continue
      const fullPath = path.join(directory, file)
      const info = await stat(fullPath).catch(() => null)
      if (!info) continue
      backups.push({
        fileName: file,
        path: fullPath,
        size: info.size,
        createdAt: info.mtimeMs
      })
    }

    return backups.sort((a, b) => b.createdAt - a.createdAt)
  }

  async backup(instanceId: string, saveName: string): Promise<SaveBackup> {
    this.assertSaveName(saveName)
    const source = path.join(this.instances.getDirectory(instanceId), 'saves', saveName)
    await stat(path.join(source, 'level.dat')).catch(() => {
      throw new AppError('NOT_FOUND', 'That save does not exist.')
    })

    const directory = this.instanceBackupDirectory(instanceId)
    await mkdir(directory, { recursive: true })

    const stamp = new Date().toISOString().replace(/[:.]/g, '-')
    const fileName = `${BACKUP_PREFIX}${sanitize(saveName)}-${stamp}${BACKUP_EXTENSION}`
    const destination = path.join(directory, fileName)

    const zip = new AdmZip()
    zip.addLocalFolder(source)
    zip.writeZip(destination)

    const info = await stat(destination)
    return { fileName, path: destination, size: info.size, createdAt: info.mtimeMs }
  }

  /** Extracts a backup next to existing worlds, never overwriting them. */
  async restore(instanceId: string, archivePath: string): Promise<string> {
    const zip = new AdmZip(await readFile(archivePath))
    const savesDirectory = path.join(this.instances.getDirectory(instanceId), 'saves')
    await mkdir(savesDirectory, { recursive: true })

    const baseName = this.worldNameFromArchive(zip, archivePath)
    const targetName = await this.availableWorldName(savesDirectory, baseName)
    const target = path.join(savesDirectory, targetName)

    let total = 0
    try {
      for (const entry of zip.getEntries()) {
        if (entry.isDirectory) continue
        const relative = assertSafeArchivePath(entry.entryName)
        const destination = path.resolve(target, relative)
        if (destination !== target && !destination.startsWith(`${target}${path.sep}`)) {
          throw new AppError('VALIDATION', 'The backup contains an unsafe path.')
        }

        const data = entry.getData()
        total += data.length
        if (total > MAX_RESTORE_BYTES) {
          throw new AppError('VALIDATION', 'That backup is too large to restore.')
        }

        await mkdir(path.dirname(destination), { recursive: true })
        await writeFile(destination, data)
      }

      await stat(path.join(target, 'level.dat')).catch(() => {
        throw new AppError('VALIDATION', 'That archive is not a Minecraft world.')
      })
    } catch (error) {
      await rm(target, { recursive: true, force: true }).catch(() => undefined)
      throw error
    }

    return targetName
  }

  async removeBackup(instanceId: string, fileName: string): Promise<void> {
    const safe = path.basename(fileName)
    if (safe !== fileName || !safe.startsWith(BACKUP_PREFIX)) {
      throw new AppError('VALIDATION', 'Invalid backup name.')
    }
    await rm(path.join(this.instanceBackupDirectory(instanceId), safe), { force: true })
  }

  backupDirectory(instanceId: string): string {
    return this.instanceBackupDirectory(instanceId)
  }

  private instanceBackupDirectory(instanceId: string): string {
    return path.join(this.backupRoot, instanceId)
  }

  private assertSaveName(name: string): void {
    if (
      name.length === 0 ||
      name.length > 128 ||
      name === '.' ||
      name === '..' ||
      path.basename(name) !== name
    ) {
      throw new AppError('VALIDATION', 'Invalid save name.')
    }
  }

  private worldNameFromArchive(zip: AdmZip, archivePath: string): string {
    const marker = path.basename(archivePath, BACKUP_EXTENSION)
    const fromFile = marker.startsWith(BACKUP_PREFIX)
      ? marker.slice(BACKUP_PREFIX.length).replace(/-\d{4}-\d{2}-\d{2}T.*$/, '')
      : marker
    const candidate = fromFile.trim()
    if (candidate.length > 0) return candidate

    // Fall back to the first top-level folder that contains level.dat.
    const entry = zip
      .getEntries()
      .find((candidate) => /^[^/]+\/level\.dat$/.test(candidate.entryName))
    return entry ? entry.entryName.split('/')[0]! : 'Restored world'
  }

  private async availableWorldName(directory: string, base: string): Promise<string> {
    const existing = new Set((await readdir(directory).catch(() => [])) as string[])
    const clean = sanitize(base).slice(0, 96) || 'Restored world'
    if (!existing.has(clean)) return clean

    for (let index = 2; index < 1000; index += 1) {
      const candidate = `${clean} (${index})`
      if (!existing.has(candidate)) return candidate
    }
    throw new AppError('VALIDATION', 'Too many restored worlds.')
  }
}

async function directorySize(directory: string): Promise<number> {
  let total = 0
  let entries
  try {
    entries = await readdir(directory, { withFileTypes: true })
  } catch {
    return 0
  }

  for (const entry of entries) {
    const full = path.join(directory, entry.name)
    if (entry.isDirectory()) {
      total += await directorySize(full)
    } else {
      total += (await stat(full).catch(() => null))?.size ?? 0
    }
  }
  return total
}

function sanitize(value: string): string {
  return value.replace(/[<>:"/\\|?*\u0000-\u001f]/g, '_').trim()
}