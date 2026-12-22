/**
 * Domain models shared by the main process, the preload bridge and the renderer.
 * This module must stay free of Node.js and DOM APIs.
 */

export const LANGUAGES = ['zh-CN', 'en-US'] as const
export type Language = (typeof LANGUAGES)[number]

export const VERSION_CHANNELS = ['release', 'snapshot', 'old_beta', 'old_alpha'] as const
export type VersionChannel = (typeof VERSION_CHANNELS)[number]

export const MODPACK_UPDATE_CHANNELS = ['release', 'beta'] as const
/** Which modpack versions update checks and default installs may pick. */
export type ModpackUpdateChannel = (typeof MODPACK_UPDATE_CHANNELS)[number]

export type DownloadSource = 'auto' | 'mirror' | 'official'

export const THEMES = ['light', 'dark'] as const
export type Theme = (typeof THEMES)[number]

export interface AppSettings {
  schemaVersion: 1
  language: Language
  reduceMotion: boolean
  /** Light is the default; dark inverts the palette and glass surfaces. */
  theme: Theme
  /** Base URL of the CurseForge API proxy (no /v1 suffix). */
  curseForgeProxyUrl: string
  /** Release channel used for modpack update checks and default picks. */
  modpackUpdateChannel: ModpackUpdateChannel
  /** Absolute path to a java executable chosen by the user. */
  javaPath: string | null
  /** Absolute game directory; null means Glastra's own minecraft directory. */
  gameDirectory: string | null
  /** Public Azure application (client) ID. Never a client secret. */
  microsoftClientId: string | null
  /** Download endpoint preference: official first, mirror first, or official only. */
  downloadSource: DownloadSource
  /** Reserved launch memory in MB; null lets Glastra pick based on RAM. */
  memoryMb: number | null
  /** Game window size; null uses the 1280x800 default. */
  windowWidth: number | null
  windowHeight: number | null
}

export interface VersionEntry {
  id: string
  type: VersionChannel | string
  url: string
  releaseTime: string
  time?: string
}

export interface VersionManifest {
  latest: {
    release: string
    snapshot: string
  }
  versions: VersionEntry[]
  fetchedAt: number
  stale: boolean
}

export type JavaSource =
  | 'configured'
  | 'java_home'
  | 'path'
  | 'minecraft'
  | 'managed'
  | 'common'
  | 'system'
  | 'manual'

export interface JavaRuntime {
  path: string
  version: string
  major: number
  vendor: string
  arch: string
  is64Bit: boolean
  source: JavaSource
}

export interface JavaScanResult {
  runtimes: JavaRuntime[]
  scannedAt: number
  configuredPath: string | null
  warnings: string[]
}

export interface SystemInfo {
  platform: string
  arch: string
  appVersion: string
  electronVersion: string
  chromeVersion: string
  nodeVersion: string
  locale: string
  userDataPath: string
  gameDirectory: string
  logsDirectory: string
  isDev: boolean
}

export interface BootstrapData {
  settings: AppSettings
  system: SystemInfo
  /** True when the user has chosen a custom launcher background image. */
  hasCustomBackground: boolean
}

export interface GameDirectoryInfo {
  path: string
  exists: boolean
  isDefault: boolean
  isOfficial: boolean
  officialPath: string
  officialExists: boolean
  installedVersionIds: string[]
  hasAssets: boolean
  hasLibraries: boolean
}

export type GameDirectorySelection =
  | { canceled: true }
  | { canceled: false; path: string }

export type ModLoader = 'vanilla' | 'fabric' | 'neoforge' | 'forge'

export interface GameInstance {
  id: string
  name: string
  versionId: string
  loader: ModLoader
  loaderVersion: string | null
  createdAt: number
  lastPlayedAt: number | null
  /** True for isolated instances created automatically for a plain version launch. */
  quick?: boolean
  /** Optional per-instance launch overrides; missing fields follow global settings. */
  launch?: InstanceLaunchOptions
  /** Back up changed worlds before launching / upgrading (default enabled). */
  autoBackup?: boolean
}

