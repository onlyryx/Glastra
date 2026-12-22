import { app, BrowserWindow, Menu, session } from 'electron'
import path from 'node:path'
import { IPC } from '@shared/ipc'
import { SettingsService } from './services/settings'
import { resolveAppPaths, setGameDirectory } from './services/paths'
import { initLogger, logger } from './services/logger'
import { VersionService } from './services/versions'
import { JavaService } from './services/java'
import { AccountService } from './services/accounts'
import { EncryptedMicrosoftTokenStore, MicrosoftAuthService } from './services/microsoft-auth'
import { GameService } from './services/game'
import { GameDirectoryService } from './services/game-directory'
import { InstanceService } from './services/instances'
import { ServerService } from './services/servers'
import { FabricService } from './services/fabric'
import { NeoForgeService } from './services/neoforge'
import { ForgeService } from './services/forge'
import { InstanceContentService } from './services/instance-content'
import { InstanceArchiveService } from './services/instance-archive'
import { SaveBackupService } from './services/save-backups'
import { ModpackTrackerService } from './services/modpack-tracker'
import { ServerMetricsService } from './services/server-metrics'
import { InstanceUsageService } from './services/instance-usage'
import { InstanceCleanupService } from './services/instance-cleanup'
import { CurseForgeService } from './services/curseforge'
import { MediaAssetService } from './services/media-assets'
import { createAppUpdateService } from './services/app-updater'
import { LocalModpackService } from './services/local-modpack'
import { InstanceMigrationService } from './services/instance-migration'
import { ModrinthService } from './services/modrinth'
import { createMirroredFetch } from './services/mirror'
import { registerIpc } from './ipc'
import { createMainWindow, getMainWindow } from './window'

app.setName('Glastra')

const userDataOverride = process.env.GLASTRA_USER_DATA?.trim()
if (userDataOverride) {
  app.setPath('userData', path.resolve(userDataOverride))
}

app.setAppUserModelId('com.glastra.launcher')

const singleInstance = app.requestSingleInstanceLock()

if (!singleInstance) {
  app.quit()
} else {
  app.on('second-instance', () => {
    const window = getMainWindow()
    if (!window) return
    if (window.isMinimized()) window.restore()
    window.focus()
  })

  app.whenReady().then(async () => {
    initLogger()

    const paths = resolveAppPaths()
    const settings = new SettingsService(path.join(paths.userData, 'settings.json'), app.getLocale())

    try {
      setGameDirectory(paths, settings.get().gameDirectory)
    } catch (error) {
      logger.warn('Configured game directory is unavailable; falling back to the default', { error })
      settings.update({ gameDirectory: null })
      setGameDirectory(paths, null)
    }

    const versions = new VersionService(
      paths.cache,
      app.getVersion(),
      () => settings.get().downloadSource
    )
    const mirroredFetch = createMirroredFetch(fetch, () => settings.get().downloadSource)
    const java = new JavaService(settings, paths.runtime)
    const accounts = new AccountService(path.join(paths.userData, 'accounts.json'))
    const microsoft = new MicrosoftAuthService(
      settings,
      accounts,
      new EncryptedMicrosoftTokenStore(path.join(paths.userData, 'microsoft-tokens.json'))
    )
    const gameDirectory = new GameDirectoryService(paths, app.getLocale())
    const instances = new InstanceService(
      path.join(paths.userData, 'instances.json'),
      path.join(paths.userData, 'instances')
    )
    const servers = new ServerService(path.join(paths.userData, 'servers.json'))
    const serverMetrics = new ServerMetricsService(path.join(paths.userData, 'server-metrics.json'))
    const instanceUsage = new InstanceUsageService(instances)
    const mediaAssets = new MediaAssetService(paths, instances)
    const instanceArchive = new InstanceArchiveService(instances)
    const saveBackups = new SaveBackupService(
      instances,
      path.join(paths.userData, 'backups')
    )
    const instanceContent = new InstanceContentService(instances)
    const instanceCleanup = new InstanceCleanupService(instances, instanceContent, saveBackups)
    const modpackTracker = new ModpackTrackerService()
    const curseforge = new CurseForgeService(
      settings,
      instances,
      instanceContent,
      modpackTracker,
      path.join(paths.userData, 'cache', 'curseforge'),
      mirroredFetch
    )
    const modrinth = new ModrinthService(
      instances,
      instanceContent,
      path.join(paths.userData, 'cache', 'modrinth'),
      modpackTracker,
      mirroredFetch,
      settings
    )
    const localModpack = new LocalModpackService(modrinth, curseforge)
    const instanceMigration = new InstanceMigrationService(instances)
    const fabric = new FabricService(() => paths.game, mirroredFetch)
    const neoforge = new NeoForgeService(
      () => paths.game,
      path.join(paths.userData, 'cache', 'neoforge'),
      mirroredFetch
    )
    const forge = new ForgeService(
      () => paths.game,
      path.join(paths.userData, 'cache', 'forge'),
      mirroredFetch
    )
    const game = new GameService({
      paths,
      versions,
      java,
      accounts,
      instances,
      servers,
      fabric,
      neoforge,
      forge,
      microsoft,
      settings,
      saveBackups,
      appVersion: app.getVersion(),
      getWindow: getMainWindow
    })
    const appUpdate = createAppUpdateService({
      isGameBusy: () => {
        const phase = game.getState().phase
        return (
          phase === 'checking' ||
          phase === 'downloading' ||
          phase === 'java' ||
          phase === 'launching' ||
          phase === 'running'
        )
      },
      onChange: (state) => {
        const window = getMainWindow()
        if (window && !window.isDestroyed()) {
          window.webContents.send(IPC.appUpdateStateChanged, state)
        }
      }
    })

    installApplicationMenu()
    registerIpc({
      settings,
      versions,
      java,
      accounts,
      microsoft,
      game,
      gameDirectory,
      instances,
      instanceArchive,
      saveBackups,
      instanceContent,
      modrinth,
      servers,
      serverMetrics,
      instanceUsage,
      instanceCleanup,
      curseforge,
      modpackTracker,
      mediaAssets,
      appUpdate,
      localModpack,
      instanceMigration,
      fabric,
      neoforge,
      forge,
      paths
    })
    configureSession()

    await createMainWindow(paths)
    appUpdate.start()
    app.on('before-quit', () => appUpdate.stop())

    logger.info('Glastra started', {
      version: app.getVersion(),
      electron: process.versions.electron,
      platform: `${process.platform}-${process.arch}`,
      userData: paths.userData,
      gameDirectory: paths.game
    })

    app.on('activate', async () => {
      if (BrowserWindow.getAllWindows().length === 0) {
        await createMainWindow(paths)
      }
    })
  })

  app.on('window-all-closed', () => {
    app.quit()
  })
}

function installApplicationMenu(): void {
  if (process.platform !== 'darwin') {
    Menu.setApplicationMenu(null)
    return
  }

  Menu.setApplicationMenu(
    Menu.buildFromTemplate([
      { role: 'appMenu' },
      { role: 'editMenu' },
      { role: 'viewMenu' },
      { role: 'windowMenu' }
    ])
  )
}

function configureSession(): void {
  session.defaultSession.setPermissionRequestHandler((_webContents, permission, callback) => {
    callback(permission === 'clipboard-sanitized-write')
  })

  session.defaultSession.setPermissionCheckHandler((_webContents, permission) => {
    return permission === 'clipboard-sanitized-write'
  })
}

process.on('uncaughtException', (error) => {
  logger.error('Uncaught exception', { error })
})

process.on('unhandledRejection', (reason) => {
  logger.error('Unhandled promise rejection', { error: reason })
})
