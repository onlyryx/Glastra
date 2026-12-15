import { dialog, type BrowserWindow } from 'electron'
import { mkdir, readdir, stat } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import type { GameDirectoryInfo, GameDirectorySelection } from '@shared/models'
import { AppError } from '../errors'
import { officialMinecraftDirectory, type AppPaths } from './paths'

async function isDirectory(target: string): Promise<boolean> {
  try {
    return (await stat(target)).isDirectory()
  } catch {
    return false
  }
}

async function hasFile(target: string): Promise<boolean> {
  try {
    const info = await stat(target)
    return info.isFile() && info.size > 0
  } catch {
    return false
  }
}

function samePath(left: string, right: string): boolean {
  const normalize = process.platform === 'win32'
    ? (value: string): string => path.resolve(value).toLowerCase()
    : (value: string): string => path.resolve(value)

  return normalize(left) === normalize(right)
}

export class GameDirectoryService {
  readonly officialPath: string

  constructor(
    private readonly paths: AppPaths,
    private readonly locale: string = 'zh-CN'
  ) {
    this.officialPath = officialMinecraftDirectory(process.platform, process.env, os.homedir())
  }

  async getInfo(): Promise<GameDirectoryInfo> {
    const current = this.paths.game
    const exists = await isDirectory(current)
    const officialExists = await isDirectory(this.officialPath)
    const installedVersionIds = exists ? await this.scanInstalledVersions(current) : []

    return {
      path: current,
      exists,
      isDefault: samePath(current, this.paths.defaultGame),
      isOfficial: samePath(current, this.officialPath),
      officialPath: this.officialPath,
      officialExists,
      installedVersionIds,
      hasAssets: await isDirectory(path.join(current, 'assets')),
      hasLibraries: await isDirectory(path.join(current, 'libraries'))
    }
  }

  async apply(configured: string | null): Promise<GameDirectoryInfo> {
    const directory = await this.resolveDirectory(configured)
    await mkdir(directory, { recursive: true })
    this.paths.game = directory
    return this.getInfo()
  }

  async normalize(configured: string | null): Promise<string | null> {
    if (configured === null) return null
    return this.resolveDirectory(configured)
  }

  async choose(parentWindow: BrowserWindow | null): Promise<GameDirectorySelection> {
    const options = {
      title: this.locale.startsWith('zh') ? '选择 .minecraft 文件夹' : 'Select .minecraft folder',
      defaultPath: this.paths.game,
      properties: ['openDirectory' as const, 'createDirectory' as const]
    }

    const result = parentWindow
      ? await dialog.showOpenDialog(parentWindow, options)
      : await dialog.showOpenDialog(options)

    if (result.canceled || result.filePaths.length === 0) {
      return { canceled: true }
    }

    return { canceled: false, path: path.resolve(result.filePaths[0]!) }
  }

  private async resolveDirectory(configured: string | null): Promise<string> {
    if (configured === null) {
      return path.resolve(this.paths.defaultGame)
    }

    if (!path.isAbsolute(configured)) {
      throw new AppError('VALIDATION', 'The game directory must be an absolute path.')
    }

    const directory = path.resolve(configured)
    if (!(await isDirectory(directory))) {
      throw new AppError('VALIDATION', 'The selected game directory does not exist.')
    }

    return directory
  }

  private async scanInstalledVersions(gameDirectory: string): Promise<string[]> {
    const versionsDir = path.join(gameDirectory, 'versions')
    let entries

    try {
      entries = await readdir(versionsDir, { withFileTypes: true })
    } catch {
      return []
    }

    const installed: string[] = []
    for (const entry of entries.slice(0, 500)) {
      if (!entry.isDirectory()) continue

      const versionDir = path.join(versionsDir, entry.name)
      const json = path.join(versionDir, `${entry.name}.json`)
      const jar = path.join(versionDir, `${entry.name}.jar`)

      if ((await hasFile(json)) && (await hasFile(jar))) {
        installed.push(entry.name)
      }
    }

    return installed.sort((left, right) => left.localeCompare(right))
  }
}
