import { cp, mkdir, readdir, rm, stat } from 'node:fs/promises'
import path from 'node:path'
import type {
  MigrationApplyInput,
  MigrationResult,
  MigrationSourceSummary,
  SaveEntry
} from '@shared/models'
import { AppError } from '../errors'
import { officialMinecraftDirectory } from './paths'
import type { InstanceService } from './instances'

function samePath(left: string, right: string): boolean {
  const normalize = process.platform === 'win32'
    ? (value: string): string => path.resolve(value).toLowerCase()
    : (value: string): string => path.resolve(value)
  return normalize(left) === normalize(right)
}

function safeDirectoryName(name: string): boolean {
  return name.length > 0 && name !== '.' && name !== '..' && path.basename(name) === name
}

async function directorySize(directory: string): Promise<number> {
  let total = 0
  const entries = await readdir(directory, { withFileTypes: true }).catch(() => [])
  for (const entry of entries) {
    const full = path.join(directory, entry.name)
    if (entry.isDirectory()) total += await directorySize(full)
    else if (entry.isFile()) total += (await stat(full).catch(() => null))?.size ?? 0
  }
  return total
}

async function listContentEntries(directory: string): Promise<Array<{ name: string; path: string; directory: boolean; size: number }>> {
  const entries = await readdir(directory, { withFileTypes: true }).catch(() => [])
  const result: Array<{ name: string; path: string; directory: boolean; size: number }> = []
  for (const entry of entries) {
    if (entry.name.startsWith('.')) continue
    const full = path.join(directory, entry.name)
    if (entry.isDirectory()) {
      result.push({ name: entry.name, path: full, directory: true, size: await directorySize(full) })
    } else if (entry.isFile()) {
      const info = await stat(full).catch(() => null)
      if (info) result.push({ name: entry.name, path: full, directory: false, size: info.size })
    }
  }
  return result.sort((left, right) => left.name.localeCompare(right.name))
}

/**
 * Copies worlds and content out of an existing game directory (typically the
 * official `.minecraft`) into an isolated Glastra instance. The source folder
 * is only ever read. Existing destination files are never overwritten.
 */
export class InstanceMigrationService {
  constructor(private readonly instances: InstanceService) {}

  async inspect(sourcePath: string): Promise<MigrationSourceSummary> {
    const directory = await this.resolveSource(sourcePath)
    const saves = await this.listSaves(directory)
    const mods = (await listContentEntries(path.join(directory, 'mods'))).filter(
      (entry) => !entry.directory && /\.jar(\.disabled)?$/i.test(entry.name)
    )
    const resourcePacks = await listContentEntries(path.join(directory, 'resourcepacks'))
    const shaderPacks = await listContentEntries(path.join(directory, 'shaderpacks'))
    const optionsInfo = await stat(path.join(directory, 'options.txt')).catch(() => null)
    const optionsTxt = Boolean(optionsInfo && optionsInfo.isFile() && optionsInfo.size > 0)
    const totalBytes =
      saves.reduce((sum, save) => sum + save.size, 0) +
      mods.reduce((sum, entry) => sum + entry.size, 0) +
      resourcePacks.reduce((sum, entry) => sum + entry.size, 0) +
      shaderPacks.reduce((sum, entry) => sum + entry.size, 0) +
      (optionsTxt ? optionsInfo?.size ?? 0 : 0)

    return {
      path: directory,
      isOfficial: samePath(directory, officialMinecraftDirectory()),
      saves,
      mods: { count: mods.length, size: mods.reduce((sum, entry) => sum + entry.size, 0) },
      resourcePacks: {
        count: resourcePacks.length,
        size: resourcePacks.reduce((sum, entry) => sum + entry.size, 0)
      },
      shaderPacks: {
        count: shaderPacks.length,
        size: shaderPacks.reduce((sum, entry) => sum + entry.size, 0)
      },
      optionsTxt,
      totalBytes
    }
  }