export interface InstanceLaunchOptions {
  memoryMb?: number
  windowWidth?: number
  windowHeight?: number
  javaPath?: string
}

export interface QuickInstanceResult {
  state: InstanceState
  instance: GameInstance
}

export interface FabricLoaderVersion {
  version: string
  stable: boolean
}

export interface InstanceMod {
  fileName: string
  name: string
  version: string | null
  id: string | null
  description: string | null
  authors: string[]
  enabled: boolean
  size: number
}

export interface InstancePack {
  fileName: string
  name: string
  format: number | null
  description: string | null
  size: number
  enabled: boolean
}

export type InstanceContentFolder = 'mods' | 'resourcepacks' | 'shaderpacks'

export interface InstanceContent {
  mods: InstanceMod[]
  resourcePacks: InstancePack[]
  shaderPacks: InstancePack[]
}

export type ModrinthProjectType = 'mod' | 'resourcepack' | 'shader' | 'modpack'

export interface ModrinthSearchHit {
  id: string
  slug: string
  title: string
  description: string
  author: string
  iconUrl: string | null
  downloads: number
  follows: number
  categories: string[]
  projectType: ModrinthProjectType
  latestVersion: string | null
  dateModified: string | null
}

export interface ModrinthSearchResult {
  hits: ModrinthSearchHit[]
  totalHits: number
  offset: number
  limit: number
}

export interface ModrinthProject {
  id: string
  slug: string
  title: string
  description: string
  body: string
  iconUrl: string | null
  downloads: number
  follows: number
  categories: string[]
  projectType: ModrinthProjectType
  gameVersions: string[]
  loaders: string[]
  sourceUrl: string | null
  issuesUrl: string | null
}

export interface ModrinthFile {
  url: string
  fileName: string
  size: number
  sha1: string
  sha512: string | null
  primary: boolean
}

export interface ModrinthDependency {
  projectId: string | null
  versionId: string | null
  fileName: string | null
  type: 'required' | 'optional' | 'incompatible' | 'embedded'
}

export interface ModrinthVersion {
  id: string
  projectId: string
  name: string
  versionNumber: string
  /** release | beta | alpha, used by the update channel filter. */
  versionType: 'release' | 'beta' | 'alpha'
  gameVersions: string[]
  loaders: string[]
  datePublished: string
  downloads: number
  changelog: string | null
  files: ModrinthFile[]
  dependencies: ModrinthDependency[]
}

export interface ModrinthSearchInput {
  instanceId: string
  query: string
  projectType: ModrinthProjectType
  offset?: number
  limit?: number
}

export interface ModrinthInstallInput {
  instanceId: string
  projectId: string
  versionId?: string
}

export interface ModrinthInstallResult {
  content: InstanceContent
  /** True when the requested mod version was already installed and nothing was downloaded. */
  alreadyInstalled: boolean
  installed: Array<{
    projectId: string
    title: string
    versionNumber: string
    fileName: string
  }>
  skipped: Array<{ title: string; reason: string }>
  optional: Array<{ projectId: string; title: string }>
}

export interface ModrinthModpackSearchInput {
  query: string
  gameVersion?: string
  offset?: number
  limit?: number
}

export interface ModrinthModpackInstallInput {
  projectId: string
  versionId?: string
  name?: string
}

export interface ModrinthModpackInstallResult {
  state: InstanceState
  instanceId: string
  name: string
  files: number
  overrides: number
}

export type LocalModpackKind = 'mrpack' | 'curseforge'

export interface LocalModpackPreview {
  path: string
  kind: LocalModpackKind
  name: string
  version: string | null
  summary: string | null
  gameVersion: string
  loader: ModLoader
  loaderVersion: string
  fileCount: number
  fileSize: number
  /** True when installing still downloads files from the catalog/CDN. */
  needsNetwork: boolean
}

