import AdmZip from 'adm-zip'
import { mkdir, readFile, rename, rm, stat, writeFile } from 'node:fs/promises'
import path from 'node:path'
import type {
  GameInstance,
  InstanceContent,
  InstanceContentFolder,
  ModpackInstallProgress,
  ModpackStatus,
  ModpackUpdateChannel,
  ModpackUpdateResult,
  ModrinthDependency,
  ModrinthInstallInput,
  ModrinthInstallResult,
  ModrinthModpackInstallInput,
  ModrinthModpackInstallResult,
  ModrinthModpackSearchInput,
  ModrinthProject,
  ModrinthProjectType,
  ModrinthSearchHit,
  ModrinthSearchInput,
  ModrinthSearchResult,
  ModrinthUpdateCheckResult,
  ModrinthUpdateEntry,
  ModrinthVersion
} from '@shared/models'
import { AppError } from '../errors'
import { downloadFiles, type DownloadSpec } from './minecraft/download'
import { isAbortError } from './minecraft/errors'
import { sha1File } from './minecraft/files'
import { extractMrpackOverrides, readMrpackIndex } from './mrpack'
import type { ModpackTrackerService } from './modpack-tracker'
import type { SettingsService } from './settings'
import type { InstanceContentService } from './instance-content'
import type { InstanceService } from './instances'

const API = 'https://api.modrinth.com/v2'
const USER_AGENT = 'Glastra/0.7.0 (Minecraft launcher)'
const CACHE_TTL_MS = 5 * 60 * 1000
const MAX_FILE_BYTES = 512 * 1024 * 1024
const UPDATE_CHECK_CONCURRENCY = 4

interface RawSearchResponse {
  hits?: unknown[]
  total_hits?: unknown
  offset?: unknown
  limit?: unknown
}

interface RawProject {
  id?: unknown
  slug?: unknown
  title?: unknown
  description?: unknown
  body?: unknown
  icon_url?: unknown
  downloads?: unknown
  followers?: unknown
  categories?: unknown
  project_type?: unknown
  game_versions?: unknown
  loaders?: unknown
  source_url?: unknown
  issues_url?: unknown
}

interface RawVersion {
  id?: unknown
  project_id?: unknown
  name?: unknown
  version_number?: unknown
  version_type?: unknown
  game_versions?: unknown
  loaders?: unknown
  date_published?: unknown
  downloads?: unknown
  changelog?: unknown
  files?: unknown[]
  dependencies?: unknown[]
}

interface RawFile {
  url?: unknown
  filename?: unknown
  size?: unknown
  primary?: unknown
  hashes?: { sha1?: unknown; sha512?: unknown }
}

interface RawDependency {
  project_id?: unknown
  version_id?: unknown
  file_name?: unknown
  dependency_type?: unknown
}

interface PlanItem {
  project: ModrinthProject
  version: ModrinthVersion
  folder: InstanceContentFolder
  targetName: string
}

interface ModInstallRecord {
  versionId: string
  versionNumber: string
  files: string[]
  installedAt: number
}

interface ModInstallTracker {
  schemaVersion: 1
  projects: Record<string, ModInstallRecord>
}

/** Provenance for Modrinth mod installs, stored inside the instance folder. */
const MOD_TRACKER_FILE = '.glastra-mods.json'

function normalizeModFileName(name: string): string {
  return name.replace(/\.disabled$/i, '')
}

export class ModrinthService {
  private readonly projectCache = new Map<string, { at: number; project: ModrinthProject }>()
  private readonly versionsCache = new Map<string, { at: number; versions: ModrinthVersion[] }>()

  constructor(
    private readonly instances: InstanceService,
    private readonly content: InstanceContentService,
    private readonly cacheDirectory: string,
    private readonly tracker: ModpackTrackerService,
    private readonly fetchImpl: typeof fetch = fetch,
    private readonly settings?: SettingsService
  ) {}

  private updateChannel(): ModpackUpdateChannel {
    return this.settings?.get().modpackUpdateChannel ?? 'release'
  }

  /** Picks the newest version allowed by the channel (Modrinth lists newest first). */
  private pickChannelVersion(
    versions: readonly ModrinthVersion[],
    channel: ModpackUpdateChannel
  ): ModrinthVersion | null {
    return versions.find((version) => channel === 'beta' || version.versionType === 'release') ?? null
  }

  /** True when the candidate was published before the installed version. */
  private isOlderThanInstalled(
    candidateDate: string | null | undefined,
    installedDate: string | null | undefined
  ): boolean {
    if (!candidateDate || !installedDate) return false
    const candidate = Date.parse(candidateDate)
    const installed = Date.parse(installedDate)
    if (Number.isNaN(candidate) || Number.isNaN(installed)) return false
    return candidate < installed
  }

  async search(input: ModrinthSearchInput): Promise<ModrinthSearchResult> {
    const instance = this.instances.getInstance(input.instanceId)
    const loader = modLoader(instance)
    if (input.projectType === 'mod' && !loader) {
      throw new AppError('VALIDATION', 'Modrinth mods require a Fabric, NeoForge, or Forge instance.')
    }

    const facets: string[][] = [
      [`project_type:${input.projectType}`],
      [`versions:${instance.versionId}`]
    ]
    if (input.projectType === 'mod' && loader) facets.push([`categories:${loader}`])

    const params = new URLSearchParams({
      query: input.query.trim(),
      facets: JSON.stringify(facets),
      limit: String(Math.min(50, Math.max(1, input.limit ?? 20))),
      offset: String(Math.max(0, input.offset ?? 0)),
      index: input.query.trim() ? 'relevance' : 'downloads'
    })
    const raw = (await this.request(`/search?${params.toString()}`)) as RawSearchResponse
    if (!Array.isArray(raw.hits)) throw new AppError('NETWORK', 'Invalid Modrinth search response.')

    return {
      hits: raw.hits.map((hit) => this.mapSearchHit(hit as Record<string, unknown>)),
      totalHits: typeof raw.total_hits === 'number' ? raw.total_hits : raw.hits.length,
      offset: typeof raw.offset === 'number' ? raw.offset : (input.offset ?? 0),
      limit: typeof raw.limit === 'number' ? raw.limit : (input.limit ?? 20)
    }
  }

  async project(projectId: string): Promise<ModrinthProject> {
    return this.getProject(projectId)
  }

