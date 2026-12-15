import { app } from 'electron'
import { mkdirSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'

export interface AppPaths {
  userData: string
  game: string
  defaultGame: string
  logs: string
  cache: string
  runtime: string
}

export function resolveAppPaths(): AppPaths {
  const userData = app.getPath('userData')
  const defaultGame = path.join(userData, 'minecraft')
  const cache = path.join(userData, 'cache')
  const runtime = path.join(userData, 'runtime')
  const logs = app.getPath('logs')

  for (const directory of [userData, defaultGame, cache, runtime, logs]) {
    mkdirSync(directory, { recursive: true })
  }

  return { userData, game: defaultGame, defaultGame, logs, cache, runtime }
}

/**
 * The official launcher's data directory. Kept pure so it can be unit tested.
 * Windows uses %APPDATA%\.minecraft, macOS uses Application Support/minecraft,
 * Linux uses ~/.minecraft.
 */
export function officialMinecraftDirectory(
  platform: NodeJS.Platform = process.platform,
  env: NodeJS.ProcessEnv = process.env,
  homeDir: string = os.homedir()
): string {
  if (platform === 'win32') {
    const roaming = env.APPDATA?.trim() || path.join(homeDir, 'AppData', 'Roaming')
    return path.join(roaming, '.minecraft')
  }

  if (platform === 'darwin') {
    return path.join(homeDir, 'Library', 'Application Support', 'minecraft')
  }

  return path.join(homeDir, '.minecraft')
}

export function setGameDirectory(paths: AppPaths, configured: string | null): string {
  const directory = configured ? path.resolve(configured) : paths.defaultGame
  mkdirSync(directory, { recursive: true })
  paths.game = directory
  return directory
}