export interface LocalModpackInstallResult extends ModrinthModpackInstallResult {
  kind: LocalModpackKind
}

export interface MigrationSelection {
  saves: boolean
  mods: boolean
  resourcePacks: boolean
  shaderPacks: boolean
  options: boolean
}

export interface MigrationSourceSummary {
  path: string
  isOfficial: boolean
  saves: SaveEntry[]
  mods: { count: number; size: number }
  resourcePacks: { count: number; size: number }
  shaderPacks: { count: number; size: number }
  optionsTxt: boolean
  totalBytes: number
}

export interface MigrationApplyInput {
  instanceId: string
  path: string
  selection: MigrationSelection
}

export interface MigrationResult {
  savesCopied: number
  savesSkipped: number
  modsCopied: number
  modsSkipped: number
  resourcePacksCopied: number
  resourcePacksSkipped: number
  shaderPacksCopied: number
  shaderPacksSkipped: number
  optionsCopied: boolean
  copiedBytes: number
}

export type ModpackInstallPhase =
  | 'download-pack'
  | 'create-instance'
  | 'download-files'
  | 'overrides'
  | 'update-files'

export interface ModpackStatus {
  /** False when the instance was not created from a modpack. */
  tracked: boolean
  /** Which catalog the pack came from; null when untracked. */
  source: 'modrinth' | 'curseforge' | 'local' | null
  projectId: string | null
  projectTitle: string | null
  currentVersionId: string | null
  currentVersionNumber: string | null
  latestVersionId: string | null
  latestVersionNumber: string | null
  latestGameVersion: string | null
  updateAvailable: boolean
  /** True when the latest version could not be fetched (network/proxy error). */
  checkFailed: boolean
  /** True when the update would also change the Minecraft version. */
  gameVersionChanges: boolean
  size: number
}

export interface ModpackUpdateResult {
  updated: boolean
  versionNumber: string | null
  added: number
  replaced: number
  removed: number
  skipped: number
  /** Files that were kept because the user replaced them. */
  preserved: number
}

export interface ModpackInstallProgress {
  /** Set once the instance record exists. */
  instanceId: string | null
  phase: ModpackInstallPhase
  completed: number
  total: number
  label: string
  /** File currently being written, for per-file feedback. */
  currentFile: string | null
  /** Bytes already downloaded in the current phase. */
  bytes: number
  /** Total bytes expected in the current phase (0 when unknown). */
  totalBytes: number
}

export interface ModrinthUpdateEntry {
  projectId: string
  title: string
  /** Which instance folder the update belongs to. */
  folder: InstanceContentFolder
  currentFileName: string
  currentVersionNumber: string | null
  latestVersionId: string
  latestVersionNumber: string
  latestFileName: string
  sha1: string
  size: number
  url: string
}

export interface ModrinthUpdateCheckResult {
  updates: ModrinthUpdateEntry[]
  /** Mod files that Modrinth recognised by hash. */
  checked: number
  /** Files that are not published on Modrinth. */
  untracked: number
}

export interface SaveEntry {
  name: string
  size: number
  lastModified: number
}

export interface SaveBackup {
  fileName: string
  path: string
  size: number
  createdAt: number
  /** True for pre-launch / pre-upgrade snapshots created automatically. */
  auto?: boolean
}

export interface SaveState {
  saves: SaveEntry[]
  backups: SaveBackup[]
}

export interface InstanceState {
  instances: GameInstance[]
  activeInstanceId: string | null
}

export interface CreateInstanceInput {
  name: string
  versionId: string
  loader?: ModLoader
  loaderVersion?: string | null
}

export interface RenameInstanceInput {
  id: string
  name: string
}

export interface UpdateInstanceInput {
  id: string
  name: string
  versionId: string
  loader: ModLoader
  loaderVersion: string | null
  launch?: InstanceLaunchOptions
  autoBackup?: boolean
}

