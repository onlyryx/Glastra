import { contextBridge, ipcRenderer, webUtils, type IpcRendererEvent } from 'electron'
import { IPC } from '@shared/ipc'
import type {
  AccountState,
  AppSettings,
  AppUpdateState,
  BootstrapData,
  RefreshSkinResult,
  CreateInstanceInput,
  GameDirectoryInfo,
  GameDirectorySelection,
  GameState,
  GlastraApi,
  InstanceContent,
  InstanceContentFolder,
  InstanceExportResult,
  InstanceImportResult,
  InstanceUsage,
  CurseForgeInstallResult,
  CurseForgeProjectDetail,
  CurseForgeSearchResult,
  CurseForgeProjectType,
  CurseForgeModpackInstallResult,
  CurseForgeModpackInstallInput,
  CleanupResult,
  CleanupPreview,
  CleanupKind,
  InstanceState,
  IpcResult,
  JavaChooseResult,
  FabricLoaderVersion,
  JavaScanResult,
  LaunchResult,
  LocalModpackInstallResult,
  LocalModpackPreview,
  MigrationApplyInput,
  MigrationResult,
  MigrationSourceSummary,
  MicrosoftDeviceCode,
  MicrosoftLoginResult,
  ModrinthInstallInput,
  ModrinthInstallResult,
  ModrinthModpackInstallInput,
  ModrinthModpackInstallResult,
  ModrinthModpackSearchInput,
  ModrinthUpdateCheckResult,
  ModpackInstallProgress,
  ModpackStatus,
  ModpackUpdateResult,
  ModrinthProject,
  ModrinthSearchInput,
  ModrinthSearchResult,
  ModrinthVersion,
  QuickInstanceResult,
  RenameInstanceInput,
  UpdateInstanceInput,
  SaveOfflineProfileInput,
  SaveServerInput,
  SaveState,
  ServerState,
  ServerStatus,
  SettingsPatch,
  VersionManifest
} from '@shared/models'

