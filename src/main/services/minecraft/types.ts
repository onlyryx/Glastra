/**
 * Public and Mojang-format types for the Glastra Minecraft engine.
 *
 * This module deliberately has no Electron or Node.js runtime imports so it can
 * be used from unit tests and from the main process alike.
 */
import type { DownloadSource } from '../mirror'

export interface VersionEntryLike {
  id: string
  url: string
  type: string
}

export interface OfflineAccount {
  name: string
  uuid: string
  /** Present for Microsoft-authenticated sessions. */
  accessToken?: string
  userType?: string
}

export type DownloadStage = 'version' | 'libraries' | 'assets' | 'natives' | 'complete'

export interface DownloadProgress {
  stage: DownloadStage
  /** Overall progress across all stages, in the range 0..100. Never decreases. */
  percent: number
  /** Completed work units in the active stage. */
  completed: number
  /** Total work units in the active stage. Zero means no work was required. */
  total: number
  detail?: string
}

export interface InstallOptions {
  fetchImpl?: typeof fetch
  onProgress?: (progress: DownloadProgress) => void
  signal?: AbortSignal
  concurrency?: number
  force?: boolean
  source?: DownloadSource
}

export interface InstalledVersionInfo {
  id: string
  type: string
  versionDir: string
  versionJsonPath: string
  clientJarPath: string
  assetIndexId: string
  assetsDir: string
  librariesDir: string
  nativesDir: string
  classpath: string[]
  requiredJavaMajor: number
  versionJson: MinecraftVersionJson
}

export interface LaunchCommandOptions {
  account: OfflineAccount
  javaPath: string
  gameDir: string
  memoryMb?: number
  minMemoryMb?: number
  width?: number
  height?: number
  launcherName?: string
  launcherVersion?: string
  quickConnect?: { host: string; port: number }
}

export type LogStream = 'stdout' | 'stderr'

export interface LaunchOptions extends LaunchCommandOptions {
  onLog?: (line: string, stream: LogStream) => void
}

export interface LaunchCommand {
  args: string[]
  cwd: string
}

export interface MinecraftEngineOptions {
  dataDir: string
  launcherName?: string
  launcherVersion?: string
}

export interface MinecraftRuleOs {
  name?: string
  arch?: string
  version?: string
}

export interface MinecraftRule {
  action: 'allow' | 'disallow'
  os?: MinecraftRuleOs
  features?: Record<string, boolean>
}

/** A string, or an object whose value is included only when its rules match. */
export type MinecraftArgument = string | {
  rules?: MinecraftRule[]
  value: string | string[]
}

export interface MinecraftArguments {
  jvm?: MinecraftArgument[]
  game?: MinecraftArgument[]
}

export interface MinecraftDownload {
  url: string
  sha1?: string
  size?: number
  /** Maven-relative path, present on artifact/classifier downloads. */
  path?: string
}

export interface MinecraftVersionDownloads {
  client?: MinecraftDownload
  server?: MinecraftDownload
  client_mappings?: MinecraftDownload
  server_mappings?: MinecraftDownload
}

export interface MinecraftLibraryDownloads {
  artifact?: MinecraftDownload
  classifiers?: Record<string, MinecraftDownload>
}

export interface MinecraftLibrary {
  name: string
  downloads?: MinecraftLibraryDownloads
  natives?: Record<string, string>
  extract?: {
    exclude?: string[]
  }
  rules?: MinecraftRule[]
}

export interface MinecraftAssetIndex extends MinecraftDownload {
  id: string
  totalSize?: number
  virtual?: boolean
  map_to_resources?: boolean
}

export interface MinecraftJavaVersion {
  component?: string
  majorVersion?: number
}

/**
 * The subset of the Mojang version document consumed by this engine. Unknown
 * fields are preserved by JSON parsing but intentionally not modelled here.
 */
export interface MinecraftVersionJson {
  id: string
  type: string
  mainClass: string
  assets?: string
  assetIndex?: MinecraftAssetIndex
  downloads?: MinecraftVersionDownloads
  libraries?: MinecraftLibrary[]
  arguments?: MinecraftArguments
  minecraftArguments?: string
  javaVersion?: MinecraftJavaVersion
  releaseTime?: string
  time?: string
  minimumLauncherVersion?: number
  complianceLevel?: number
}

export interface MinecraftAssetObject {
  hash: string
  size: number
}

export interface MinecraftAssetIndexJson {
  objects: Record<string, MinecraftAssetObject>
  virtual?: boolean
  map_to_resources?: boolean
}

/** Snapshot of the installation marker persisted by the engine. */
export interface MinecraftInstallMarker {
  schemaVersion: 1
  id: string
  type: string
  installedAt: string
  assetIndexId: string
  assetIndexPath: string
  clientJarPath: string
  classpath: string[]
  nativesDir: string
}