export interface InstanceExportResult {
  canceled: boolean
  path: string | null
}

export interface InstanceImportResult {
  canceled: boolean
  state: InstanceState | null
}

export interface ServerEntry {
  id: string
  name: string
  host: string
  port: number
  createdAt: number
  lastPlayedAt: number | null
}

export interface ServerState {
  servers: ServerEntry[]
}

export interface SaveServerInput {
  id?: string
  name: string
  address: string
}

export interface ServerPlayerSample {
  name: string
  id: string | null
}

export interface ServerStatus {
  online: boolean
  latencyMs: number | null
  version: string | null
  /** Protocol number advertised by the server, useful for version matching. */
  protocol: number | null
  playersOnline: number | null
  playersMax: number | null
  /** Up to 30 names the server chose to expose; often empty. */
  playersSample: ServerPlayerSample[]
  motd: string | null
  favicon: string | null
  /** When the response was received (epoch ms). */
  pingedAt: number
  error: string | null
}

export const INSTANCE_USAGE_CATEGORIES = [
  'mods',
  'saves',
  'resourcepacks',
  'shaderpacks',
  'config',
  'logs',
  'other'
] as const
export type InstanceUsageCategory = (typeof INSTANCE_USAGE_CATEGORIES)[number]

export const CLEANUP_KINDS = ['logs', 'backups', 'disabled-packs'] as const
export type CleanupKind = (typeof CLEANUP_KINDS)[number]

export interface CleanupTarget {
  kind: CleanupKind
  files: number
  bytes: number
  /** A few file names so the preview shows what will be removed. */
  samples: string[]
}

export interface CleanupPreview {
  targets: CleanupTarget[]
  totalBytes: number
}

export interface CleanupResult {
  removedFiles: number
  freedBytes: number
  failures: number
}

export interface InstanceUsageEntry {
  totalBytes: number
  categories: Record<InstanceUsageCategory, number>
}

export interface InstanceUsage {
  totalBytes: number
  /** Instance id → size and per-category breakdown. */
  instances: Record<string, InstanceUsageEntry>
  /** When the snapshot was computed (epoch ms). */
  computedAt: number
}

export type CurseForgeProjectType = 'mod' | 'resourcepack' | 'shader' | 'modpack'

export interface CurseForgeProject {
  id: number
  name: string
  slug: string
  summary: string
  logoUrl: string | null
  downloads: number
  categories: string[]
  authors: string[]
}

export interface CurseForgeFile {
  id: number
  displayName: string
  fileName: string
  fileLength: number
  /** 1 = release, 2 = beta, 3 = alpha */
  releaseType: number
  gameVersions: string[]
  fileDate: string
  sha1: string | null
}

export interface CurseForgeProjectDetail extends CurseForgeProject {
  /** CurseForge class id: 6 mod, 12 resource pack, 6552 shader, 4471 modpack. */
  classId: number
  projectType: CurseForgeProjectType
  /** Plain-text description (HTML stripped). */
  description: string
  websiteUrl: string
  files: CurseForgeFile[]
}

export interface CurseForgeSearchResult {
  projects: CurseForgeProject[]
  total: number
}

export interface CurseForgeInstallResult {
  content: InstanceContent
  fileName: string
  /** False when the same file was already present. */
  installed: boolean
  /** Where the file was written, based on the project class. */
  folder: 'mods' | 'resourcepacks' | 'shaderpacks'
}

export interface CurseForgeModpackInstallInput {
  projectId: number
  fileId?: number
  name?: string
}

export type CurseForgeModpackInstallResult = ModrinthModpackInstallResult

export type OpenDirectoryKind = 'game' | 'logs' | 'data'

export type IpcErrorCode =
  | 'NETWORK'
  | 'VALIDATION'
  | 'NOT_FOUND'
  | 'FS'
  | 'JAVA_INVALID'
  | 'AUTH'
  | 'AUTH_EXPIRED'
  | 'AUTH_NOT_CONFIGURED'
  | 'AUTH_STORAGE'
  | 'INTERNAL'
  | 'UNTRUSTED_SENDER'
  | 'CANCELLED'