const api: GlastraApi = {
  files: {
    pathForFile: (file: unknown): string => {
      try {
        return webUtils.getPathForFile(file as File)
      } catch {
        return ''
      }
    }
  },
  localModpack: {
    inspect: (filePath: string): Promise<IpcResult<LocalModpackPreview>> =>
      ipcRenderer.invoke(IPC.localModpackInspect, { path: filePath }),
    install: (input: { path: string; name?: string }): Promise<IpcResult<LocalModpackInstallResult>> =>
      ipcRenderer.invoke(IPC.localModpackInstall, input)
  },
  migration: {
    chooseSource: (): Promise<IpcResult<string | null>> =>
      ipcRenderer.invoke(IPC.migrationChooseSource),
    inspect: (sourcePath: string): Promise<IpcResult<MigrationSourceSummary>> =>
      ipcRenderer.invoke(IPC.migrationInspect, { path: sourcePath }),
    apply: (input: MigrationApplyInput): Promise<IpcResult<MigrationResult>> =>
      ipcRenderer.invoke(IPC.migrationApply, input)
  },
  updates: {
    getState: (): Promise<IpcResult<AppUpdateState>> => ipcRenderer.invoke(IPC.appUpdateGetState),
    check: (): Promise<IpcResult<AppUpdateState>> => ipcRenderer.invoke(IPC.appUpdateCheck),
    install: (): Promise<IpcResult<AppUpdateState>> => ipcRenderer.invoke(IPC.appUpdateInstall),
    onStateChange: (listener: (state: AppUpdateState) => void): (() => void) => {
      const handler = (_event: IpcRendererEvent, state: AppUpdateState): void => listener(state)
      ipcRenderer.on(IPC.appUpdateStateChanged, handler)
      return () => ipcRenderer.removeListener(IPC.appUpdateStateChanged, handler)
    }
  },
  clipboard: {
    // Sandboxed preloads cannot use Electron's clipboard module directly, so
    // writes are forwarded to the main process.
    writeText: (text: string): Promise<void> =>
      ipcRenderer.invoke(IPC.appClipboardWrite, { text }).then(() => undefined)
  },
  app: {
    bootstrap: (): Promise<IpcResult<BootstrapData>> => ipcRenderer.invoke(IPC.appBootstrap),
    customBackground: (): Promise<IpcResult<string | null>> =>
      ipcRenderer.invoke(IPC.appCustomBackground),
    chooseCustomBackground: (): Promise<IpcResult<string | null>> =>
      ipcRenderer.invoke(IPC.appChooseBackground),
    removeCustomBackground: (): Promise<IpcResult<null>> =>
      ipcRenderer.invoke(IPC.appRemoveBackground)
  },
  settings: {
    update: (patch: SettingsPatch): Promise<IpcResult<AppSettings>> =>
      ipcRenderer.invoke(IPC.settingsUpdate, patch)
  },
  versions: {
    manifest: (options?: { force?: boolean }): Promise<IpcResult<VersionManifest>> =>
      ipcRenderer.invoke(IPC.versionsManifest, options)
  },
  java: {
    scan: (options?: { force?: boolean }): Promise<IpcResult<JavaScanResult>> =>
      ipcRenderer.invoke(IPC.javaScan, options),
    choose: (): Promise<IpcResult<JavaChooseResult>> => ipcRenderer.invoke(IPC.javaChoose)
  },
  accounts: {
    get: (): Promise<IpcResult<AccountState>> => ipcRenderer.invoke(IPC.accountsGet),
    saveOffline: (input: SaveOfflineProfileInput): Promise<IpcResult<AccountState>> =>
      ipcRenderer.invoke(IPC.accountsSaveOffline, input),
    setActive: (profileId: string): Promise<IpcResult<AccountState>> =>
      ipcRenderer.invoke(IPC.accountsSetActive, { profileId }),
    refreshSkin: (profileId: string): Promise<IpcResult<RefreshSkinResult>> =>
      ipcRenderer.invoke(IPC.accountsRefreshSkin, { profileId }),
    startMicrosoft: (): Promise<IpcResult<MicrosoftDeviceCode>> =>
      ipcRenderer.invoke(IPC.accountsStartMicrosoft),
    pollMicrosoft: (deviceCode: string): Promise<IpcResult<MicrosoftLoginResult>> =>
      ipcRenderer.invoke(IPC.accountsPollMicrosoft, { deviceCode })
  },
  game: {
    getState: (): Promise<IpcResult<GameState>> => ipcRenderer.invoke(IPC.gameGetState),
    directoryInfo: (): Promise<IpcResult<GameDirectoryInfo>> =>
      ipcRenderer.invoke(IPC.gameDirectoryInfo),
    launch: (
      versionId: string,
      instanceId?: string,
      serverId?: string
    ): Promise<IpcResult<LaunchResult>> =>
      ipcRenderer.invoke(IPC.gameLaunch, { versionId, instanceId, serverId }),
    stop: (): Promise<IpcResult<null>> => ipcRenderer.invoke(IPC.gameStop),
    onStateChange: (listener: (state: GameState) => void): (() => void) => {
      const handler = (_event: IpcRendererEvent, state: GameState): void => listener(state)
      ipcRenderer.on(IPC.gameStateChanged, handler)
      return () => ipcRenderer.removeListener(IPC.gameStateChanged, handler)
    }
  },
  fabric: {
    loaderVersions: (gameVersion: string): Promise<IpcResult<FabricLoaderVersion[]>> =>
      ipcRenderer.invoke(IPC.fabricLoaderVersions, { gameVersion })
  },
  neoforge: {
    loaderVersions: (gameVersion: string): Promise<IpcResult<string[]>> =>
      ipcRenderer.invoke(IPC.neoforgeLoaderVersions, { gameVersion })
  },
  forge: {
    loaderVersions: (gameVersion: string): Promise<IpcResult<string[]>> =>
      ipcRenderer.invoke(IPC.forgeLoaderVersions, { gameVersion })
  },
  modrinth: {
    search: (input: ModrinthSearchInput): Promise<IpcResult<ModrinthSearchResult>> =>
      ipcRenderer.invoke(IPC.modrinthSearch, input),
    project: (projectId: string): Promise<IpcResult<ModrinthProject>> =>
      ipcRenderer.invoke(IPC.modrinthProject, { projectId }),
    versions: (
      instanceId: string,
      projectId: string
    ): Promise<IpcResult<ModrinthVersion[]>> =>
      ipcRenderer.invoke(IPC.modrinthVersions, { instanceId, projectId }),
    install: (input: ModrinthInstallInput): Promise<IpcResult<ModrinthInstallResult>> =>
      ipcRenderer.invoke(IPC.modrinthInstall, input),
    searchModpacks: (
      input: ModrinthModpackSearchInput
    ): Promise<IpcResult<ModrinthSearchResult>> =>
      ipcRenderer.invoke(IPC.modrinthSearchModpacks, input),
    modpackVersions: (projectId: string): Promise<IpcResult<ModrinthVersion[]>> =>
      ipcRenderer.invoke(IPC.modrinthModpackVersions, { projectId }),
    installModpack: (
      input: ModrinthModpackInstallInput
    ): Promise<IpcResult<ModrinthModpackInstallResult>> =>
      ipcRenderer.invoke(IPC.modrinthInstallModpack, input),
    checkUpdates: (
      instanceId: string,
      folders?: InstanceContentFolder[]
    ): Promise<IpcResult<ModrinthUpdateCheckResult>> =>
      ipcRenderer.invoke(IPC.modrinthCheckUpdates, {
        instanceId,
        ...(folders ? { folders } : {})
      }),
    applyUpdates: (
      instanceId: string,
      projectIds: string[]
    ): Promise<IpcResult<InstanceContent>> =>
      ipcRenderer.invoke(IPC.modrinthApplyUpdates, { instanceId, projectIds }),
    modpackStatus: (instanceId: string): Promise<IpcResult<ModpackStatus>> =>
      ipcRenderer.invoke(IPC.modrinthModpackStatus, { instanceId }),
    updateModpack: (instanceId: string): Promise<IpcResult<ModpackUpdateResult>> =>
      ipcRenderer.invoke(IPC.modrinthModpackUpdate, { instanceId }),
    cancelModpack: (): Promise<IpcResult<null>> =>
      ipcRenderer.invoke(IPC.modrinthModpackCancel),
    onModpackProgress: (listener: (progress: ModpackInstallProgress) => void): (() => void) => {
      const handler = (_event: IpcRendererEvent, progress: ModpackInstallProgress): void =>
        listener(progress)
      ipcRenderer.on(IPC.modrinthModpackProgress, handler)
      return () => ipcRenderer.removeListener(IPC.modrinthModpackProgress, handler)
    }
  },
  servers: {
    get: (): Promise<IpcResult<ServerState>> => ipcRenderer.invoke(IPC.serversGet),
    save: (input: SaveServerInput): Promise<IpcResult<ServerState>> =>
      ipcRenderer.invoke(IPC.serversSave, input),
    remove: (id: string): Promise<IpcResult<ServerState>> =>
      ipcRenderer.invoke(IPC.serversRemove, { id }),
    ping: (id: string): Promise<IpcResult<ServerStatus>> =>
      ipcRenderer.invoke(IPC.serversPing, { id }),
    metrics: (): Promise<IpcResult<Record<string, number[]>>> =>
      ipcRenderer.invoke(IPC.serversMetrics)
  },
  curseforge: {
    search: (input: {
      query: string
      projectType: CurseForgeProjectType
      index?: number
    }): Promise<IpcResult<CurseForgeSearchResult>> =>
      ipcRenderer.invoke(IPC.curseForgeSearch, input),
    project: (id: number): Promise<IpcResult<CurseForgeProjectDetail>> =>
      ipcRenderer.invoke(IPC.curseForgeProject, { id }),
    install: (input: {
      instanceId: string
      projectId: number
      fileId: number
    }): Promise<IpcResult<CurseForgeInstallResult>> =>
      ipcRenderer.invoke(IPC.curseForgeInstall, input),
    installModpack: (
      input: CurseForgeModpackInstallInput
    ): Promise<IpcResult<CurseForgeModpackInstallResult>> =>
      ipcRenderer.invoke(IPC.curseForgeInstallModpack, input)
  },
  instances: {
    get: (): Promise<IpcResult<InstanceState>> => ipcRenderer.invoke(IPC.instancesGet),
    create: (input: CreateInstanceInput): Promise<IpcResult<InstanceState>> =>
      ipcRenderer.invoke(IPC.instancesCreate, input),
    rename: (input: RenameInstanceInput): Promise<IpcResult<InstanceState>> =>
      ipcRenderer.invoke(IPC.instancesRename, input),
    update: (input: UpdateInstanceInput): Promise<IpcResult<InstanceState>> =>
      ipcRenderer.invoke(IPC.instancesUpdate, input),
    remove: (id: string): Promise<IpcResult<InstanceState>> =>
      ipcRenderer.invoke(IPC.instancesRemove, { id }),
    duplicate: (id: string): Promise<IpcResult<InstanceState>> =>
      ipcRenderer.invoke(IPC.instancesDuplicate, { id }),
    exportArchive: (id: string): Promise<IpcResult<InstanceExportResult>> =>
      ipcRenderer.invoke(IPC.instancesExport, { id }),
    importArchive: (): Promise<IpcResult<InstanceImportResult>> =>
      ipcRenderer.invoke(IPC.instancesImport),
    usage: (): Promise<IpcResult<InstanceUsage>> => ipcRenderer.invoke(IPC.instancesUsage),
    cleanupPreview: (id: string): Promise<IpcResult<CleanupPreview>> =>
      ipcRenderer.invoke(IPC.instancesCleanupPreview, { id }),
    cleanupRun: (input: {
      id: string
      kinds: CleanupKind[]
    }): Promise<IpcResult<CleanupResult>> =>
      ipcRenderer.invoke(IPC.instancesCleanupRun, input),
    cover: (id: string): Promise<IpcResult<string | null>> =>
      ipcRenderer.invoke(IPC.instancesCover, { id }),
    chooseCover: (id: string): Promise<IpcResult<string | null>> =>
      ipcRenderer.invoke(IPC.instancesChooseCover, { id }),
    removeCover: (id: string): Promise<IpcResult<null>> =>
      ipcRenderer.invoke(IPC.instancesRemoveCover, { id }),
    setActive: (id: string | null): Promise<IpcResult<InstanceState>> =>
      ipcRenderer.invoke(IPC.instancesSetActive, { id }),
    ensureQuick: (versionId: string): Promise<IpcResult<QuickInstanceResult>> =>
      ipcRenderer.invoke(IPC.instancesEnsureQuick, { versionId }),
    openDirectory: (id: string): Promise<IpcResult<null>> =>
      ipcRenderer.invoke(IPC.instancesOpenDirectory, { id }),
    content: (id: string): Promise<IpcResult<InstanceContent>> =>
      ipcRenderer.invoke(IPC.instancesContent, { id }),
    saves: (id: string): Promise<IpcResult<SaveState>> =>
      ipcRenderer.invoke(IPC.instancesSaves, { id }),
    backupSave: (id: string, saveName: string): Promise<IpcResult<SaveState>> =>
      ipcRenderer.invoke(IPC.instancesBackupSave, { id, saveName }),
    restoreSave: (id: string, fileName?: string): Promise<IpcResult<SaveState>> =>
      ipcRenderer.invoke(IPC.instancesRestoreSave, { id, ...(fileName ? { fileName } : {}) }),
    removeSaveBackup: (id: string, fileName: string): Promise<IpcResult<SaveState>> =>
      ipcRenderer.invoke(IPC.instancesRemoveSaveBackup, { id, fileName }),
    openSaveBackups: (id: string): Promise<IpcResult<null>> =>
      ipcRenderer.invoke(IPC.instancesOpenSaveBackups, { id }),
    setModEnabled: (
      id: string,
      fileName: string,
      enabled: boolean
    ): Promise<IpcResult<InstanceContent>> =>
      ipcRenderer.invoke(IPC.instancesSetModEnabled, { id, fileName, enabled }),
    deleteMod: (id: string, fileName: string): Promise<IpcResult<InstanceContent>> =>
      ipcRenderer.invoke(IPC.instancesDeleteMod, { id, fileName }),
    openContentFolder: (
      id: string,
      folder: InstanceContentFolder
    ): Promise<IpcResult<null>> =>
      ipcRenderer.invoke(IPC.instancesOpenContent, { id, folder }),
    setResourcePackEnabled: (
      id: string,
      fileName: string,
      enabled: boolean
    ): Promise<IpcResult<InstanceContent>> =>
      ipcRenderer.invoke(IPC.instancesSetResourcePack, { id, fileName, enabled }),
    setShaderPack: (
      id: string,
      fileName: string | null
    ): Promise<IpcResult<InstanceContent>> =>
      ipcRenderer.invoke(IPC.instancesSetShaderPack, { id, fileName })
  },
  system: {
    chooseGameDirectory: (): Promise<IpcResult<GameDirectorySelection>> =>
      ipcRenderer.invoke(IPC.systemChooseGameDirectory),
    openDirectory: (kind): Promise<IpcResult<null>> =>
      ipcRenderer.invoke(IPC.systemOpenDirectory, kind),
    openExternal: (url: string): Promise<IpcResult<null>> =>
      ipcRenderer.invoke(IPC.systemOpenExternal, url)
  },
  window: {
    minimize: (): void => ipcRenderer.send(IPC.windowMinimize),
    toggleMaximize: (): void => ipcRenderer.send(IPC.windowToggleMaximize),
    close: (): void => ipcRenderer.send(IPC.windowClose),
    isMaximized: (): Promise<boolean> => ipcRenderer.invoke(IPC.windowIsMaximized),
    onMaximizedChange: (listener: (value: boolean) => void): (() => void) => {
      const handler = (_event: IpcRendererEvent, value: boolean): void => listener(value)
      ipcRenderer.on(IPC.windowMaximizedChanged, handler)
      return () => ipcRenderer.removeListener(IPC.windowMaximizedChanged, handler)
    }
  }
}

contextBridge.exposeInMainWorld('glastra', api)
