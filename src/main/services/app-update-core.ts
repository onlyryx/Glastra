import type { AppUpdateState } from '@shared/models'
import { AppError } from '../errors'

export interface UpdateProgress {
  total: number
  delta?: number
  transferred: number
  percent: number
  bytesPerSecond: number
}

export interface UpdateReleaseInfo {
  version: string
  releaseName?: string | null
  releaseNotes?: string | Array<{ version?: string; note?: string | null }> | null
  releaseDate?: string | Date | null
}

export interface UpdaterAdapter {
  autoDownload: boolean
  autoInstallOnAppQuit: boolean
  allowPrerelease: boolean
  allowDowngrade: boolean
  fullChangelog: boolean
  on(event: string, listener: (...args: any[]) => void): unknown
  checkForUpdates(): Promise<unknown>
  quitAndInstall(isSilent?: boolean, isForceRunAfter?: boolean): void
}

export interface AppUpdateOptions {
  currentVersion: string
  /** True only for packaged Windows builds with app-update.yml. */
  supported: boolean
  updater: UpdaterAdapter
  isGameBusy?: () => boolean
  autoCheck?: boolean
  autoCheckDelayMs?: number
  checkIntervalMs?: number
  installDelayMs?: number
  now?: () => number
  onChange?: (state: AppUpdateState) => void
  log?: (message: string, detail?: unknown) => void
}

const DEFAULT_AUTO_CHECK_DELAY_MS = 5000
const DEFAULT_CHECK_INTERVAL_MS = 6 * 60 * 60 * 1000
const DEFAULT_INSTALL_DELAY_MS = 400
const BUSY_STATUSES = new Set(['checking', 'available', 'downloading', 'downloaded', 'installing'])