export interface IpcError {
  code: IpcErrorCode | string
  message: string
}

export type IpcResult<T> = { ok: true; data: T } | { ok: false; error: IpcError }

export type SettingsPatch = Partial<
  Pick<
    AppSettings,
    | 'language'
    | 'reduceMotion'
    | 'theme'
    | 'curseForgeProxyUrl'
    | 'modpackUpdateChannel'
    | 'javaPath'
    | 'gameDirectory'
    | 'microsoftClientId'
    | 'downloadSource'
    | 'memoryMb'
    | 'windowWidth'
    | 'windowHeight'
  >
>

export type JavaChooseResult =
  | { canceled: true }
  | { canceled: false; runtime: JavaRuntime }
  | { canceled: false; error: 'JAVA_INVALID' }

export interface OfflineProfile {
  id: string
  name: string
  uuid: string
  createdAt: number
  type: 'offline'
}

export interface MicrosoftProfile {
  id: string
  name: string
  uuid: string
  createdAt: number
  type: 'microsoft'
  skinUrl: string | null
}

export type AccountProfile = OfflineProfile | MicrosoftProfile

export interface AccountState {
  profiles: AccountProfile[]
  activeProfileId: string | null
  activeProfile: AccountProfile | null
}

export interface RefreshSkinResult {
  accounts: AccountState
  /** True when the Mojang profile returned a different skin texture URL. */
  skinChanged: boolean
}

export interface SaveOfflineProfileInput {
  name: string
  profileId?: string
}

export interface MicrosoftDeviceCode {
  deviceCode: string
  userCode: string
  verificationUri: string
  expiresIn: number
  interval: number
}

export type MicrosoftLoginResult =
  | { status: 'pending'; interval: number }
  | { status: 'success'; accounts: AccountState }
  | { status: 'error'; code: string; message: string }

export type GamePhase =
  | 'idle'
  | 'checking'
  | 'downloading'
  | 'java'
  | 'launching'
  | 'running'
  | 'exited'
  | 'error'

export type GameProgressStage = 'version' | 'libraries' | 'assets' | 'natives' | 'java' | 'launch'

export type DiagnosisCode =
  | 'java-version'
  | 'out-of-memory'
  | 'missing-dependency'
  | 'mod-conflict'
  | 'mixin-failure'
  | 'graphics-driver'
  | 'duplicate-mod'

export interface Diagnosis {
  code: DiagnosisCode
  /** One-line problem statement (localised by the renderer). */
  title: string
  /** What the user can do about it. */
  hint: string
  /** Extracted context such as a mod id or class version. */
  detail: string | null
}

export interface GameState {
  phase: GamePhase
  versionId: string | null
  percent: number
  detail: string
  error: string | null
  /** Best-effort explanation for a failed launch or clean-run crash. */
  diagnosis: Diagnosis | null
  startedAt: number | null
  exitedAt: number | null
  exitCode: number | null
  pid: number | null
  logs: string[]
}

export interface LaunchResult {
  started: boolean
  message: string | null
}

export type AppUpdateStatus =
  | 'disabled'
  | 'idle'
  | 'checking'
  | 'available'
  | 'downloading'
  | 'downloaded'
  | 'not-available'
  | 'installing'
  | 'error'

export interface AppUpdateState {
  status: AppUpdateStatus
  /** False in development / non-Windows builds where auto-update is unavailable. */
  supported: boolean
  currentVersion: string
  latestVersion: string | null
  releaseName: string | null
  releaseNotes: string | null
  releaseDate: string | null
  percent: number | null
  bytesPerSecond: number | null
  transferred: number | null
  total: number | null
  error: string | null
  checkedAt: number | null
}