  async versions(instanceId: string, projectId: string): Promise<ModrinthVersion[]> {
    const instance = this.instances.getInstance(instanceId)
    const project = await this.getProject(projectId)
    return this.fetchVersions(instance, project)
  }

  async searchModpacks(input: ModrinthModpackSearchInput): Promise<ModrinthSearchResult> {
    const facets: string[][] = [['project_type:modpack']]
    if (input.gameVersion) facets.push([`versions:${input.gameVersion}`])

    const params = new URLSearchParams({
      query: input.query.trim(),
      facets: JSON.stringify(facets),
      limit: String(Math.min(50, Math.max(1, input.limit ?? 20))),
      offset: String(Math.max(0, input.offset ?? 0)),
      index: input.query.trim() ? 'relevance' : 'downloads'
    })
    const raw = (await this.request(`/search?${params.toString()}`)) as RawSearchResponse
    if (!Array.isArray(raw.hits)) throw new AppError('NETWORK', 'Invalid Modrinth search response.')

    return {
      hits: raw.hits.map((hit) => this.mapSearchHit(hit as Record<string, unknown>)),
      totalHits: typeof raw.total_hits === 'number' ? raw.total_hits : raw.hits.length,
      offset: typeof raw.offset === 'number' ? raw.offset : (input.offset ?? 0),
      limit: typeof raw.limit === 'number' ? raw.limit : (input.limit ?? 20)
    }
  }

  async modpackVersions(projectId: string): Promise<ModrinthVersion[]> {
    const cached = this.versionsCache.get(`modpack:${projectId}`)
    if (cached && Date.now() - cached.at < CACHE_TTL_MS) return cached.versions

    const raw = (await this.request(
      `/project/${encodeURIComponent(projectId)}/version`
    )) as RawVersion[]
    if (!Array.isArray(raw)) throw new AppError('NETWORK', 'Invalid Modrinth version response.')

    const versions = raw.map((entry) => this.mapVersion(entry))
    // Newest first: the channel filter and update checks rely on this order.
    versions.sort((left, right) => right.datePublished.localeCompare(left.datePublished))
    this.versionsCache.set(`modpack:${projectId}`, { at: Date.now(), versions })
    return versions
  }

