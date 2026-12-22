import type {
  AccountState,
  AppSettings,
  AppUpdateState,
  BootstrapData,
  RefreshSkinResult,
  CreateInstanceInput,
  FabricLoaderVersion,
  GameDirectoryInfo,
  GameDirectorySelection,
  GameState,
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
  JavaScanResult,
  LaunchResult,
  LocalModpackInstallResult,
  LocalModpackPreview,
  MigrationApplyInput,
  MigrationResult,
  MigrationSourceSummary,
  MicrosoftDeviceCode,
  MicrosoftLoginResult,
  ModpackInstallProgress,
  ModpackStatus,
  ModpackUpdateResult,
  ModrinthInstallInput,
  ModrinthInstallResult,
  ModrinthModpackInstallInput,
  ModrinthModpackInstallResult,
  ModrinthModpackSearchInput,
  ModrinthUpdateCheckResult,
  ModrinthProject,
  ModrinthSearchInput,
  ModrinthSearchResult,
  ModrinthVersion,
  OpenDirectoryKind,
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

export class ApiError extends Error {
  constructor(
    readonly code: string,
    message: string
  ) {
    super(message)
    this.name = 'ApiError'
  }
}

export async function unwrap<T>(result: Promise<IpcResult<T>>): Promise<T> {
  const response = await result

  if (!response.ok) {
    throw new ApiError(response.error.code, response.error.message)
  }

  return response.data
}

export const api = {
  files: {
    pathForFile: (file: File): string => window.glastra.files.pathForFile(file)
  },
  localModpack: {
    inspect: (filePath: string): Promise<LocalModpackPreview> =>
      unwrap(window.glastra.localModpack.inspect(filePath)),
    install: (input: { path: string; name?: string }): Promise<LocalModpackInstallResult> =>
      unwrap(window.glastra.localModpack.install(input))
  },
  migration: {
    chooseSource: (): Promise<string | null> => unwrap(window.glastra.migration.chooseSource()),
    inspect: (sourcePath: string): Promise<MigrationSourceSummary> =>
      unwrap(window.glastra.migration.inspect(sourcePath)),
    apply: (input: MigrationApplyInput): Promise<MigrationResult> =>
      unwrap(window.glastra.migration.apply(input))
  },
  updates: {
    getState: (): Promise<AppUpdateState> => unwrap(window.glastra.updates.getState()),
    check: (): Promise<AppUpdateState> => unwrap(window.glastra.updates.check()),
    install: (): Promise<AppUpdateState> => unwrap(window.glastra.updates.install()),
    onStateChange: (listener: (state: AppUpdateState) => void): (() => void) =>
      window.glastra.updates.onStateChange(listener)
  },
  clipboard: {
    writeText: (text: string): Promise<void> => window.glastra.clipboard.writeText(text)
  },
  bootstrap: (): Promise<BootstrapData> => unwrap(window.glastra.app.bootstrap()),
  customBackground: (): Promise<string | null> =>
    unwrap(window.glastra.app.customBackground()),
  chooseCustomBackground: (): Promise<string | null> =>
    unwrap(window.glastra.app.chooseCustomBackground()),
  removeCustomBackground: (): Promise<null> =>
    unwrap(window.glastra.app.removeCustomBackground()),
  updateSettings: (patch: SettingsPatch): Promise<AppSettings> =>
    unwrap(window.glastra.settings.update(patch)),
  manifest: (force = false): Promise<VersionManifest> =>
    unwrap(window.glastra.versions.manifest({ force })),
  scanJava: (force = false): Promise<JavaScanResult> =>
    unwrap(window.glastra.java.scan({ force })),
  chooseJava: (): Promise<JavaChooseResult> => unwrap(window.glastra.java.choose()),
  accounts: {
    get: (): Promise<AccountState> => unwrap(window.glastra.accounts.get()),
    saveOffline: (input: SaveOfflineProfileInput): Promise<AccountState> =>
      unwrap(window.glastra.accounts.saveOffline(input)),
    setActive: (profileId: string): Promise<AccountState> =>
      unwrap(window.glastra.accounts.setActive(profileId)),
    refreshSkin: (profileId: string): Promise<RefreshSkinResult> =>
      unwrap(window.glastra.accounts.refreshSkin(profileId)),
    startMicrosoft: (): Promise<MicrosoftDeviceCode> =>
      unwrap(window.glastra.accounts.startMicrosoft()),
    pollMicrosoft: (deviceCode: string): Promise<MicrosoftLoginResult> =>
      unwrap(window.glastra.accounts.pollMicrosoft(deviceCode))
  },
  game: {
    getState: (): Promise<GameState> => unwrap(window.glastra.game.getState()),
    directoryInfo: (): Promise<GameDirectoryInfo> =>
      unwrap(window.glastra.game.directoryInfo()),
    launch: (versionId: string, instanceId?: string, serverId?: string): Promise<LaunchResult> =>
      unwrap(window.glastra.game.launch(versionId, instanceId, serverId)),
    stop: (): Promise<null> => unwrap(window.glastra.game.stop())
  },
  fabric: {
    loaderVersions: (gameVersion: string): Promise<FabricLoaderVersion[]> =>
      unwrap(window.glastra.fabric.loaderVersions(gameVersion))
  },
  neoforge: {
    loaderVersions: (gameVersion: string): Promise<string[]> =>
      unwrap(window.glastra.neoforge.loaderVersions(gameVersion))
  },
  forge: {
    loaderVersions: (gameVersion: string): Promise<string[]> =>
      unwrap(window.glastra.forge.loaderVersions(gameVersion))
  },
  modrinth: {
    search: (input: ModrinthSearchInput): Promise<ModrinthSearchResult> =>
      unwrap(window.glastra.modrinth.search(input)),
    project: (projectId: string): Promise<ModrinthProject> =>
      unwrap(window.glastra.modrinth.project(projectId)),
    versions: (instanceId: string, projectId: string): Promise<ModrinthVersion[]> =>
      unwrap(window.glastra.modrinth.versions(instanceId, projectId)),
    install: (input: ModrinthInstallInput): Promise<ModrinthInstallResult> =>
      unwrap(window.glastra.modrinth.install(input)),
    searchModpacks: (input: ModrinthModpackSearchInput): Promise<ModrinthSearchResult> =>
      unwrap(window.glastra.modrinth.searchModpacks(input)),
    modpackVersions: (projectId: string): Promise<ModrinthVersion[]> =>
      unwrap(window.glastra.modrinth.modpackVersions(projectId)),
    installModpack: (
      input: ModrinthModpackInstallInput
    ): Promise<ModrinthModpackInstallResult> =>
      unwrap(window.glastra.modrinth.installModpack(input)),
    checkUpdates: (
      instanceId: string,
      folders?: InstanceContentFolder[]
    ): Promise<ModrinthUpdateCheckResult> =>
      unwrap(window.glastra.modrinth.checkUpdates(instanceId, folders)),
    applyUpdates: (instanceId: string, projectIds: string[]): Promise<InstanceContent> =>
      unwrap(window.glastra.modrinth.applyUpdates(instanceId, projectIds)),
    modpackStatus: (instanceId: string): Promise<ModpackStatus> =>
      unwrap(window.glastra.modrinth.modpackStatus(instanceId)),
    updateModpack: (instanceId: string): Promise<ModpackUpdateResult> =>
      unwrap(window.glastra.modrinth.updateModpack(instanceId)),
    cancelModpack: (): Promise<null> => unwrap(window.glastra.modrinth.cancelModpack()),
    onModpackProgress: (listener: (progress: ModpackInstallProgress) => void): (() => void) =>
      window.glastra.modrinth.onModpackProgress(listener)
  },
  servers: {
    get: (): Promise<ServerState> => unwrap(window.glastra.servers.get()),
    save: (input: SaveServerInput): Promise<ServerState> =>
      unwrap(window.glastra.servers.save(input)),
    remove: (id: string): Promise<ServerState> => unwrap(window.glastra.servers.remove(id)),
    ping: (id: string): Promise<ServerStatus> => unwrap(window.glastra.servers.ping(id)),
    metrics: (): Promise<Record<string, number[]>> => unwrap(window.glastra.servers.metrics())
  },
  curseforge: {
    search: (input: {
      query: string
      projectType: CurseForgeProjectType
      index?: number
    }): Promise<CurseForgeSearchResult> => unwrap(window.glastra.curseforge.search(input)),
    project: (id: number): Promise<CurseForgeProjectDetail> =>
      unwrap(window.glastra.curseforge.project(id)),
    install: (input: {
      instanceId: string
      projectId: number
      fileId: number
    }): Promise<CurseForgeInstallResult> => unwrap(window.glastra.curseforge.install(input)),
    installModpack: (
      input: CurseForgeModpackInstallInput
    ): Promise<CurseForgeModpackInstallResult> =>
      unwrap(window.glastra.curseforge.installModpack(input))
  },
  instances: {
    get: (): Promise<InstanceState> => unwrap(window.glastra.instances.get()),
    create: (input: CreateInstanceInput): Promise<InstanceState> =>
      unwrap(window.glastra.instances.create(input)),
    rename: (input: RenameInstanceInput): Promise<InstanceState> =>
      unwrap(window.glastra.instances.rename(input)),
    update: (input: UpdateInstanceInput): Promise<InstanceState> =>
      unwrap(window.glastra.instances.update(input)),
    remove: (id: string): Promise<InstanceState> =>
      unwrap(window.glastra.instances.remove(id)),
    duplicate: (id: string): Promise<InstanceState> =>
      unwrap(window.glastra.instances.duplicate(id)),
    exportArchive: (id: string): Promise<InstanceExportResult> =>
      unwrap(window.glastra.instances.exportArchive(id)),
    importArchive: (): Promise<InstanceImportResult> =>
      unwrap(window.glastra.instances.importArchive()),
    usage: (): Promise<InstanceUsage> => unwrap(window.glastra.instances.usage()),
    cleanupPreview: (id: string): Promise<CleanupPreview> =>
      unwrap(window.glastra.instances.cleanupPreview(id)),
    cleanupRun: (input: {
      id: string
      kinds: CleanupKind[]
    }): Promise<CleanupResult> => unwrap(window.glastra.instances.cleanupRun(input)),
    cover: (id: string): Promise<string | null> =>
      unwrap(window.glastra.instances.cover(id)),
    chooseCover: (id: string): Promise<string | null> =>
      unwrap(window.glastra.instances.chooseCover(id)),
    removeCover: (id: string): Promise<null> => unwrap(window.glastra.instances.removeCover(id)),
    setActive: (id: string | null): Promise<InstanceState> =>
      unwrap(window.glastra.instances.setActive(id)),
    ensureQuick: (versionId: string): Promise<QuickInstanceResult> =>
      unwrap(window.glastra.instances.ensureQuick(versionId)),
    openDirectory: (id: string): Promise<null> =>
      unwrap(window.glastra.instances.openDirectory(id)),
    content: (id: string): Promise<InstanceContent> =>
      unwrap(window.glastra.instances.content(id)),
    saves: (id: string): Promise<SaveState> => unwrap(window.glastra.instances.saves(id)),
    backupSave: (id: string, saveName: string): Promise<SaveState> =>
      unwrap(window.glastra.instances.backupSave(id, saveName)),
    restoreSave: (id: string, fileName?: string): Promise<SaveState> =>
      unwrap(window.glastra.instances.restoreSave(id, fileName)),
    removeSaveBackup: (id: string, fileName: string): Promise<SaveState> =>
      unwrap(window.glastra.instances.removeSaveBackup(id, fileName)),
    openSaveBackups: (id: string): Promise<null> =>
      unwrap(window.glastra.instances.openSaveBackups(id)),
    setModEnabled: (
      id: string,
      fileName: string,
      enabled: boolean
    ): Promise<InstanceContent> =>
      unwrap(window.glastra.instances.setModEnabled(id, fileName, enabled)),
    deleteMod: (id: string, fileName: string): Promise<InstanceContent> =>
      unwrap(window.glastra.instances.deleteMod(id, fileName)),
    openContentFolder: (id: string, folder: InstanceContentFolder): Promise<null> =>
      unwrap(window.glastra.instances.openContentFolder(id, folder)),
    setResourcePackEnabled: (
      id: string,
      fileName: string,
      enabled: boolean
    ): Promise<InstanceContent> =>
      unwrap(window.glastra.instances.setResourcePackEnabled(id, fileName, enabled)),
    setShaderPack: (id: string, fileName: string | null): Promise<InstanceContent> =>
      unwrap(window.glastra.instances.setShaderPack(id, fileName))
  },
  chooseGameDirectory: (): Promise<GameDirectorySelection> =>
    unwrap(window.glastra.system.chooseGameDirectory()),
  openDirectory: (kind: OpenDirectoryKind): Promise<null> =>
    unwrap(window.glastra.system.openDirectory(kind)),
  openExternal: (url: string): Promise<null> => unwrap(window.glastra.system.openExternal(url))
}
