import { EventEmitter } from 'node:events'
import { describe, expect, it } from 'vitest'
import { AppUpdateService, type UpdaterAdapter } from '../../src/main/services/app-update-core'

class FakeUpdater extends EventEmitter {
  autoDownload = false
  autoInstallOnAppQuit = false
  allowPrerelease = true
  allowDowngrade = true
  fullChangelog = true
  checkCalls = 0
  downloads: Array<[boolean | undefined, boolean | undefined]> = []

  async checkForUpdates(): Promise<null> {
    this.checkCalls += 1
    this.emit('checking-for-update')
    return null
  }

  quitAndInstall(isSilent?: boolean, isForceRunAfter?: boolean): void {
    this.downloads.push([isSilent, isForceRunAfter])
  }
}

function createService(
  overrides: Partial<{
    supported: boolean
    isGameBusy: () => boolean
    autoCheck: boolean
    autoCheckDelayMs: number
    installDelayMs: number
  }> = {}
): { service: AppUpdateService; updater: FakeUpdater; changes: number[] } {
  const updater = new FakeUpdater()
  const changes: number[] = []
  const service = new AppUpdateService({
    currentVersion: '0.33.0',
    supported: overrides.supported ?? true,
    updater: updater as unknown as UpdaterAdapter,
    isGameBusy: overrides.isGameBusy,
    autoCheck: overrides.autoCheck,
    autoCheckDelayMs: overrides.autoCheckDelayMs,
    checkIntervalMs: 60_000,
    installDelayMs: overrides.installDelayMs ?? 0,
    onChange: () => changes.push(1)
  })
  return { service, updater, changes }
}

describe('AppUpdateService', () => {
  it('reports disabled and never contacts the updater in unsupported builds', async () => {
    const { service, updater } = createService({ supported: false })
    expect(service.getState()).toMatchObject({ status: 'disabled', supported: false })
    service.start()
    expect(await service.check()).toMatchObject({ status: 'disabled' })
    expect(updater.checkCalls).toBe(0)
  })

  it('tracks check → download → ready and installs silently', async () => {
    const { service, updater } = createService()
    expect(service.getState().status).toBe('idle')
    expect(updater.autoDownload).toBe(true)
    expect(updater.autoInstallOnAppQuit).toBe(true)
    expect(updater.allowPrerelease).toBe(false)

    const checking = service.check()
    updater.emit('update-available', {
      version: '0.34.0',
      releaseName: 'Glastra v0.34.0',
      releaseNotes: '## Notes\n- Fixed things',
      releaseDate: '2026-12-17T00:00:00.000Z'
    })
    expect((await checking).status).toBe('available')
    expect(service.getState()).toMatchObject({
      latestVersion: '0.34.0',
      releaseName: 'Glastra v0.34.0',
      releaseNotes: '## Notes\n- Fixed things'
    })

    updater.emit('download-progress', {
      total: 1000,
      transferred: 250,
      percent: 25,
      bytesPerSecond: 500
    })
    expect(service.getState()).toMatchObject({
      status: 'downloading',
      percent: 25,
      transferred: 250,
      total: 1000
    })

    updater.emit('update-downloaded', { version: '0.34.0' })
    expect(service.getState()).toMatchObject({
      status: 'downloaded',
      latestVersion: '0.34.0',
      percent: 100
    })

    expect(service.install().status).toBe('installing')
    await new Promise((resolve) => setTimeout(resolve, 20))
    expect(updater.downloads).toEqual([[true, true]])
  })

  it('reports up-to-date and surfaces updater errors', async () => {
    const { service, updater } = createService()
    updater.emit('update-not-available', { version: '0.33.0' })
    expect(service.getState()).toMatchObject({ status: 'not-available', latestVersion: null })
    expect(service.getState().checkedAt).toBeTypeOf('number')

    updater.emit('error', new Error('network unreachable'))
    expect(service.getState()).toMatchObject({ status: 'error', error: 'network unreachable' })
  })

  it('blocks installing while a game is running and rejects when nothing is downloaded', async () => {
    const { service, updater } = createService({ isGameBusy: () => true })
    expect(() => service.install()).toThrow(/No downloaded update/)
    updater.emit('update-downloaded', { version: '0.34.0' })
    expect(() => service.install()).toThrow(/Stop the running game/)
    expect(updater.downloads).toHaveLength(0)
  })

  it('runs an automatic check after the startup delay and can be stopped', async () => {
    const { service, updater } = createService({ autoCheckDelayMs: 15 })
    service.start()
    expect(updater.checkCalls).toBe(0)
    await new Promise((resolve) => setTimeout(resolve, 60))
    expect(updater.checkCalls).toBe(1)
    service.stop()
    await new Promise((resolve) => setTimeout(resolve, 40))
    expect(updater.checkCalls).toBe(1)
  })

  it('coalesces concurrent checks', async () => {
    const { service, updater } = createService()
    const first = service.check()
    const second = await service.check()
    expect(second.status).toBe('checking')
    updater.emit('update-not-available', { version: '0.33.0' })
    await first
    expect(updater.checkCalls).toBe(1)
  })
})