  async installModpack(
    input: ModrinthModpackInstallInput,
    onProgress?: (progress: ModpackInstallProgress) => void,
    signal?: AbortSignal
  ): Promise<ModrinthModpackInstallResult> {
    const report = (
      phase: ModpackInstallProgress['phase'],
      completed: number,
      total: number,
      label: string,
      instanceId: string | null,
      extra: {
        currentFile?: string | null
        bytes?: number
        totalBytes?: number
      } = {}
    ): void => {
      onProgress?.({
        phase,
        completed,
        total,
        label,
        instanceId,
        currentFile: extra.currentFile ?? null,
        bytes: extra.bytes ?? 0,
        totalBytes: extra.totalBytes ?? 0
      })
    }

    const project = await this.getProject(input.projectId)
    if (project.projectType !== 'modpack') {
      throw new AppError('VALIDATION', 'That project is not a Modrinth modpack.')
    }

    const versions = await this.modpackVersions(project.id)
    const version = input.versionId
      ? versions.find((candidate) => candidate.id === input.versionId) ??
        (await this.getVersion(input.versionId))
      : this.pickChannelVersion(versions, this.updateChannel()) ?? versions[0]
    if (!version) throw new AppError('NOT_FOUND', `No downloadable version for ${project.title}.`)

    const file = version.files.find((candidate) => candidate.primary) ?? version.files[0]
    if (!file) throw new AppError('VALIDATION', 'This modpack version has no file.')
    if (!/^https:\/\//.test(file.url)) throw new AppError('VALIDATION', 'Invalid modpack URL.')
    if (file.size > MAX_FILE_BYTES) throw new AppError('VALIDATION', 'That modpack is too large.')

    const downloadDirectory = path.join(this.cacheDirectory, 'modpacks')
    await mkdir(downloadDirectory, { recursive: true })
    const archivePath = path.join(downloadDirectory, `${version.id}.mrpack`)
    report('download-pack', 0, 1, `${project.title} ${version.versionNumber}`, null, {
      currentFile: file.fileName,
      bytes: 0,
      totalBytes: file.size
    })
    await downloadFiles(
      [
        {
          url: file.url,
          destination: archivePath,
          sha1: file.sha1,
          size: file.size,
          label: `${project.title} ${version.versionNumber}`
        }
      ],
      {
        fetchImpl: this.fetchImpl,
        userAgent: USER_AGENT,
        concurrency: 1,
        ...(signal === undefined ? {} : { signal }),
        onFileSettled: (completed, total) =>
          report('download-pack', completed, total, project.title, null, {
            currentFile: file.fileName,
            bytes: completed > 0 ? file.size : 0,
            totalBytes: file.size
          })
      }
    )

    const zip = new AdmZip(await readFile(archivePath))
    const index = readMrpackIndex(zip)

    report('create-instance', 0, 1, project.title, null)
    const name = this.instances.nextAvailableName(input.name?.trim() || project.title)
    const state = await this.instances.create({
      name,
      versionId: index.gameVersion,
      loader: index.loader,
      loaderVersion: index.loaderVersion
    })
    const instanceId = state.activeInstanceId
    if (!instanceId) throw new AppError('FS', 'Could not create an instance for this modpack.')
    report('create-instance', 1, 1, name, instanceId)

    try {
      const directory = this.instances.getDirectory(instanceId)
      const totalBytes = index.files.reduce((sum, entry) => sum + (entry.size ?? 0), 0)
      let downloadedBytes = 0
      report('download-files', 0, index.files.length, name, instanceId, {
        currentFile: null,
        bytes: 0,
        totalBytes
      })
      await downloadFiles(
        index.files.map((entry) => ({
          url: entry.url,
          destination: path.resolve(directory, entry.path),
          sha1: entry.sha1,
          ...(entry.size === null ? {} : { size: entry.size }),
          label: path.basename(entry.path)
        })),
        {
          fetchImpl: this.fetchImpl,
          userAgent: USER_AGENT,
          concurrency: 4,
          ...(signal === undefined ? {} : { signal }),
          onFileSettled: (completed, total, spec) => {
            downloadedBytes += spec.size ?? 0
            report('download-files', completed, total, name, instanceId, {
              currentFile: spec.label ?? path.basename(spec.destination),
              bytes: downloadedBytes,
              totalBytes
            })
          }
        }
      )
      report('overrides', 0, 1, name, instanceId)
      const overrides = await extractMrpackOverrides(zip, directory)
      report('overrides', 1, 1, name, instanceId)

      await this.tracker.write(directory, {
        schemaVersion: 1,
        source: 'modrinth',
        projectId: project.id,
        projectTitle: project.title,
        versionId: version.id,
        versionNumber: version.versionNumber,
        versionDate: version.datePublished,
        gameVersion: index.gameVersion,
        loader: index.loader,
        loaderVersion: index.loaderVersion,
        installedAt: Date.now(),
        files: index.files.map((entry) => ({ path: entry.path, sha1: entry.sha1 }))
      })

      return {
        state: this.instances.getState(),
        instanceId,
        name,
        files: index.files.length,
        overrides
      }
    } catch (error) {
      await this.instances.remove(instanceId).catch(() => undefined)
      if (isAbortError(error)) {
        throw new AppError('CANCELLED', 'The modpack install was cancelled.')
      }
      throw error
    }
  }

  /**
   * Installs a `.mrpack` chosen from disk. Same download / overrides / rollback
   * pipeline as the catalog path, but the pack has no Modrinth project id.
   */
  async installLocalMrpack(
    archivePath: string,
    name?: string,
    onProgress?: (progress: ModpackInstallProgress) => void,
    signal?: AbortSignal
  ): Promise<ModrinthModpackInstallResult> {
    try {
      return await this.installLocalMrpackArchive(archivePath, name, onProgress, signal)
    } catch (error) {
      if (isAbortError(error)) {
        throw new AppError('CANCELLED', 'The modpack install was cancelled.')
      }
      throw error
    }
  }

  private async installLocalMrpackArchive(
    archivePath: string,
    name?: string,
    onProgress?: (progress: ModpackInstallProgress) => void,
    signal?: AbortSignal
  ): Promise<ModrinthModpackInstallResult> {
    const zip = new AdmZip(await readFile(archivePath))
    const index = readMrpackIndex(zip)
    const report = (
      phase: ModpackInstallProgress['phase'],
      completed: number,
      total: number,
      label: string,
      instanceId: string | null,
      extra: { currentFile?: string | null; bytes?: number; totalBytes?: number } = {}
    ): void => {
      onProgress?.({
        phase,
        completed,
        total,
        label,
        instanceId,
        currentFile: extra.currentFile ?? null,
        bytes: extra.bytes ?? 0,
        totalBytes: extra.totalBytes ?? 0
      })
    }

    report('create-instance', 0, 1, index.name, null)
    const instanceName = this.instances.nextAvailableName(name?.trim() || index.name)
    const state = await this.instances.create({
      name: instanceName,
      versionId: index.gameVersion,
      loader: index.loader,
      loaderVersion: index.loaderVersion
    })
    const instanceId = state.activeInstanceId
    if (!instanceId) throw new AppError('FS', 'Could not create an instance for this modpack.')
    report('create-instance', 1, 1, instanceName, instanceId)

    try {
      const directory = this.instances.getDirectory(instanceId)
      const totalBytes = index.files.reduce((sum, entry) => sum + (entry.size ?? 0), 0)
      let downloadedBytes = 0
      report('download-files', 0, index.files.length, instanceName, instanceId, {
        currentFile: null,
        bytes: 0,
        totalBytes
      })
      await downloadFiles(
        index.files.map((entry) => ({
          url: entry.url,
          destination: path.resolve(directory, entry.path),
          sha1: entry.sha1,
          ...(entry.size === null ? {} : { size: entry.size }),
          label: path.basename(entry.path)
        })),
        {
          fetchImpl: this.fetchImpl,
          userAgent: USER_AGENT,
          concurrency: 4,
          ...(signal === undefined ? {} : { signal }),
          onFileSettled: (completed, total, spec) => {
            downloadedBytes += spec.size ?? 0
            report('download-files', completed, total, instanceName, instanceId, {
              currentFile: spec.label ?? path.basename(spec.destination),
              bytes: downloadedBytes,
              totalBytes
            })
          }
        }
      )
      report('overrides', 0, 1, instanceName, instanceId)
      const overrides = await extractMrpackOverrides(zip, directory)
      report('overrides', 1, 1, instanceName, instanceId)

      const versionId = index.versionId ?? `local-${Date.now()}`
      await this.tracker.write(directory, {
        schemaVersion: 1,
        source: 'local',
        projectId: 'local',
        projectTitle: index.name,
        versionId,
        versionNumber: index.versionId ?? 'local',
        versionDate: new Date().toISOString(),
        gameVersion: index.gameVersion,
        loader: index.loader,
        loaderVersion: index.loaderVersion,
        installedAt: Date.now(),
        files: index.files.map((entry) => ({ path: entry.path, sha1: entry.sha1 }))
      })

      return {
        state: this.instances.getState(),
        instanceId,
        name: instanceName,
        files: index.files.length,
        overrides
      }
    } catch (error) {
      await this.instances.remove(instanceId).catch(() => undefined)
      throw error
    }
  }

  /**
   * Reports whether the instance was created from a Modrinth modpack and whether
   * a newer pack version exists.
   */
  async modpackStatus(instanceId: string): Promise<ModpackStatus> {
    const instance = this.instances.getInstance(instanceId)
    const directory = this.instances.getDirectory(instanceId)
    const tracker = await this.tracker.read(directory)

    if (!tracker) {
      return {
        tracked: false,
        source: null,
        projectId: null,
        projectTitle: null,
        currentVersionId: null,
        currentVersionNumber: null,
        latestVersionId: null,
        latestVersionNumber: null,
        latestGameVersion: null,
        updateAvailable: false,
        checkFailed: false,
        gameVersionChanges: false,
        size: 0
      }
    }

    // CurseForge packs are reported by CurseForgeService; this fallback keeps
    // direct callers from pretending an update is available.
    if (tracker.source === 'curseforge') {
      return {
        tracked: true,
        source: 'curseforge',
        projectId: tracker.projectId,
        projectTitle: tracker.projectTitle,
        currentVersionId: tracker.versionId,
        currentVersionNumber: tracker.versionNumber,
        latestVersionId: tracker.versionId,
        latestVersionNumber: tracker.versionNumber,
        latestGameVersion: tracker.gameVersion,
        updateAvailable: false,
        checkFailed: false,
        gameVersionChanges: false,
        size: 0
      }
    }

    let checkFailed = false
    const versions = await this.modpackVersions(tracker.projectId).catch(() => {
      checkFailed = true
      return []
    })
    const latest = this.pickChannelVersion(versions, this.updateChannel())
    const file = latest?.files.find((candidate) => candidate.primary) ?? latest?.files[0]
    const latestGameVersion = latest?.gameVersions[0] ?? null
    const downgrade = Boolean(
      latest && this.isOlderThanInstalled(latest.datePublished, tracker.versionDate)
    )

    return {
      tracked: true,
      source: 'modrinth',
      projectId: tracker.projectId,
      projectTitle: tracker.projectTitle,
      currentVersionId: tracker.versionId,
      currentVersionNumber: tracker.versionNumber,
      latestVersionId: latest?.id ?? null,
      latestVersionNumber: latest?.versionNumber ?? null,
      latestGameVersion,
      updateAvailable: Boolean(latest && latest.id !== tracker.versionId && !downgrade),
      checkFailed: checkFailed && latest === undefined,
      gameVersionChanges: Boolean(latestGameVersion && latestGameVersion !== instance.versionId),
      size: file?.size ?? 0
    }
  }

  /**
   * Updates the instance in place to the newest pack version.
   *
   * Only files the previous pack installed are candidates for removal, and a
   * file is kept when its current SHA-1 differs from the recorded one (the user
   * replaced it). Saves and user-added files are never touched.
   */
  async updateModpack(
    instanceId: string,
    onProgress?: (progress: ModpackInstallProgress) => void,
    signal?: AbortSignal
  ): Promise<ModpackUpdateResult> {
    const instance = this.instances.getInstance(instanceId)
    const directory = this.instances.getDirectory(instanceId)
    const tracker = await this.tracker.read(directory)
    if (!tracker) {
      throw new AppError('VALIDATION', 'This instance was not created from a Modrinth modpack.')
    }
    if (tracker.source !== 'modrinth') {
      throw new AppError(
        'VALIDATION',
        'CurseForge modpacks cannot be updated automatically yet.'
      )
    }

    const versions = await this.modpackVersions(tracker.projectId)
    const latest = this.pickChannelVersion(versions, this.updateChannel())
    if (
      !latest ||
      latest.id === tracker.versionId ||
      this.isOlderThanInstalled(latest.datePublished, tracker.versionDate)
    ) {
      return {
        updated: false,
        versionNumber: tracker.versionNumber,
        added: 0,
        replaced: 0,
        removed: 0,
        skipped: 0,
        preserved: 0
      }
    }

    const file = latest.files.find((candidate) => candidate.primary) ?? latest.files[0]
    if (!file) throw new AppError('VALIDATION', 'This modpack version has no file.')
    if (!/^https:\/\//.test(file.url)) throw new AppError('VALIDATION', 'Invalid modpack URL.')

    const report = (
      phase: ModpackInstallProgress['phase'],
      completed: number,
      total: number,
      currentFile: string | null,
      bytes: number,
      totalBytes: number
    ): void => {
      onProgress?.({
        phase,
        completed,
        total,
        label: tracker.projectTitle,
        instanceId,
        currentFile,
        bytes,
        totalBytes
      })
    }

    const downloadDirectory = path.join(this.cacheDirectory, 'modpacks')
    await mkdir(downloadDirectory, { recursive: true })
    const archivePath = path.join(downloadDirectory, `${latest.id}.mrpack`)
    report('download-pack', 0, 1, file.fileName, 0, file.size)
    await downloadFiles(
      [{ url: file.url, destination: archivePath, sha1: file.sha1, size: file.size }],
      {
        fetchImpl: this.fetchImpl,
        userAgent: USER_AGENT,
        concurrency: 1,
        ...(signal === undefined ? {} : { signal }),
        onFileSettled: (completed, total) =>
          report('download-pack', completed, total, file.fileName, completed * file.size, file.size)
      }
    )

    const zip = new AdmZip(await readFile(archivePath))
    const index = readMrpackIndex(zip)

    const previous = new Map(tracker.files.map((entry) => [entry.path, entry.sha1]))
    const nextPaths = new Set(index.files.map((entry) => entry.path))

    let added = 0
    let replaced = 0
    let skipped = 0
    const downloads: DownloadSpec[] = []
    const replacements: Array<{ temporary: string; destination: string }> = []

    for (const entry of index.files) {
      const destination = path.resolve(directory, entry.path)
      const currentHash = await sha1File(destination).catch(() => null)
      if (currentHash === entry.sha1) {
        skipped += 1
        continue
      }
      if (previous.has(entry.path)) replaced += 1
      else added += 1

      // Download beside the target: the downloader skips files whose size
      // already matches, and an updated file often keeps the same size. The
      // final rename also means a failed download never damages the old file.
      const temporary = `${destination}.glastra-update`
      replacements.push({ temporary, destination })
      downloads.push({
        url: entry.url,
        destination: temporary,
        sha1: entry.sha1,
        ...(entry.size === null ? {} : { size: entry.size }),
        label: path.basename(entry.path)
      })
    }

    const totalBytes = downloads.reduce((sum, spec) => sum + (spec.size ?? 0), 0)
    let downloadedBytes = 0
    report('update-files', 0, downloads.length, null, 0, totalBytes)
    if (downloads.length > 0) {
      try {
        await downloadFiles(downloads, {
          fetchImpl: this.fetchImpl,
          userAgent: USER_AGENT,
          concurrency: 4,
          ...(signal === undefined ? {} : { signal }),
          onFileSettled: (completed, total, spec) => {
            downloadedBytes += spec.size ?? 0
            report(
              'update-files',
              completed,
              total,
              spec.label ?? path.basename(spec.destination),
              downloadedBytes,
              totalBytes
            )
          }
        })
      } catch (error) {
        // Remove half-written temporary files; the previous pack stays intact.
        await Promise.all(
          replacements.map(({ temporary }) => rm(temporary, { force: true }).catch(() => undefined))
        )
        if (isAbortError(error)) {
          throw new AppError('CANCELLED', 'The modpack update was cancelled.')
        }
        throw error
      }

      for (const { temporary, destination } of replacements) {
        await rename(temporary, destination).catch(async () => {
          await rm(destination, { force: true }).catch(() => undefined)
          await rename(temporary, destination)
        })
      }
    }

    let removed = 0
    let preserved = 0
    for (const entry of tracker.files) {
      if (nextPaths.has(entry.path)) continue
      const destination = path.resolve(directory, entry.path)
      const currentHash = await sha1File(destination).catch(() => null)
      if (currentHash === null) continue
      if (currentHash !== entry.sha1) {
        preserved += 1
        continue
      }
      await rm(destination, { force: true }).catch(() => undefined)
      removed += 1
    }

    report('overrides', 0, 1, null, 0, 0)
    await extractMrpackOverrides(zip, directory)

    await this.tracker.write(directory, {
      schemaVersion: 1,
      source: 'modrinth',
      projectId: tracker.projectId,
      projectTitle: tracker.projectTitle,
      versionId: latest.id,
      versionNumber: latest.versionNumber,
      versionDate: latest.datePublished,
      gameVersion: index.gameVersion,
      loader: index.loader,
      loaderVersion: index.loaderVersion,
      installedAt: tracker.installedAt,
      files: index.files.map((entry) => ({ path: entry.path, sha1: entry.sha1 }))
    })

    if (
      index.gameVersion !== instance.versionId ||
      index.loader !== instance.loader ||
      index.loaderVersion !== instance.loaderVersion
    ) {
      await this.instances
        .update({
          id: instanceId,
          name: instance.name,
          versionId: index.gameVersion,
          loader: index.loader,
          loaderVersion: index.loaderVersion
        })
        .catch(() => undefined)
    }

    report('overrides', 1, 1, null, 0, 0)

    return {
      updated: true,
      versionNumber: latest.versionNumber,
      added,
      replaced,
      removed,
      skipped,
      preserved
    }
  }

  /**
   * Compares installed mod files with the newest compatible Modrinth release.
   * Files are identified by SHA-1 so renamed or re-downloaded jars still match.
   */
  async checkUpdates(
    instanceId: string,
    folders?: InstanceContentFolder[]
  ): Promise<ModrinthUpdateCheckResult> {
    const instance = this.instances.getInstance(instanceId)
    const loader = modLoader(instance)
    const content = await this.content.getContent(instanceId)
    const scope = new Set<InstanceContentFolder>(
      folders && folders.length > 0 ? folders : ['mods', 'resourcepacks', 'shaderpacks']
    )

    const targets: Array<{ fileName: string; folder: InstanceContentFolder }> = []
    if (loader && scope.has('mods')) {
      for (const mod of content.mods) {
        if (mod.fileName.endsWith('.disabled')) continue
        targets.push({ fileName: mod.fileName, folder: 'mods' })
      }
    }
    if (scope.has('resourcepacks')) {
      for (const pack of content.resourcePacks) {
        targets.push({ fileName: pack.fileName, folder: 'resourcepacks' })
      }
    }
    if (scope.has('shaderpacks')) {
      for (const pack of content.shaderPacks) {
        targets.push({ fileName: pack.fileName, folder: 'shaderpacks' })
      }
    }

    const limited = targets.slice(0, 300)

    // Each entry needs two requests (hash lookup + project versions), so checking
    // a large pack sequentially takes minutes. A small bounded pool keeps the
    // API polite while cutting the wall time by roughly the pool size.
    const results = await mapLimit(limited, UPDATE_CHECK_CONCURRENCY, async (target) => {
      const directory = this.content.folderPath(instanceId, target.folder)
      const filePath = path.join(directory, target.fileName)
      const hash = await sha1File(filePath).catch(() => null)
      if (!hash) return null

      let rawVersion: unknown
      try {
        rawVersion = await this.request(`/version_file/${hash}?algorithm=sha1`)
      } catch {
        return { untracked: true as const }
      }

      const currentVersion = this.mapVersion(rawVersion as RawVersion)
      if (!currentVersion.projectId) return { untracked: true as const }

      const project = await this.getProject(currentVersion.projectId).catch(() => null)
      if (!project) return { checked: true as const }

      const versions = await this.fetchVersions(instance, project).catch(() => [])
      const latest = versions[0]
      if (!latest || latest.id === currentVersion.id) return { checked: true as const }

      const latestFile = latest.files.find((candidate) => candidate.primary) ?? latest.files[0]
      if (!latestFile) return { checked: true as const }

      return {
        checked: true as const,
        update: {
          projectId: project.id,
          title: project.title,
          folder: target.folder,
          currentFileName: target.fileName,
          currentVersionNumber: currentVersion.versionNumber || null,
          latestVersionId: latest.id,
          latestVersionNumber: latest.versionNumber,
          latestFileName: latestFile.fileName,
          sha1: latestFile.sha1,
          size: latestFile.size,
          url: latestFile.url
        } satisfies ModrinthUpdateEntry
      }
    })

    const updates: ModrinthUpdateEntry[] = []
    let checked = 0
    let untracked = 0

    for (const result of results) {
      if (!result) continue
      if ('untracked' in result) untracked += 1
      if ('checked' in result) checked += 1
      if ('update' in result && result.update) updates.push(result.update)
    }

    return { updates, checked, untracked }
  }

  /** Downloads the newest file for the selected projects and removes the old jars. */
  async applyUpdates(instanceId: string, projectIds: string[]): Promise<InstanceContent> {
    const targets = new Set(projectIds)
    const check = await this.checkUpdates(instanceId)
    const selected = check.updates.filter((entry) => targets.has(entry.projectId))
    if (selected.length === 0) return this.content.getContent(instanceId)

    const downloaded: Array<{ entry: ModrinthUpdateEntry; destination: string; folder: string }> = []

    for (const entry of selected) {
      if (!/^https:\/\//.test(entry.url)) {
        throw new AppError('VALIDATION', 'Invalid Modrinth download URL.')
      }
      if (entry.size > MAX_FILE_BYTES) {
        throw new AppError('VALIDATION', 'That file is too large to install.')
      }
      const folderPath = this.content.folderPath(instanceId, entry.folder)
      const destination = path.join(folderPath, entry.latestFileName)
      await downloadFiles(
        [
          {
            url: entry.url,
            destination,
            sha1: entry.sha1,
            size: entry.size,
            label: `${entry.title} ${entry.latestVersionNumber}`
          }
        ],
        { fetchImpl: this.fetchImpl, userAgent: USER_AGENT, concurrency: 1 }
      )
      downloaded.push({ entry, destination, folder: folderPath })
    }

    // Only remove the previous files after every download succeeded, so a failed
    // update can never leave the instance without a working mod or pack.
    for (const { entry, folder } of downloaded) {
      if (entry.currentFileName === entry.latestFileName) continue
      await rm(path.join(folder, entry.currentFileName), { force: true }).catch(() => undefined)
      await rm(`${path.join(folder, entry.currentFileName)}.disabled`, { force: true }).catch(
        () => undefined
      )
    }

    return this.content.getContent(instanceId)
  }

  private modTrackerPath(instanceId: string): string {
    return path.join(this.instances.getDirectory(instanceId), MOD_TRACKER_FILE)
  }

  private async readModTracker(instanceId: string): Promise<ModInstallTracker> {
    try {
      const raw = JSON.parse(await readFile(this.modTrackerPath(instanceId), 'utf8')) as Partial<ModInstallTracker>
      if (raw.schemaVersion !== 1 || !raw.projects || typeof raw.projects !== 'object') {
        return { schemaVersion: 1, projects: {} }
      }
      const projects: Record<string, ModInstallRecord> = {}
      for (const [projectId, value] of Object.entries(raw.projects)) {
        if (!value || typeof value.versionId !== 'string' || !Array.isArray(value.files)) continue
        projects[projectId] = {
          versionId: value.versionId,
          versionNumber: typeof value.versionNumber === 'string' ? value.versionNumber : '',
          files: value.files.filter((file): file is string => typeof file === 'string'),
          installedAt: typeof value.installedAt === 'number' ? value.installedAt : 0
        }
      }
      return { schemaVersion: 1, projects }
    } catch {
      return { schemaVersion: 1, projects: {} }
    }
  }

  private async writeModTracker(instanceId: string, tracker: ModInstallTracker): Promise<void> {
    await writeFile(this.modTrackerPath(instanceId), `${JSON.stringify(tracker, null, 2)}\n`, 'utf8')
  }

  async install(input: ModrinthInstallInput): Promise<ModrinthInstallResult> {
    const instance = this.instances.getInstance(input.instanceId)
    const project = await this.getProject(input.projectId)
    const loader = modLoader(instance)
    if (project.projectType === 'mod' && !loader) {
      throw new AppError('VALIDATION', 'Modrinth mods require a Fabric, NeoForge, or Forge instance.')
    }

    const version = input.versionId
      ? await this.getVersion(input.versionId)
      : (await this.fetchVersions(instance, project))[0]
    if (!version) {
      throw new AppError('NOT_FOUND', `No compatible version for ${project.title}.`)
    }
    if (version.projectId !== project.id && project.slug !== input.projectId) {
      throw new AppError('VALIDATION', 'The selected file does not belong to this project.')
    }

    const current = await this.content.getContent(instance.id)
    const installedNames = new Set(
      current.mods.map((mod) => normalizeModFileName(mod.fileName))
    )
    const modsByNormalizedName = new Map(
      current.mods.map((mod) => [normalizeModFileName(mod.fileName), mod])
    )
    const packNames =
      project.projectType === 'resourcepack'
        ? new Set(current.resourcePacks.map((pack) => pack.fileName))
        : project.projectType === 'shader'
          ? new Set(current.shaderPacks.map((pack) => pack.fileName))
          : new Set<string>()

    const tracker = await this.readModTracker(instance.id)
    let trackerDirty = false

    // Older installs predate the provenance tracker and may not have a Fabric
    // id matching the Modrinth slug. Any installed file that appears in this
    // project's Modrinth version list is still recognised as its old version
    // so a version switch can replace it instead of stacking duplicates.
    let rootProjectFileNames: Set<string> | null = null
    if (project.projectType === 'mod' && !tracker.projects[project.id]) {
      try {
        const knownVersions = await this.fetchVersions(instance, project)
        rootProjectFileNames = new Set(
          knownVersions.flatMap((candidate) =>
            candidate.files.map((file) => normalizeModFileName(file.fileName))
          )
        )
      } catch {
        rootProjectFileNames = null
      }
    }

    // Files that currently represent this project: recorded provenance first,
    // then a best-effort fallback on Fabric mod ids for pre-tracker installs.
    const existingModFilesFor = (target: ModrinthProject): string[] => {
      const files = new Set<string>()
      const record = tracker.projects[target.id]
      if (record) {
        for (const name of record.files) {
          const existing = modsByNormalizedName.get(normalizeModFileName(name))
          if (existing) files.add(existing.fileName)
        }
      }
      for (const mod of current.mods) {
        if (mod.id && (mod.id === target.slug || mod.id === target.id)) {
          files.add(mod.fileName)
        }
      }
      if (target.id === project.id && rootProjectFileNames) {
        for (const mod of current.mods) {
          if (rootProjectFileNames.has(normalizeModFileName(mod.fileName))) {
            files.add(mod.fileName)
          }
        }
      }
      return [...files]
    }

    let targetAlreadyInstalled = false
    const replacementFiles = new Set<string>()
    const plans: PlanItem[] = []
    const skipped: Array<{ title: string; reason: string }> = []
    const optional: Array<{ projectId: string; title: string }> = []
    const plannedProjects = new Set<string>()
    const visiting = new Set<string>()

    const resolve = async (
      targetProject: ModrinthProject,
      targetVersion: ModrinthVersion,
      required: boolean,
      isRoot = false
    ): Promise<void> => {
      if (plannedProjects.has(targetProject.id) || visiting.has(targetProject.id)) return
      if (targetProject.projectType === 'mod' && !targetVersion.gameVersions.includes(instance.versionId)) {
        if (required) throw new AppError('NOT_FOUND', `${targetProject.title} is not compatible with ${instance.versionId}.`)
        return
      }

      const file = targetVersion.files.find((candidate) => candidate.primary) ?? targetVersion.files[0]
      if (!file) throw new AppError('VALIDATION', `${targetProject.title} has no downloadable file.`)
      const folder: InstanceContentFolder =
        targetProject.projectType === 'resourcepack'
          ? 'resourcepacks'
          : targetProject.projectType === 'shader'
            ? 'shaderpacks'
            : 'mods'
      const destination = path.join(this.content.folderPath(instance.id, folder), file.fileName)

      if (targetProject.projectType === 'mod') {
        const existingFiles = existingModFilesFor(targetProject)
        const record = tracker.projects[targetProject.id]
        const exactFileInstalled = installedNames.has(normalizeModFileName(file.fileName))

        if (isRoot) {
          const sameTrackedVersion = Boolean(
            record && record.versionId === targetVersion.id && existingFiles.length > 0
          )
          if (exactFileInstalled || sameTrackedVersion) {
            targetAlreadyInstalled = true
            skipped.push({ title: targetProject.title, reason: 'already-installed' })
            // Remember legacy installs too, so a later version switch can replace them.
            tracker.projects[targetProject.id] = {
              versionId: targetVersion.id,
              versionNumber: targetVersion.versionNumber,
              files: [file.fileName],
              installedAt: record?.installedAt ?? Date.now()
            }
            trackerDirty = true
            return
          }
          if (await this.exists(destination)) {
            skipped.push({ title: targetProject.title, reason: 'file-exists' })
            return
          }
          // Installing a different version of an already-installed mod replaces
          // the old file(s) once the new download has succeeded.
          for (const existingFile of existingFiles) replacementFiles.add(existingFile)
        } else {
          if (exactFileInstalled || existingFiles.length > 0) {
            skipped.push({ title: targetProject.title, reason: 'already-installed' })
            return
          }
          if (await this.exists(destination)) {
            skipped.push({ title: targetProject.title, reason: 'file-exists' })
            return
          }
        }
      } else {
        const alreadyInstalled = packNames.has(file.fileName)
        if (alreadyInstalled) {
          skipped.push({ title: targetProject.title, reason: 'already-installed' })
          return
        }
        if (await this.exists(destination)) {
          skipped.push({ title: targetProject.title, reason: 'file-exists' })
          return
        }
      }

      visiting.add(targetProject.id)
      plans.push({ project: targetProject, version: targetVersion, folder, targetName: file.fileName })
      plannedProjects.add(targetProject.id)

      if (targetProject.projectType !== 'mod') {
        visiting.delete(targetProject.id)
        return
      }

      for (const dependency of targetVersion.dependencies) {
        if (dependency.type === 'optional') {
          if (dependency.projectId) {
            const optionalProject = await this.getProject(dependency.projectId).catch(() => null)
            if (optionalProject) optional.push({ projectId: optionalProject.id, title: optionalProject.title })
          }
          continue
        }
        if (dependency.type === 'incompatible') {
          throw new AppError('VALIDATION', `${targetProject.title} is incompatible with another selected dependency.`)
        }
        if (dependency.type === 'embedded' || !dependency.projectId) continue

        const dependencyProject = await this.getProject(dependency.projectId)
        const dependencyVersion = dependency.versionId
          ? await this.getVersion(dependency.versionId)
          : (await this.fetchVersions(instance, dependencyProject))[0]
        if (!dependencyVersion) {
          throw new AppError('NOT_FOUND', `No compatible version for dependency ${dependencyProject.title}.`)
        }
        await resolve(dependencyProject, dependencyVersion, true)
      }

      visiting.delete(targetProject.id)
    }

    await resolve(project, version, true, true)

    const downloads = plans.map((plan) => {
      const file = plan.version.files.find((candidate) => candidate.primary) ?? plan.version.files[0]!
      if (!/^https:\/\//.test(file.url)) throw new AppError('VALIDATION', 'Invalid Modrinth download URL.')
      if (file.size > MAX_FILE_BYTES) throw new AppError('VALIDATION', 'That file is too large to install.')
      return {
        spec: {
          url: file.url,
          destination: path.join(this.content.folderPath(instance.id, plan.folder), file.fileName),
          sha1: file.sha1,
          size: file.size,
          label: `${plan.project.title} ${plan.version.versionNumber}`
        },
        plan
      }
    })

    for (const folder of new Set(plans.map((plan) => plan.folder))) {
      await mkdir(this.content.folderPath(instance.id, folder), { recursive: true })
    }

    await downloadFiles(
      downloads.map((item) => item.spec),
      {
        fetchImpl: this.fetchImpl,
        userAgent: USER_AGENT,
        concurrency: 3
      }
    )

    if (replacementFiles.size > 0) {
      const plannedNames = new Set(plans.map((plan) => normalizeModFileName(plan.targetName)))
      for (const existingFile of replacementFiles) {
        if (plannedNames.has(normalizeModFileName(existingFile))) continue
        await rm(
          path.join(this.content.folderPath(instance.id, 'mods'), existingFile),
          { force: true }
        ).catch(() => undefined)
      }
    }

    const updatedContent = await this.content.getContent(instance.id)

    const now = Date.now()
    for (const { plan } of downloads) {
      if (plan.project.projectType !== 'mod') continue
      const file = plan.version.files.find((candidate) => candidate.primary) ?? plan.version.files[0]!
      tracker.projects[plan.project.id] = {
        versionId: plan.version.id,
        versionNumber: plan.version.versionNumber,
        files: [file.fileName],
        installedAt: now
      }
      trackerDirty = true
    }
    // Drop provenance for files that were removed outside Glastra.
    const survivingMods = new Set(
      updatedContent.mods.map((mod) => normalizeModFileName(mod.fileName))
    )
    for (const [projectId, record] of Object.entries(tracker.projects)) {
      if (record.files.some((name) => survivingMods.has(normalizeModFileName(name)))) continue
      delete tracker.projects[projectId]
      trackerDirty = true
    }
    if (trackerDirty && project.projectType === 'mod') {
      await this.writeModTracker(instance.id, tracker).catch(() => undefined)
    }

    return {
      content: updatedContent,
      alreadyInstalled: targetAlreadyInstalled,
      installed: downloads.map(({ plan }) => {
        const file = plan.version.files.find((candidate) => candidate.primary) ?? plan.version.files[0]!
        return {
          projectId: plan.project.id,
          title: plan.project.title,
          versionNumber: plan.version.versionNumber,
          fileName: file.fileName
        }
      }),
      skipped,
      optional
    }
  }

  private async fetchVersions(
    instance: GameInstance,
    project: ModrinthProject
  ): Promise<ModrinthVersion[]> {
    const cacheKey = `${instance.versionId}:${instance.loader}:${project.projectType}:${project.id}`
    const cached = this.versionsCache.get(cacheKey)
    if (cached && Date.now() - cached.at < CACHE_TTL_MS) return cached.versions

    const params = new URLSearchParams({
      game_versions: JSON.stringify([instance.versionId])
    })
    const loader = modLoader(instance)
    if (project.projectType === 'mod' && loader) params.set('loaders', JSON.stringify([loader]))

    const raw = (await this.request(
      `/project/${encodeURIComponent(project.id)}/version?${params.toString()}`
    )) as RawVersion[]
    if (!Array.isArray(raw)) throw new AppError('NETWORK', 'Invalid Modrinth version response.')

    const versions = raw.map((entry) => this.mapVersion(entry))
    this.versionsCache.set(cacheKey, { at: Date.now(), versions })
    return versions
  }

  private async getVersion(versionId: string): Promise<ModrinthVersion> {
    const raw = (await this.request(`/version/${encodeURIComponent(versionId)}`)) as RawVersion
    return this.mapVersion(raw)
  }

  private async getProject(projectId: string): Promise<ModrinthProject> {
    const cached = this.projectCache.get(projectId)
    if (cached && Date.now() - cached.at < CACHE_TTL_MS) return cached.project

    const raw = (await this.request(`/project/${encodeURIComponent(projectId)}`)) as RawProject
    const projectType = this.projectType(raw.project_type)
    if (!projectType) throw new AppError('NETWORK', 'Unsupported Modrinth project type.')

    const project: ModrinthProject = {
      id: this.string(raw.id) ?? projectId,
      slug: this.string(raw.slug) ?? projectId,
      title: this.string(raw.title) ?? projectId,
      description: this.string(raw.description) ?? '',
      body: this.string(raw.body) ?? '',
      iconUrl: this.string(raw.icon_url),
      downloads: this.number(raw.downloads),
      follows: this.number(raw.followers),
      categories: this.stringArray(raw.categories),
      projectType,
      gameVersions: this.stringArray(raw.game_versions),
      loaders: this.stringArray(raw.loaders),
      sourceUrl: this.string(raw.source_url),
      issuesUrl: this.string(raw.issues_url)
    }
    this.projectCache.set(projectId, { at: Date.now(), project })
    return project
  }

  private mapSearchHit(raw: Record<string, unknown>): ModrinthSearchHit {
    const projectType = this.projectType(raw.project_type) ?? 'mod'
    return {
      id: this.string(raw.project_id) ?? this.string(raw.slug) ?? '',
      slug: this.string(raw.slug) ?? '',
      title: this.string(raw.title) ?? 'Unknown project',
      description: this.string(raw.description) ?? '',
      author: this.string(raw.author) ?? '',
      iconUrl: this.string(raw.icon_url),
      downloads: this.number(raw.downloads),
      follows: this.number(raw.follows),
      categories: this.stringArray(raw.categories),
      projectType,
      latestVersion: this.string(raw.latest_version),
      dateModified: this.string(raw.date_modified)
    }
  }

  private mapVersion(raw: RawVersion): ModrinthVersion {
    const files = Array.isArray(raw.files) ? raw.files : []
    return {
      id: this.string(raw.id) ?? '',
      projectId: this.string(raw.project_id) ?? '',
      name: this.string(raw.name) ?? '',
      versionNumber: this.string(raw.version_number) ?? '',
      versionType:
        raw.version_type === 'beta' || raw.version_type === 'alpha' ? raw.version_type : 'release',
      gameVersions: this.stringArray(raw.game_versions),
      loaders: this.stringArray(raw.loaders),
      datePublished: this.string(raw.date_published) ?? '',
      downloads: this.number(raw.downloads),
      changelog: this.string(raw.changelog),
      files: files.map((entry) => this.mapFile(entry)),
      dependencies: (Array.isArray(raw.dependencies) ? raw.dependencies : []).map((entry) =>
        this.mapDependency(entry)
      )
    }
  }

  private mapFile(raw: unknown): ModrinthVersion['files'][number] {
    const file = (raw ?? {}) as RawFile
    const url = this.string(file.url)
    const fileName = this.string(file.filename)
    const sha1 = this.string(file.hashes?.sha1)
    if (!url || !fileName || !sha1) {
      throw new AppError('NETWORK', 'Modrinth returned an incomplete file entry.')
    }
    if (
      path.basename(fileName) !== fileName ||
      fileName.length > 255 ||
      fileName === '.' ||
      fileName === '..' ||
      fileName.includes('\0')
    ) {
      throw new AppError('VALIDATION', 'Modrinth returned an unsafe file name.')
    }
    return {
      url,
      fileName,
      size: this.number(file.size),
      sha1,
      sha512: this.string(file.hashes?.sha512),
      primary: file.primary === true
    }
  }

  private mapDependency(raw: unknown): ModrinthDependency {
    const dep = (raw ?? {}) as RawDependency
    const type = this.string(dep.dependency_type)
    return {
      projectId: this.string(dep.project_id),
      versionId: this.string(dep.version_id),
      fileName: this.string(dep.file_name),
      type:
        type === 'required' || type === 'optional' || type === 'incompatible' || type === 'embedded'
          ? type
          : 'required'
    }
  }

  private projectType(value: unknown): ModrinthProjectType | null {
    return value === 'mod' || value === 'resourcepack' || value === 'shader' || value === 'modpack'
      ? value
      : null
  }

  private async request(route: string): Promise<unknown> {
    const response = await this.fetchImpl(`${API}${route}`, {
      headers: { Accept: 'application/json', 'User-Agent': USER_AGENT },
      signal: AbortSignal.timeout(20_000)
    })
    if (!response.ok) {
      if (response.status === 404) throw new AppError('NOT_FOUND', 'Modrinth project was not found.')
      if (response.status === 429) throw new AppError('NETWORK', 'Modrinth rate limit reached. Try again shortly.')
      throw new AppError('NETWORK', `Modrinth returned HTTP ${response.status}.`)
    }
    return (await response.json()) as unknown
  }

  private string(value: unknown): string | null {
    return typeof value === 'string' && value.length > 0 ? value : null
  }

  private number(value: unknown): number {
    return typeof value === 'number' && Number.isFinite(value) ? value : 0
  }

  private stringArray(value: unknown): string[] {
    return Array.isArray(value) ? value.filter((entry): entry is string => typeof entry === 'string') : []
  }

  private async exists(file: string): Promise<boolean> {
    try {
      await stat(file)
      return true
    } catch {
      return false
    }
  }
}

function modLoader(instance: GameInstance): 'fabric' | 'neoforge' | 'forge' | null {
  if (instance.loader === 'fabric') return 'fabric'
  if (instance.loader === 'neoforge') return 'neoforge'
  if (instance.loader === 'forge') return 'forge'
  return null
}

async function mapLimit<T, R>(
  items: readonly T[],
  limit: number,
  worker: (item: T) => Promise<R>
): Promise<R[]> {
  const results = new Array<R>(items.length)
  let next = 0

  const runners = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const index = next
      next += 1
      results[index] = await worker(items[index]!)
    }
  })

  await Promise.all(runners)
  return results
}
