import {
  app,
  clipboard,
  dialog,
  ipcMain,
  shell,
  type BrowserWindow,
  type IpcMainEvent,
  type IpcMainInvokeEvent,
  type OpenDialogOptions
} from 'electron'
import path from 'node:path'
import { mkdir } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'
import type {
  AccountState,
  AppUpdateState,
  RefreshSkinResult,
  BootstrapData,
  GameDirectoryInfo,
  GameDirectorySelection,
  GameState,
  InstanceExportResult,
  InstanceImportResult,
  InstanceState,
  IpcResult,
  LocalModpackInstallResult,
  LocalModpackPreview,
  MigrationApplyInput,
  MigrationResult,
  MigrationSourceSummary,
  SaveState,
  JavaChooseResult,
  JavaScanResult,
  LaunchResult,
  OpenDirectoryKind,
  QuickInstanceResult,
  ServerState,
  SystemInfo,
  VersionManifest
} from '@shared/models'
import { IPC } from '@shared/ipc'
import {
  contentFolderSchema,
  clipboardWriteSchema,
  createInstanceSchema,
  externalUrlSchema,
  fabricLoaderRequestSchema,
  microsoftDeviceCodeRequestSchema,
  instanceIdSchema,
  cleanupRunSchema,
  curseForgeSearchSchema,
  curseForgeProjectSchema,
  curseForgeInstallSchema,
  curseForgeModpackInstallSchema,
  javaScanRequestSchema,
  launchRequestSchema,
  loaderVersionRequestSchema,
  localModpackInstallSchema,
  localModpackPathSchema,
  manifestRequestSchema,
  migrationApplySchema,
  modFileSchema,
  modToggleSchema,
  modrinthInstallSchema,
  modrinthModpackInstallSchema,
  modrinthModpackSearchSchema,
  modrinthProjectSchema,
  modrinthUpdateCheckSchema,
  modrinthApplyUpdatesSchema,
  modrinthSearchSchema,
  modrinthVersionsSchema,
  offlineProfileInputSchema,
  openDirectorySchema,
  packToggleSchema,
  renameInstanceSchema,
  saveBackupSchema,
  saveNameSchema,
  restoreSaveSchema,
  updateInstanceSchema,
  shaderPackSchema,
  saveServerSchema,
  serverIdSchema,
  setActiveInstanceSchema,
  ensureQuickInstanceSchema,
  setActiveProfileSchema,
  settingsPatchSchema
} from '@shared/schemas'
import { AppError, toIpcError } from './errors'
import type { AppPaths } from './services/paths'
import type { AppUpdateService } from './services/app-update-core'
import type { SettingsService } from './services/settings'
import type { JavaService } from './services/java'
import type { VersionService } from './services/versions'
import type { AccountService } from './services/accounts'
import type { GameService } from './services/game'
import type { GameDirectoryService } from './services/game-directory'
import type { InstanceService } from './services/instances'
import type { InstanceArchiveService } from './services/instance-archive'
import type { SaveBackupService } from './services/save-backups'
import type { ServerService } from './services/servers'
import type { FabricService } from './services/fabric'
import type { InstanceContentService } from './services/instance-content'
import type { ModrinthService } from './services/modrinth'
import type { MicrosoftAuthService } from './services/microsoft-auth'
import type { NeoForgeService } from './services/neoforge'
import type { ForgeService } from './services/forge'
import { pingServer } from './services/server-ping'
import type { ServerMetricsService } from './services/server-metrics'
import type { InstanceUsageService } from './services/instance-usage'
import type { InstanceCleanupService } from './services/instance-cleanup'
import type { CurseForgeService } from './services/curseforge'
import type { ModpackTrackerService } from './services/modpack-tracker'
import type { MediaAssetService } from './services/media-assets'
import { localModpackStatus } from './services/local-modpack'
import type { LocalModpackService } from './services/local-modpack'
import type { InstanceMigrationService } from './services/instance-migration'
import { logger } from './services/logger'
import { getMainWindow } from './window'