  async apply(input: MigrationApplyInput): Promise<MigrationResult> {
    const source = await this.resolveSource(input.path)
    const target = this.instances.getDirectory(input.instanceId)
    if (samePath(source, target)) {
      throw new AppError('VALIDATION', 'The source directory is already this instance.')
    }

    const selection = input.selection
    const summary = await this.inspect(source)
    const result: MigrationResult = {
      savesCopied: 0,
      savesSkipped: 0,
      modsCopied: 0,
      modsSkipped: 0,
      resourcePacksCopied: 0,
      resourcePacksSkipped: 0,
      shaderPacksCopied: 0,
      shaderPacksSkipped: 0,
      optionsCopied: false,
      copiedBytes: 0
    }

    if (selection.saves) {
      const savesDir = path.join(target, 'saves')
      await mkdir(savesDir, { recursive: true })
      for (const save of summary.saves) {
        const destination = path.join(savesDir, save.name)
        if (await this.exists(destination)) {
          result.savesSkipped += 1
          continue
        }
        try {
          await cp(path.join(source, 'saves', save.name), destination, {
            recursive: true,
            force: false,
            errorOnExist: true
          })
          result.savesCopied += 1
          result.copiedBytes += save.size
        } catch {
          result.savesSkipped += 1
          await rm(destination, { recursive: true, force: true }).catch(() => undefined)
        }
      }
    }

    if (selection.mods) {
      await this.copySelected(
        source,
        target,
        'mods',
        await this.selectEntries(path.join(source, 'mods'), (entry) =>
          !entry.directory && /\.jar(\.disabled)?$/i.test(entry.name)
        ),
        'modsCopied',
        'modsSkipped',
        result
      )
    }

    if (selection.resourcePacks) {
      await this.copySelected(
        source,
        target,
        'resourcepacks',
        await this.selectEntries(path.join(source, 'resourcepacks')),
        'resourcePacksCopied',
        'resourcePacksSkipped',
        result
      )
    }

    if (selection.shaderPacks) {
      await this.copySelected(
        source,
        target,
        'shaderpacks',
        await this.selectEntries(path.join(source, 'shaderpacks')),
        'shaderPacksCopied',
        'shaderPacksSkipped',
        result
      )
    }

    if (selection.options && summary.optionsTxt) {
      const destination = path.join(target, 'options.txt')
      if (!(await this.exists(destination))) {
        await cp(path.join(source, 'options.txt'), destination)
        const info = await stat(destination).catch(() => null)
        result.optionsCopied = true
        result.copiedBytes += info?.size ?? 0
      }
    }

    return result
  }

  private async copySelected(
    source: string,
    target: string,
    folder: 'mods' | 'resourcepacks' | 'shaderpacks',
    entries: Array<{ name: string; path: string; directory: boolean; size: number }>,
    copiedKey: 'modsCopied' | 'resourcePacksCopied' | 'shaderPacksCopied',
    skippedKey: 'modsSkipped' | 'resourcePacksSkipped' | 'shaderPacksSkipped',
    result: MigrationResult
  ): Promise<void> {
    if (entries.length === 0) return
    const directory = path.join(target, folder)
    await mkdir(directory, { recursive: true })
    for (const entry of entries) {
      const destination = path.join(directory, entry.name)
      if (await this.exists(destination)) {
        result[skippedKey] += 1
        continue
      }
      try {
        await cp(path.join(source, folder, entry.name), destination, {
          recursive: entry.directory,
          force: false,
          errorOnExist: true
        })
        result[copiedKey] += 1
        result.copiedBytes += entry.size
      } catch {
        result[skippedKey] += 1
        await rm(destination, { recursive: true, force: true }).catch(() => undefined)
      }
    }
  }

  private async selectEntries(
    directory: string,
    filter?: (entry: { name: string; path: string; directory: boolean; size: number }) => boolean
  ): Promise<Array<{ name: string; path: string; directory: boolean; size: number }>> {
    const entries = await listContentEntries(directory)
    return filter ? entries.filter(filter) : entries
  }

  private async listSaves(source: string): Promise<SaveEntry[]> {
    const directory = path.join(source, 'saves')
    const entries = await readdir(directory, { withFileTypes: true }).catch(() => [])
    const saves: SaveEntry[] = []
    for (const entry of entries) {
      if (!entry.isDirectory() || !safeDirectoryName(entry.name)) continue
      const savePath = path.join(directory, entry.name)
      const levelDat = path.join(savePath, 'level.dat')
      const info = await stat(levelDat).catch(() => null)
      if (!info) continue
      saves.push({ name: entry.name, size: await directorySize(savePath), lastModified: info.mtimeMs })
    }
    return saves.sort((left, right) => right.lastModified - left.lastModified)
  }

  private async resolveSource(sourcePath: string): Promise<string> {
    if (!path.isAbsolute(sourcePath)) {
      throw new AppError('VALIDATION', 'Choose an absolute game directory path.')
    }
    const directory = path.resolve(sourcePath)
    const info = await stat(directory).catch(() => null)
    if (!info || !info.isDirectory()) {
      throw new AppError('VALIDATION', 'The selected game directory does not exist.')
    }
    return directory
  }

  private async exists(target: string): Promise<boolean> {
    try {
      await stat(target)
      return true
    } catch {
      return false
    }
  }
}