export interface GlastraApi {
  updates: {
    getState(): Promise<IpcResult<AppUpdateState>>
    check(): Promise<IpcResult<AppUpdateState>>
    install(): Promise<IpcResult<AppUpdateState>>
    onStateChange(listener: (state: AppUpdateState) => void): () => void
  }
  files: {
    /** Resolves an OS file path for a File from a file input / drag-and-drop. */
    pathForFile(file: unknown): string
  }
  localModpack: {
    inspect(path: string): Promise<IpcResult<LocalModpackPreview>>
    install(input: { path: string; name?: string }): Promise<IpcResult<LocalModpackInstallResult>>
  }
  migration: {
    chooseSource(): Promise<IpcResult<string | null>>
    inspect(path: string): Promise<IpcResult<MigrationSourceSummary>>
    apply(input: MigrationApplyInput): Promise<IpcResult<MigrationResult>>
  }
  clipboard: {
    writeText(text: string): Promise<void>
  }
  app: {
    bootstrap(): Promise<IpcResult<BootstrapData>>
    customBackground(): Promise<IpcResult<string | null>>
    chooseCustomBackground(): Promise<IpcResult<string | null>>
    removeCustomBackground(): Promise<IpcResult<null>>
  }
  settings: {
    update(patch: SettingsPatch): Promise<IpcResult<AppSettings>>
  }
  versions: {
    manifest(options?: { force?: boolean }): Promise<IpcResult<VersionManifest>>
  }
  java: {
    scan(options?: { force?: boolean }): Promise<IpcResult<JavaScanResult>>
    choose(): Promise<IpcResult<JavaChooseResult>>
  }
  accounts: {
    get(): Promise<IpcResult<AccountState>>
    saveOffline(input: SaveOfflineProfileInput): Promise<IpcResult<AccountState>>
    setActive(profileId: string): Promise<IpcResult<AccountState>>
    refreshSkin(profileId: string): Promise<IpcResult<RefreshSkinResult>>
    startMicrosoft(): Promise<IpcResult<MicrosoftDeviceCode>>
    pollMicrosoft(deviceCode: string): Promise<IpcResult<MicrosoftLoginResult>>
  }
  game: {
    getState(): Promise<IpcResult<GameState>>
    directoryInfo(): Promise<IpcResult<GameDirectoryInfo>>
    launch(versionId: string, instanceId?: string, serverId?: string): Promise<IpcResult<LaunchResult>>
    stop(): Promise<IpcResult<null>>
    onStateChange(listener: (state: GameState) => void): () => void
  }
  servers: {
    get(): Promise<IpcResult<ServerState>>
    save(input: SaveServerInput): Promise<IpcResult<ServerState>>
    remove(id: string): Promise<IpcResult<ServerState>>
    ping(id: string): Promise<IpcResult<ServerStatus>>
    metrics(): Promise<IpcResult<Record<string, number[]>>>
  }
  curseforge: {
    search(input: {
      query: string
      projectType: CurseForgeProjectType
      index?: number
    }): Promise<IpcResult<CurseForgeSearchResult>>
    project(id: number): Promise<IpcResult<CurseForgeProjectDetail>>
    install(input: {
      instanceId: string
      projectId: number
      fileId: number
    }): Promise<IpcResult<CurseForgeInstallResult>>
    installModpack(
      input: CurseForgeModpackInstallInput
    ): Promise<IpcResult<CurseForgeModpackInstallResult>>
  }
  fabric: {
    loaderVersions(gameVersion: string): Promise<IpcResult<FabricLoaderVersion[]>>
  }
  neoforge: {
    loaderVersions(gameVersion: string): Promise<IpcResult<string[]>>
  }
  forge: {
    loaderVersions(gameVersion: string): Promise<IpcResult<string[]>>
  }
  modrinth: {
    search(input: ModrinthSearchInput): Promise<IpcResult<ModrinthSearchResult>>
    project(projectId: string): Promise<IpcResult<ModrinthProject>>
    versions(instanceId: string, projectId: string): Promise<IpcResult<ModrinthVersion[]>>
    install(input: ModrinthInstallInput): Promise<IpcResult<ModrinthInstallResult>>
    searchModpacks(
      input: ModrinthModpackSearchInput
    ): Promise<IpcResult<ModrinthSearchResult>>
    modpackVersions(projectId: string): Promise<IpcResult<ModrinthVersion[]>>
    installModpack(
      input: ModrinthModpackInstallInput
    ): Promise<IpcResult<ModrinthModpackInstallResult>>
    checkUpdates(
      instanceId: string,
      folders?: InstanceContentFolder[]
    ): Promise<IpcResult<ModrinthUpdateCheckResult>>
    modpackStatus(instanceId: string): Promise<IpcResult<ModpackStatus>>
    updateModpack(instanceId: string): Promise<IpcResult<ModpackUpdateResult>>
    cancelModpack(): Promise<IpcResult<null>>
    applyUpdates(
      instanceId: string,
      projectIds: string[]
    ): Promise<IpcResult<InstanceContent>>
    onModpackProgress(listener: (progress: ModpackInstallProgress) => void): () => void
  }
  instances: {
    get(): Promise<IpcResult<InstanceState>>
    create(input: CreateInstanceInput): Promise<IpcResult<InstanceState>>
    rename(input: RenameInstanceInput): Promise<IpcResult<InstanceState>>
    update(input: UpdateInstanceInput): Promise<IpcResult<InstanceState>>
    remove(id: string): Promise<IpcResult<InstanceState>>
    duplicate(id: string): Promise<IpcResult<InstanceState>>
    exportArchive(id: string): Promise<IpcResult<InstanceExportResult>>
    importArchive(): Promise<IpcResult<InstanceImportResult>>
    usage(): Promise<IpcResult<InstanceUsage>>
    cleanupPreview(id: string): Promise<IpcResult<CleanupPreview>>
    cleanupRun(input: {
      id: string
      kinds: CleanupKind[]
    }): Promise<IpcResult<CleanupResult>>
    cover(id: string): Promise<IpcResult<string | null>>
    chooseCover(id: string): Promise<IpcResult<string | null>>
    removeCover(id: string): Promise<IpcResult<null>>
    setActive(id: string | null): Promise<IpcResult<InstanceState>>
    ensureQuick(versionId: string): Promise<IpcResult<QuickInstanceResult>>
    openDirectory(id: string): Promise<IpcResult<null>>
    content(id: string): Promise<IpcResult<InstanceContent>>
    saves(id: string): Promise<IpcResult<SaveState>>
    backupSave(id: string, saveName: string): Promise<IpcResult<SaveState>>
    restoreSave(id: string, fileName?: string): Promise<IpcResult<SaveState>>
    removeSaveBackup(id: string, fileName: string): Promise<IpcResult<SaveState>>
    openSaveBackups(id: string): Promise<IpcResult<null>>
    setModEnabled(id: string, fileName: string, enabled: boolean): Promise<IpcResult<InstanceContent>>
    deleteMod(id: string, fileName: string): Promise<IpcResult<InstanceContent>>
    openContentFolder(id: string, folder: InstanceContentFolder): Promise<IpcResult<null>>
    setResourcePackEnabled(
      id: string,
      fileName: string,
      enabled: boolean
    ): Promise<IpcResult<InstanceContent>>
    setShaderPack(id: string, fileName: string | null): Promise<IpcResult<InstanceContent>>
  }
  system: {
    chooseGameDirectory(): Promise<IpcResult<GameDirectorySelection>>
    openDirectory(kind: OpenDirectoryKind): Promise<IpcResult<null>>
    openExternal(url: string): Promise<IpcResult<null>>
  }
  window: {
    minimize(): void
    toggleMaximize(): void
    close(): void
    isMaximized(): Promise<boolean>
    onMaximizedChange(listener: (value: boolean) => void): () => void
  }
}
