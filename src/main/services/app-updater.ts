import { app } from 'electron'
import { autoUpdater } from 'electron-updater'
import type { AppUpdateState } from '@shared/models'
import { logger } from './logger'
import { AppUpdateService, type UpdaterAdapter } from './app-update-core'

function formatUpdaterDetail(value: unknown): string {
  if (typeof value === 'string') return value
  if (value instanceof Error) return value.stack ?? value.message
  try {
    return JSON.stringify(value)
  } catch {
    return String(value)
  }
}

function createUpdaterLogger(): {
  info: (message?: unknown) => void
  warn: (message?: unknown) => void
  error: (message?: unknown) => void
  debug: (message?: string) => void
} {
  return {
    info: (message) => logger.info(`[updater] ${formatUpdaterDetail(message)}`),
    warn: (message) => logger.warn(`[updater] ${formatUpdaterDetail(message)}`),
    error: (message) => logger.error(`[updater] ${formatUpdaterDetail(message)}`),
    debug: (message) => logger.info(`[updater:debug] ${formatUpdaterDetail(message)}`)
  }
}

export interface AppUpdaterOptions {
  isGameBusy: () => boolean
  onChange: (state: AppUpdateState) => void
}

export function createAppUpdateService(options: AppUpdaterOptions): AppUpdateService {
  // `app-update.yml` is produced by electron-builder for packaged Windows
  // builds; development runs (and non-Windows builds) simply report disabled.
  const supported = app.isPackaged && process.platform === 'win32'
  autoUpdater.logger = createUpdaterLogger()

  return new AppUpdateService({
    currentVersion: app.getVersion(),
    supported,
    updater: autoUpdater as unknown as UpdaterAdapter,
    isGameBusy: options.isGameBusy,
    autoCheck: process.env.GLASTRA_DISABLE_AUTO_UPDATE !== '1',
    onChange: options.onChange,
    log: (message, detail) => {
      if (detail === undefined) logger.info(`[updater] ${message}`)
      else logger.info(`[updater] ${message}`, { detail: formatUpdaterDetail(detail) })
    }
  })
}