interface IpcServices {
  settings: SettingsService
  versions: VersionService
  java: JavaService
  accounts: AccountService
  microsoft: MicrosoftAuthService
  game: GameService
  gameDirectory: GameDirectoryService
  instances: InstanceService
  instanceArchive: InstanceArchiveService
  saveBackups: SaveBackupService
  instanceContent: InstanceContentService
  modrinth: ModrinthService
  servers: ServerService
  serverMetrics: ServerMetricsService
  instanceUsage: InstanceUsageService
  instanceCleanup: InstanceCleanupService
  curseforge: CurseForgeService
  modpackTracker: ModpackTrackerService
  mediaAssets: MediaAssetService
  appUpdate: AppUpdateService
  localModpack: LocalModpackService
  instanceMigration: InstanceMigrationService
  fabric: FabricService
  neoforge: NeoForgeService
  forge: ForgeService
  paths: AppPaths
}

function createSystemInfo(paths: AppPaths): SystemInfo {
  return {
    platform: process.platform,
    arch: process.arch,
    appVersion: app.getVersion(),
    electronVersion: process.versions.electron ?? 'unknown',
    chromeVersion: process.versions.chrome ?? 'unknown',
    nodeVersion: process.versions.node,
    locale: app.getLocale(),
    userDataPath: paths.userData,
    gameDirectory: paths.game,
    logsDirectory: paths.logs,
    isDev: !app.isPackaged
  }
}

function isTrustedSender(event: IpcMainEvent | IpcMainInvokeEvent): boolean {
  const window = getMainWindow()
  if (!window || window.isDestroyed()) return false
  if (event.sender !== window.webContents) return false

  const frame = event.senderFrame
  if (!frame || frame !== window.webContents.mainFrame) return false

  const url = frame.url
  const rendererFile = pathToFileURL(path.join(__dirname, '../renderer/index.html')).href

  if (url.split('#')[0] === rendererFile) return true

  const devServer = process.env.ELECTRON_RENDERER_URL
  if (devServer) {
    try {
      return new URL(url).origin === new URL(devServer).origin
    } catch {
      return false
    }
  }

  return false
}

function trustedWindow(event: IpcMainEvent | IpcMainInvokeEvent): BrowserWindow | null {
  return isTrustedSender(event) ? getMainWindow() : null
}

function validationError(message: string): AppError {
  return new AppError('VALIDATION', message)
}