export function updateReleaseNotes(
  notes: UpdateReleaseInfo['releaseNotes'] | undefined
): string | null {
  if (typeof notes === 'string') return notes.trim() || null
  if (!Array.isArray(notes)) return null
  const text = notes
    .map((entry) => `${entry.version ? `## ${entry.version}\n` : ''}${entry.note ?? ''}`.trim())
    .filter(Boolean)
    .join('\n\n')
  return text || null
}

function updateReleaseDate(value: UpdateReleaseInfo['releaseDate']): string | null {
  if (!value) return null
  const date = value instanceof Date ? value : new Date(value)
  return Number.isNaN(date.getTime()) ? String(value) : date.toISOString()
}

function updateErrorText(error: unknown): string {
  const raw =
    error instanceof Error && error.message
      ? error.message
      : typeof error === 'string' && error
        ? error
        : 'Update failed.'
  // electron-updater errors often include headers / stack details; keep the
  // state readable for the Settings card (the original error is still logged).
  const firstLine = raw.split(/\r?\n/, 1)[0]!.trim()
  return firstLine.length > 240 ? `${firstLine.slice(0, 239)}…` : firstLine || 'Update failed.'
}

function clampPercent(value: number): number {
  if (!Number.isFinite(value)) return 0
  return Math.min(100, Math.max(0, Math.round(value)))
}

/**
 * State machine around electron-updater. Kept free of Electron imports so the
 * update flow can be unit-tested with a small fake updater adapter.
 */
export class AppUpdateService {
  private state: AppUpdateState
  private initialTimer: NodeJS.Timeout | null = null
  private intervalTimer: NodeJS.Timeout | null = null
  private installTimer: NodeJS.Timeout | null = null

  constructor(private readonly options: AppUpdateOptions) {
    this.state = {
      status: options.supported ? 'idle' : 'disabled',
      supported: options.supported,
      currentVersion: options.currentVersion,
      latestVersion: null,
      releaseName: null,
      releaseNotes: null,
      releaseDate: null,
      percent: null,
      bytesPerSecond: null,
      transferred: null,
      total: null,
      error: null,
      checkedAt: null
    }

    const updater = options.updater
    updater.autoDownload = true
    updater.autoInstallOnAppQuit = true
    updater.allowPrerelease = false
    updater.allowDowngrade = false
    updater.fullChangelog = false
    this.bindEvents()
  }

  getState(): AppUpdateState {
    return { ...this.state }
  }

  private now(): number {
    return (this.options.now ?? Date.now)()
  }

  private log(message: string, detail?: unknown): void {
    this.options.log?.(message, detail)
  }

  private update(patch: Partial<AppUpdateState>): void {
    this.state = { ...this.state, ...patch }
    try {
      this.options.onChange?.(this.getState())
    } catch (error) {
      this.log('Update state listener failed', error)
    }
  }

  private bindEvents(): void {
    const updater = this.options.updater

    updater.on('checking-for-update', () => {
      if (!this.state.supported) return
      this.update({ status: 'checking', error: null })
    })

    updater.on('update-available', (info: UpdateReleaseInfo) => {
      this.log('Update available', info?.version)
      this.update({
        status: 'available',
        latestVersion: info?.version ?? null,
        releaseName: info?.releaseName ?? null,
        releaseNotes: updateReleaseNotes(info?.releaseNotes),
        releaseDate: updateReleaseDate(info?.releaseDate),
        error: null,
        checkedAt: this.now(),
        percent: 0,
        bytesPerSecond: null,
        transferred: 0,
        total: null
      })
    })

    updater.on('update-not-available', () => {
      this.update({
        status: 'not-available',
        latestVersion: null,
        releaseName: null,
        releaseNotes: null,
        releaseDate: null,
        error: null,
        checkedAt: this.now(),
        percent: null,
        bytesPerSecond: null,
        transferred: null,
        total: null
      })
    })

    updater.on('download-progress', (progress: UpdateProgress) => {
      this.update({
        status: 'downloading',
        percent: clampPercent(progress?.percent ?? 0),
        bytesPerSecond: progress?.bytesPerSecond ?? null,
        transferred: progress?.transferred ?? null,
        total: progress?.total ?? null,
        error: null
      })
    })

    updater.on('update-downloaded', (info: UpdateReleaseInfo) => {
      this.log('Update downloaded', info?.version)
      this.update({
        status: 'downloaded',
        latestVersion: info?.version ?? this.state.latestVersion,
        releaseName: info?.releaseName ?? this.state.releaseName,
        releaseNotes: updateReleaseNotes(info?.releaseNotes) ?? this.state.releaseNotes,
        releaseDate: updateReleaseDate(info?.releaseDate) ?? this.state.releaseDate,
        percent: 100,
        bytesPerSecond: null,
        transferred: this.state.total ?? this.state.transferred,
        error: null,
        checkedAt: this.state.checkedAt ?? this.now()
      })
    })

    updater.on('error', (error: unknown) => {
      this.log('Updater error', error)
      this.update({ status: 'error', error: updateErrorText(error), bytesPerSecond: null })
    })
  }

  start(): void {
    if (!this.state.supported || this.options.autoCheck === false) return
    if (this.initialTimer || this.intervalTimer) return

    this.initialTimer = setTimeout(() => {
      this.initialTimer = null
      void this.check()
    }, this.options.autoCheckDelayMs ?? DEFAULT_AUTO_CHECK_DELAY_MS)
    this.initialTimer.unref?.()

    this.intervalTimer = setInterval(
      () => void this.check(),
      this.options.checkIntervalMs ?? DEFAULT_CHECK_INTERVAL_MS
    )
    this.intervalTimer.unref?.()
  }

  stop(): void {
    if (this.initialTimer) clearTimeout(this.initialTimer)
    if (this.intervalTimer) clearInterval(this.intervalTimer)
    if (this.installTimer) clearTimeout(this.installTimer)
    this.initialTimer = null
    this.intervalTimer = null
    this.installTimer = null
  }

  async check(): Promise<AppUpdateState> {
    if (!this.state.supported) return this.getState()
    if (BUSY_STATUSES.has(this.state.status)) return this.getState()

    this.update({ status: 'checking', error: null })
    try {
      await this.options.updater.checkForUpdates()
    } catch (error) {
      this.log('Update check failed', error)
      this.update({ status: 'error', error: updateErrorText(error), checkedAt: this.now() })
    }
    return this.getState()
  }

  install(): AppUpdateState {
    if (this.state.status !== 'downloaded') {
      throw new AppError('VALIDATION', 'No downloaded update is ready to install.')
    }
    if (this.options.isGameBusy?.()) {
      throw new AppError('VALIDATION', 'Stop the running game before restarting to install the update.')
    }

    this.update({ status: 'installing', error: null })
    const updater = this.options.updater
    // Let the IPC response (and the "restarting" UI state) flush before quitting.
    this.installTimer = setTimeout(() => {
      this.installTimer = null
      try {
        updater.quitAndInstall(true, true)
      } catch (error) {
        this.log('quitAndInstall failed', error)
        this.update({ status: 'error', error: updateErrorText(error) })
      }
    }, this.options.installDelayMs ?? DEFAULT_INSTALL_DELAY_MS)
    this.installTimer.unref?.()

    return this.getState()
  }
}