export function registerIpc({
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
}: IpcServices): void {
  const handle = (
    channel: string,
    handler: (args: unknown[]) => Promise<unknown> | unknown
  ): void => {
    ipcMain.handle(channel, async (event, ...args): Promise<IpcResult<unknown>> => {
      if (!isTrustedSender(event)) {
        return {
          ok: false,
          error: { code: 'UNTRUSTED_SENDER', message: 'The request did not come from Glastra.' }
        }
      }

      try {
        return { ok: true, data: await handler(args) }
      } catch (error) {
        logger.error(`IPC handler failed: ${channel}`, { error })
        return { ok: false, error: toIpcError(error) }
      }
    })
  }

  handle(IPC.appBootstrap, (): BootstrapData => {
    return {
      settings: settings.get(),
      system: createSystemInfo(paths),
      hasCustomBackground: mediaAssets.hasCustomBackground()
    }
  })

  handle(IPC.appUpdateGetState, (): AppUpdateState => appUpdate.getState())
  handle(IPC.appUpdateCheck, (): Promise<AppUpdateState> => appUpdate.check())
  handle(IPC.appUpdateInstall, (): AppUpdateState => appUpdate.install())

  const chooseImageFile = async (kind: 'background' | 'cover'): Promise<string | null> => {
    const english = settings.get().language === 'en-US'
    const title =
      kind === 'background'
        ? english
          ? 'Choose a launcher background'
          : '选择启动器背景图'
        : english
          ? 'Choose an instance cover'
          : '选择实例封面'
    const window = getMainWindow()
    const options: OpenDialogOptions = {
      title,
      properties: ['openFile'],
      filters: [{ name: 'Images', extensions: ['png', 'jpg', 'jpeg'] }]
    }
    const result = window
      ? await dialog.showOpenDialog(window, options)
      : await dialog.showOpenDialog(options)
    return result.canceled ? null : result.filePaths[0] ?? null
  }

  handle(IPC.appCustomBackground, async (): Promise<string | null> => {
    return mediaAssets.customBackground()
  })

  handle(IPC.appChooseBackground, async (): Promise<string | null> => {
    const file = await chooseImageFile('background')
    if (!file) return null
    return mediaAssets.setCustomBackground(file)
  })

  handle(IPC.appRemoveBackground, async (): Promise<null> => {
    await mediaAssets.clearCustomBackground()
    return null
  })

  handle(IPC.appClipboardWrite, (args): null => {
    const parsed = clipboardWriteSchema.safeParse(args[0])
    if (!parsed.success) throw validationError('Invalid clipboard text.')
    clipboard.writeText(parsed.data.text)
    return null
  })

  handle(IPC.settingsUpdate, async (args) => {
    const parsed = settingsPatchSchema.safeParse(args[0])
    if (!parsed.success) throw validationError('Invalid settings update.')

    const patch = { ...parsed.data }
    const changesGameDirectory = Object.prototype.hasOwnProperty.call(patch, 'gameDirectory')

    if (changesGameDirectory && patch.gameDirectory != null) {
      patch.gameDirectory = await gameDirectory.normalize(patch.gameDirectory)
    }

    const updated = settings.update(patch)

    if (changesGameDirectory) {
      await gameDirectory.apply(updated.gameDirectory)
    }

    logger.info('Settings updated', patch)
    return updated
  })

  handle(IPC.versionsManifest, async (args) => {
    const parsed = manifestRequestSchema.safeParse(args[0])
    if (!parsed.success) throw validationError('Invalid manifest request.')

    const manifest: VersionManifest = await versions.getManifest(parsed.data ?? {})
    return manifest
  })

  handle(IPC.javaScan, async (args) => {
    const parsed = javaScanRequestSchema.safeParse(args[0])
    if (!parsed.success) throw validationError('Invalid Java scan request.')

    const result: JavaScanResult = await java.scan(parsed.data ?? {})
    return result
  })

  handle(IPC.javaChoose, async () => {
    const result: JavaChooseResult = await java.choose(getMainWindow())
    return result
  })

  handle(IPC.accountsGet, (): AccountState => accounts.getState())

  handle(IPC.accountsSaveOffline, (args): AccountState => {
    const parsed = offlineProfileInputSchema.safeParse(args[0])
    if (!parsed.success) throw validationError('Invalid offline profile.')

    return accounts.saveOffline(parsed.data)
  })

  handle(IPC.accountsSetActive, (args): AccountState => {
    const parsed = setActiveProfileSchema.safeParse(args[0])
    if (!parsed.success) throw validationError('Invalid profile selection.')

    return accounts.setActive(parsed.data.profileId)
  })

  handle(IPC.accountsRefreshSkin, async (args): Promise<RefreshSkinResult> => {
    const parsed = setActiveProfileSchema.safeParse(args[0])
    if (!parsed.success) throw validationError('Invalid profile selection.')

    return microsoft.refreshSkin(parsed.data.profileId)
  })

  handle(IPC.accountsStartMicrosoft, async () => microsoft.startDeviceCode())

  handle(IPC.accountsPollMicrosoft, async (args) => {
    const parsed = microsoftDeviceCodeRequestSchema.safeParse(args[0])
    if (!parsed.success) throw validationError('Invalid device code.')
    return microsoft.pollDeviceCode(parsed.data.deviceCode)
  })

  handle(IPC.instancesGet, (): InstanceState => instances.getState())

  handle(IPC.instancesCreate, async (args): Promise<InstanceState> => {
    const parsed = createInstanceSchema.safeParse(args[0])
    if (!parsed.success) throw validationError('Invalid instance.')
    const state = instances.create(parsed.data)
    instanceUsage.invalidate()
    return state
  })

  handle(IPC.instancesRename, async (args): Promise<InstanceState> => {
    const parsed = renameInstanceSchema.safeParse(args[0])
    if (!parsed.success) throw validationError('Invalid instance name.')
    return instances.rename(parsed.data)
  })

  handle(IPC.instancesUpdate, async (args): Promise<InstanceState> => {
    const parsed = updateInstanceSchema.safeParse(args[0])
    if (!parsed.success) throw validationError('Invalid instance update.')
    return instances.update(parsed.data)
  })

  handle(IPC.instancesRemove, async (args): Promise<InstanceState> => {
    const parsed = instanceIdSchema.safeParse(args[0])
    if (!parsed.success) throw validationError('Invalid instance.')
    const state = instances.remove(parsed.data.id)
    instanceUsage.invalidate()
    return state
  })

  handle(IPC.instancesDuplicate, async (args): Promise<InstanceState> => {
    const parsed = instanceIdSchema.safeParse(args[0])
    if (!parsed.success) throw validationError('Invalid instance.')
    const state = instances.duplicate(parsed.data.id)
    instanceUsage.invalidate()
    return state
  })

  const saveBackupsState = async (instanceId: string): Promise<SaveState> => ({
    saves: await saveBackups.listSaves(instanceId),
    backups: await saveBackups.listBackups(instanceId)
  })

  handle(IPC.instancesSaves, async (args): Promise<SaveState> => {
    const parsed = instanceIdSchema.safeParse(args[0])
    if (!parsed.success) throw validationError('Invalid instance.')
    return saveBackupsState(parsed.data.id)
  })

  handle(IPC.instancesBackupSave, async (args): Promise<SaveState> => {
    const parsed = saveNameSchema.safeParse(args[0])
    if (!parsed.success) throw validationError('Invalid save.')
    await saveBackups.backup(parsed.data.id, parsed.data.saveName)
    return saveBackupsState(parsed.data.id)
  })

  handle(IPC.instancesRestoreSave, async (args): Promise<SaveState> => {
    const parsed = restoreSaveSchema.safeParse(args[0])
    if (!parsed.success) throw validationError('Invalid instance.')

    // Restoring a listed backup needs no picker; the picker is only for
    // archives the user copied in from elsewhere.
    if (parsed.data.fileName) {
      const source = path.join(
        saveBackups.backupDirectory(parsed.data.id),
        path.basename(parsed.data.fileName)
      )
      await saveBackups.restore(parsed.data.id, source)
      return saveBackupsState(parsed.data.id)
    }

    const window = getMainWindow()
    const options: OpenDialogOptions = {
      title: 'Restore a world backup',
      properties: ['openFile'],
      filters: [{ name: 'World backup', extensions: ['zip'] }],
      defaultPath: saveBackups.backupDirectory(parsed.data.id)
    }
    const result = window
      ? await dialog.showOpenDialog(window, options)
      : await dialog.showOpenDialog(options)
    if (result.canceled || result.filePaths.length === 0) {
      return saveBackupsState(parsed.data.id)
    }

    await saveBackups.restore(parsed.data.id, result.filePaths[0]!)
    return saveBackupsState(parsed.data.id)
  })

  handle(IPC.instancesRemoveSaveBackup, async (args): Promise<SaveState> => {
    const parsed = saveBackupSchema.safeParse(args[0])
    if (!parsed.success) throw validationError('Invalid backup.')
    await saveBackups.removeBackup(parsed.data.id, parsed.data.fileName)
    return saveBackupsState(parsed.data.id)
  })

  handle(IPC.instancesOpenSaveBackups, async (args): Promise<null> => {
    const parsed = instanceIdSchema.safeParse(args[0])
    if (!parsed.success) throw validationError('Invalid instance.')
    const directory = saveBackups.backupDirectory(parsed.data.id)
    await mkdir(directory, { recursive: true })
    const failure = await shell.openPath(directory)
    if (failure) throw new AppError('FS', failure)
    return null
  })

  handle(IPC.instancesExport, async (args): Promise<InstanceExportResult> => {
    const parsed = instanceIdSchema.safeParse(args[0])
    if (!parsed.success) throw validationError('Invalid instance.')
    const instance = instances.getInstance(parsed.data.id)
    const window = getMainWindow()
    const options = {
      title: 'Export Glastra instance',
      defaultPath: path.join(
        app.getPath('documents'),
        `${instance.name.replace(/[<>:"/\\|?*]/g, '_')}.glastra.zip`
      ),
      filters: [{ name: 'Glastra instance', extensions: ['zip'] }]
    }
    const result = window
      ? await dialog.showSaveDialog(window, options)
      : await dialog.showSaveDialog(options)
    if (result.canceled || !result.filePath) return { canceled: true, path: null }

    await instanceArchive.export(parsed.data.id, result.filePath)
    return { canceled: false, path: result.filePath }
  })

  handle(IPC.instancesImport, async (): Promise<InstanceImportResult> => {
    const window = getMainWindow()
    const options: OpenDialogOptions = {
      title: 'Import Glastra instance',
      properties: ['openFile'],
      filters: [{ name: 'Glastra instance', extensions: ['zip'] }]
    }
    const result = window
      ? await dialog.showOpenDialog(window, options)
      : await dialog.showOpenDialog(options)
    if (result.canceled || result.filePaths.length === 0) {
      return { canceled: true, state: null }
    }

    return {
      canceled: false,
      state: await instanceArchive.import(result.filePaths[0]!)
    }
  })

  handle(IPC.instancesSetActive, async (args): Promise<InstanceState> => {
    const parsed = setActiveInstanceSchema.safeParse(args[0])
    if (!parsed.success) throw validationError('Invalid instance.')
    return instances.setActive(parsed.data.id)
  })

  handle(IPC.instancesEnsureQuick, async (args): Promise<QuickInstanceResult> => {
    const parsed = ensureQuickInstanceSchema.safeParse(args[0])
    if (!parsed.success) throw validationError('Invalid game version.')
    return instances.ensureQuick(parsed.data.versionId)
  })

  handle(IPC.instancesOpenDirectory, async (args) => {
    const parsed = instanceIdSchema.safeParse(args[0])
    if (!parsed.success) throw validationError('Invalid instance.')

    const failure = await shell.openPath(instances.getDirectory(parsed.data.id))
    if (failure) throw new AppError('FS', failure)
    return null
  })

  handle(IPC.instancesContent, async (args) => {
    const parsed = instanceIdSchema.safeParse(args[0])
    if (!parsed.success) throw validationError('Invalid instance.')
    return instanceContent.getContent(parsed.data.id)
  })

  handle(IPC.instancesSetModEnabled, async (args) => {
    const parsed = modToggleSchema.safeParse(args[0])
    if (!parsed.success) throw validationError('Invalid mod.')
    const result = await instanceContent.setModEnabled(
      parsed.data.id,
      parsed.data.fileName,
      parsed.data.enabled
    )
    instanceUsage.invalidate()
    return result
  })

  handle(IPC.instancesDeleteMod, async (args) => {
    const parsed = modFileSchema.safeParse(args[0])
    if (!parsed.success) throw validationError('Invalid mod.')
    const result = await instanceContent.deleteMod(parsed.data.id, parsed.data.fileName)
    instanceUsage.invalidate()
    return result
  })

  handle(IPC.instancesOpenContent, async (args) => {
    const parsed = contentFolderSchema.safeParse(args[0])
    if (!parsed.success) throw validationError('Invalid content folder.')
    const failure = await shell.openPath(
      instanceContent.folderPath(parsed.data.id, parsed.data.folder)
    )
    if (failure) throw new AppError('FS', failure)
    return null
  })

  handle(IPC.instancesSetResourcePack, async (args) => {
    const parsed = packToggleSchema.safeParse(args[0])
    if (!parsed.success) throw validationError('Invalid resource pack.')
    return instanceContent.setResourcePackEnabled(
      parsed.data.id,
      parsed.data.fileName,
      parsed.data.enabled
    )
  })

  handle(IPC.instancesSetShaderPack, async (args) => {
    const parsed = shaderPackSchema.safeParse(args[0])
    if (!parsed.success) throw validationError('Invalid shader pack.')
    return instanceContent.setShaderPack(parsed.data.id, parsed.data.fileName)
  })

  handle(IPC.serversGet, (): ServerState => servers.getState())

  handle(IPC.serversSave, async (args): Promise<ServerState> => {
    const parsed = saveServerSchema.safeParse(args[0])
    if (!parsed.success) throw validationError('Invalid server.')
    return servers.save(parsed.data)
  })

  handle(IPC.serversRemove, async (args): Promise<ServerState> => {
    const parsed = serverIdSchema.safeParse(args[0])
    if (!parsed.success) throw validationError('Invalid server.')
    const state = servers.remove(parsed.data.id)
    await serverMetrics.remove(parsed.data.id)
    return state
  })

  handle(IPC.serversPing, async (args) => {
    const parsed = serverIdSchema.safeParse(args[0])
    if (!parsed.success) throw validationError('Invalid server.')
    const server = servers.get(parsed.data.id)
    const status = await pingServer(server.host, server.port)
    if (status.online && status.latencyMs !== null) {
      await serverMetrics.record(server.id, status.latencyMs)
    }
    return status
  })

  handle(IPC.serversMetrics, async () => serverMetrics.getAll())

  handle(IPC.curseForgeSearch, async (args) => {
    const parsed = curseForgeSearchSchema.safeParse(args[0])
    if (!parsed.success) throw validationError('Invalid CurseForge search.')
    return curseforge.search(parsed.data.query, parsed.data.projectType, parsed.data.index ?? 0)
  })

  handle(IPC.curseForgeProject, async (args) => {
    const parsed = curseForgeProjectSchema.safeParse(args[0])
    if (!parsed.success) throw validationError('Invalid CurseForge project.')
    return curseforge.project(parsed.data.id)
  })

  handle(IPC.curseForgeInstall, async (args) => {
    const parsed = curseForgeInstallSchema.safeParse(args[0])
    if (!parsed.success) throw validationError('Invalid CurseForge install request.')
    const result = await curseforge.install(
      parsed.data.instanceId,
      parsed.data.projectId,
      parsed.data.fileId
    )
    instanceUsage.invalidate()
    return result
  })

  handle(IPC.instancesUsage, async () => instanceUsage.get())

  handle(IPC.instancesCover, async (args): Promise<string | null> => {
    const parsed = instanceIdSchema.safeParse(args[0])
    if (!parsed.success) throw validationError('Invalid instance.')
    return mediaAssets.instanceCover(parsed.data.id)
  })

  handle(IPC.instancesChooseCover, async (args): Promise<string | null> => {
    const parsed = instanceIdSchema.safeParse(args[0])
    if (!parsed.success) throw validationError('Invalid instance.')
    instances.getInstance(parsed.data.id)
    const file = await chooseImageFile('cover')
    if (!file) return null
    return mediaAssets.setInstanceCover(parsed.data.id, file)
  })

  handle(IPC.instancesRemoveCover, async (args): Promise<null> => {
    const parsed = instanceIdSchema.safeParse(args[0])
    if (!parsed.success) throw validationError('Invalid instance.')
    instances.getInstance(parsed.data.id)
    await mediaAssets.clearInstanceCover(parsed.data.id)
    return null
  })

  handle(IPC.instancesCleanupPreview, async (args) => {
    const parsed = instanceIdSchema.safeParse(args[0])
    if (!parsed.success) throw validationError('Invalid instance.')
    return instanceCleanup.preview(parsed.data.id)
  })

  handle(IPC.instancesCleanupRun, async (args) => {
    const parsed = cleanupRunSchema.safeParse(args[0])
    if (!parsed.success) throw validationError('Invalid cleanup request.')
    const result = await instanceCleanup.execute(parsed.data.id, parsed.data.kinds)
    instanceUsage.invalidate()
    return result
  })

  handle(IPC.fabricLoaderVersions, async (args) => {
    const parsed = fabricLoaderRequestSchema.safeParse(args[0])
    if (!parsed.success) throw validationError('Invalid Fabric loader request.')
    return fabric.loaderVersions(parsed.data.gameVersion)
  })

  handle(IPC.neoforgeLoaderVersions, async (args) => {
    const parsed = loaderVersionRequestSchema.safeParse(args[0])
    if (!parsed.success) throw validationError('Invalid NeoForge loader request.')
    return neoforge.loaderVersions(parsed.data.gameVersion)
  })

  handle(IPC.forgeLoaderVersions, async (args) => {
    const parsed = loaderVersionRequestSchema.safeParse(args[0])
    if (!parsed.success) throw validationError('Invalid Forge loader request.')
    return forge.loaderVersions(parsed.data.gameVersion)
  })

  handle(IPC.modrinthSearch, async (args) => {
    const parsed = modrinthSearchSchema.safeParse(args[0])
    if (!parsed.success) throw validationError('Invalid Modrinth search.')
    return modrinth.search(parsed.data)
  })

  handle(IPC.modrinthProject, async (args) => {
    const parsed = modrinthProjectSchema.safeParse(args[0])
    if (!parsed.success) throw validationError('Invalid Modrinth project.')
    return modrinth.project(parsed.data.projectId)
  })

  handle(IPC.modrinthVersions, async (args) => {
    const parsed = modrinthVersionsSchema.safeParse(args[0])
    if (!parsed.success) throw validationError('Invalid Modrinth versions request.')
    return modrinth.versions(parsed.data.instanceId, parsed.data.projectId)
  })

  handle(IPC.modrinthInstall, async (args) => {
    const parsed = modrinthInstallSchema.safeParse(args[0])
    if (!parsed.success) throw validationError('Invalid Modrinth install request.')
    return modrinth.install(parsed.data)
  })

  handle(IPC.modrinthSearchModpacks, async (args) => {
    const parsed = modrinthModpackSearchSchema.safeParse(args[0])
    if (!parsed.success) throw validationError('Invalid modpack search.')
    return modrinth.searchModpacks(parsed.data)
  })

  handle(IPC.modrinthModpackVersions, async (args) => {
    const parsed = modrinthProjectSchema.safeParse(args[0])
    if (!parsed.success) throw validationError('Invalid modpack request.')
    return modrinth.modpackVersions(parsed.data.projectId)
  })

  // Only one modpack install/update may run at a time; the controller lets the
  // renderer cancel it and is replaced whenever a new operation starts.
  let modpackAbort: AbortController | null = null
  const sendModpackProgress = (progress: unknown): void => {
    const window = getMainWindow()
    if (window && !window.isDestroyed()) {
      window.webContents.send(IPC.modrinthModpackProgress, progress)
    }
  }

  handle(IPC.modrinthInstallModpack, async (args) => {
    const parsed = modrinthModpackInstallSchema.safeParse(args[0])
    if (!parsed.success) throw validationError('Invalid modpack install request.')
    modpackAbort?.abort()
    const controller = new AbortController()
    modpackAbort = controller
    try {
      const result = await modrinth.installModpack(
        parsed.data,
        sendModpackProgress,
        controller.signal
      )
      instanceUsage.invalidate()
      return result
    } finally {
      if (modpackAbort === controller) modpackAbort = null
    }
  })

  handle(IPC.modrinthModpackUpdate, async (args) => {
    const parsed = modrinthUpdateCheckSchema.safeParse(args[0])
    if (!parsed.success) throw validationError('Invalid modpack update request.')
    const instanceId = parsed.data.instanceId
    const tracker = await modpackTracker
      .read(instances.getDirectory(instanceId))
      .catch(() => null)
    if (tracker?.source === 'local') {
      throw new AppError('VALIDATION', 'Local modpacks do not have an online update source.')
    }
    const backupInstance = instances.getInstance(instanceId)
    if (backupInstance.autoBackup !== false) {
      try {
        await saveBackups.autoBackup(instanceId)
      } catch (error) {
        logger.warn('Automatic world backup before modpack update failed', { error })
      }
    }
    modpackAbort?.abort()
    const controller = new AbortController()
    modpackAbort = controller
    try {
      const result =
        tracker?.source === 'curseforge'
          ? await curseforge.updateModpack(instanceId, sendModpackProgress, controller.signal)
          : await modrinth.updateModpack(instanceId, sendModpackProgress, controller.signal)
      instanceUsage.invalidate()
      return result
    } finally {
      if (modpackAbort === controller) modpackAbort = null
    }
  })

  handle(IPC.curseForgeInstallModpack, async (args) => {
    const parsed = curseForgeModpackInstallSchema.safeParse(args[0])
    if (!parsed.success) throw validationError('Invalid modpack install request.')
    modpackAbort?.abort()
    const controller = new AbortController()
    modpackAbort = controller
    try {
      const result = await curseforge.installModpack(
        parsed.data,
        sendModpackProgress,
        controller.signal
      )
      instanceUsage.invalidate()
      return result
    } finally {
      if (modpackAbort === controller) modpackAbort = null
    }
  })

  handle(IPC.modrinthModpackCancel, (): null => {
    modpackAbort?.abort()
    return null
  })

  handle(IPC.localModpackInspect, async (args): Promise<LocalModpackPreview> => {
    const parsed = localModpackPathSchema.safeParse(args[0])
    if (!parsed.success) throw validationError('Invalid modpack file.')
    return localModpack.inspect(parsed.data.path)
  })

  handle(IPC.localModpackInstall, async (args): Promise<LocalModpackInstallResult> => {
    const parsed = localModpackInstallSchema.safeParse(args[0])
    if (!parsed.success) throw validationError('Invalid modpack install request.')
    modpackAbort?.abort()
    const controller = new AbortController()
    modpackAbort = controller
    try {
      const result = await localModpack.install(
        parsed.data.path,
        parsed.data.name,
        sendModpackProgress,
        controller.signal
      )
      instanceUsage.invalidate()
      return result
    } finally {
      if (modpackAbort === controller) modpackAbort = null
    }
  })

  handle(IPC.migrationChooseSource, async (): Promise<string | null> => {
    const parent = getMainWindow()
    const options = {
      title:
        settings.get().language === 'zh-CN'
          ? '选择要迁移内容的游戏目录'
          : 'Choose a game directory to import from',
      defaultPath: gameDirectory.officialPath,
      properties: ['openDirectory' as const]
    }
    const result = parent
      ? await dialog.showOpenDialog(parent, options)
      : await dialog.showOpenDialog(options)
    return result.canceled || result.filePaths.length === 0 ? null : result.filePaths[0]!
  })

  handle(IPC.migrationInspect, async (args): Promise<MigrationSourceSummary> => {
    const parsed = localModpackPathSchema.safeParse(args[0])
    if (!parsed.success) throw validationError('Invalid source directory.')
    return instanceMigration.inspect(parsed.data.path)
  })

  handle(IPC.migrationApply, async (args): Promise<MigrationResult> => {
    const parsed = migrationApplySchema.safeParse(args[0])
    if (!parsed.success) throw validationError('Invalid migration request.')
    const result = await instanceMigration.apply(parsed.data as MigrationApplyInput)
    instanceUsage.invalidate()
    return result
  })

  handle(IPC.modrinthModpackStatus, async (args) => {
    const parsed = modrinthUpdateCheckSchema.safeParse(args[0])
    if (!parsed.success) throw validationError('Invalid modpack status request.')
    const instanceId = parsed.data.instanceId
    const tracker = await modpackTracker
      .read(instances.getDirectory(instanceId))
      .catch(() => null)
    if (tracker?.source === 'local') return localModpackStatus(tracker)
    if (tracker?.source === 'curseforge') {
      return curseforge.modpackStatus(instanceId)
    }
    return modrinth.modpackStatus(instanceId)
  })

  handle(IPC.modrinthCheckUpdates, async (args) => {
    const parsed = modrinthUpdateCheckSchema.safeParse(args[0])
    if (!parsed.success) throw validationError('Invalid update check request.')
    return modrinth.checkUpdates(parsed.data.instanceId, parsed.data.folders)
  })

  handle(IPC.modrinthApplyUpdates, async (args) => {
    const parsed = modrinthApplyUpdatesSchema.safeParse(args[0])
    if (!parsed.success) throw validationError('Invalid update request.')
    const result = await modrinth.applyUpdates(parsed.data.instanceId, parsed.data.projectIds)
    instanceUsage.invalidate()
    return result
  })

  handle(IPC.gameGetState, (): GameState => game.getState())

  handle(IPC.gameDirectoryInfo, async (): Promise<GameDirectoryInfo> => {
    return gameDirectory.getInfo()
  })

  handle(IPC.systemChooseGameDirectory, async (): Promise<GameDirectorySelection> => {
    return gameDirectory.choose(getMainWindow())
  })

  handle(IPC.gameLaunch, async (args): Promise<LaunchResult> => {
    const parsed = launchRequestSchema.safeParse(args[0])
    if (!parsed.success) throw validationError('Invalid launch request.')

    return game.launch(parsed.data.versionId, parsed.data.instanceId, parsed.data.serverId)
  })

  handle(IPC.gameStop, async () => {
    await game.stop()
    return null
  })

  handle(IPC.systemOpenDirectory, async (args) => {
    const parsed = openDirectorySchema.safeParse(args[0])
    if (!parsed.success) throw validationError('Unknown directory.')

    const directory = {
      game: paths.game,
      logs: paths.logs,
      data: paths.userData
    }[parsed.data as OpenDirectoryKind]

    const failure = await shell.openPath(directory)
    if (failure) throw new AppError('FS', failure)

    return null
  })

  handle(IPC.systemOpenExternal, async (args) => {
    const parsed = externalUrlSchema.safeParse(args[0])
    if (!parsed.success) throw validationError('Only https links can be opened.')

    await shell.openExternal(parsed.data)
    return null
  })

  ipcMain.handle(IPC.windowIsMaximized, (event): boolean => {
    const window = trustedWindow(event)
    return window?.isMaximized() ?? false
  })

  ipcMain.on(IPC.windowMinimize, (event) => {
    trustedWindow(event)?.minimize()
  })

  ipcMain.on(IPC.windowToggleMaximize, (event) => {
    const window = trustedWindow(event)
    if (!window) return
    if (window.isMaximized()) window.unmaximize()
    else window.maximize()
  })

  ipcMain.on(IPC.windowClose, (event) => {
    trustedWindow(event)?.close()
  })
}
