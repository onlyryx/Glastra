import { mkdir, readFile, rename, rm } from 'node:fs/promises'
import path from 'node:path'
import AdmZip from 'adm-zip'
import type {
  CurseForgeFile,
  CurseForgeInstallResult,
  CurseForgeModpackInstallInput,
  CurseForgeModpackInstallResult,
  CurseForgeProject,
  CurseForgeProjectDetail,
  CurseForgeProjectType,
  CurseForgeSearchResult,
  InstanceContentFolder,
  ModpackInstallProgress,
  ModpackStatus,
  ModpackUpdateChannel,
  ModpackUpdateResult
} from '@shared/models'
import { AppError } from '../errors'
import { readCurseForgeManifest, type CurseForgeManifest } from './curseforge-manifest'
import { downloadFiles, type DownloadSpec } from './minecraft/download'
import { isAbortError, throwIfAborted } from './minecraft/errors'
import { sha1File } from './minecraft/files'
import { extractArchiveOverrides } from './mrpack'
import type { InstanceContentService } from './instance-content'
import type { InstanceService } from './instances'
import type { ModpackTrackerService } from './modpack-tracker'
import type { SettingsService } from './settings'
import { logger } from './logger'

const GAME_ID = 432
const CLASS_ID_BY_TYPE: Record<CurseForgeProjectType, number> = {
  mod: 6,
  resourcepack: 12,
  shader: 6552,
  modpack: 4471
}
const TYPE_BY_CLASS_ID = new Map<number, CurseForgeProjectType>(
  (Object.entries(CLASS_ID_BY_TYPE) as Array<[CurseForgeProjectType, number]>).map(
    ([type, classId]) => [classId, type]
  )
)
const FOLDER_BY_TYPE: Record<'mod' | 'resourcepack' | 'shader', InstanceContentFolder> = {
  mod: 'mods',
  resourcepack: 'resourcepacks',
  shader: 'shaderpacks'
}
const WEBSITE_PATH: Record<CurseForgeProjectType, string> = {
  mod: 'mc-mods',
  resourcepack: 'texture-packs',
  shader: 'shaders',
  modpack: 'modpacks'
}
const USER_AGENT = 'Glastra (https://github.com/Glastra)'
const MAX_ATTEMPTS = 3
/** A stalled proxy connection must not leave the UI loading forever. */
const REQUEST_TIMEOUT_MS = 15_000
const PAGE_SIZE = 20
const BULK_CHUNK_SIZE = 50
const BULK_CONCURRENCY = 4

interface RawProject {
  id?: unknown
  name?: unknown
  slug?: unknown
  summary?: unknown
  classId?: unknown
  downloadCount?: unknown
  dateModified?: unknown
  logo?: { thumbnailUrl?: unknown; url?: unknown }
  categories?: Array<{ name?: unknown }>
  authors?: Array<{ name?: unknown }>
  description?: unknown
  links?: { websiteUrl?: unknown }
}

interface RawFile {
  id?: unknown
  displayName?: unknown
  fileName?: unknown
  fileLength?: unknown
  releaseType?: unknown
  fileDate?: unknown
  gameVersions?: unknown
  isAvailable?: unknown
  hashes?: Array<{ algo?: unknown; value?: unknown }>
}

function decodeEntities(value: string): string {
  return value
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
}

function stripHtml(value: string): string {
  return decodeEntities(value.replace(/<[^>]+>/g, ' '))
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 4000)
}

function mapFile(raw: RawFile): CurseForgeFile | null {
  if (typeof raw.id !== 'number' || typeof raw.fileName !== 'string') return null
  if (raw.isAvailable === false) return null
  const sha1 = Array.isArray(raw.hashes)
    ? raw.hashes.find((hash) => hash.algo === 1 && typeof hash.value === 'string')?.value
    : null
  return {
    id: raw.id,
    displayName: typeof raw.displayName === 'string' ? raw.displayName : raw.fileName,
    fileName: raw.fileName,
    fileLength: typeof raw.fileLength === 'number' ? raw.fileLength : 0,
    releaseType: typeof raw.releaseType === 'number' ? raw.releaseType : 1,
    gameVersions: Array.isArray(raw.gameVersions)
      ? raw.gameVersions.filter((entry): entry is string => typeof entry === 'string')
      : [],
    fileDate: typeof raw.fileDate === 'string' ? raw.fileDate : '',
    sha1: typeof sha1 === 'string' ? sha1 : null
  }
}

function mapProject(raw: RawProject): CurseForgeProject {
  const logoUrl =
    typeof raw.logo?.thumbnailUrl === 'string'
      ? raw.logo.thumbnailUrl
      : typeof raw.logo?.url === 'string'
        ? raw.logo.url
        : null
  return {
    id: typeof raw.id === 'number' ? raw.id : 0,
    name: typeof raw.name === 'string' ? raw.name : 'Unknown',
    slug: typeof raw.slug === 'string' ? raw.slug : '',
    summary: typeof raw.summary === 'string' ? raw.summary : '',
    logoUrl: logoUrl !== null && /^https:\/\//.test(logoUrl) ? logoUrl : null,
    downloads: typeof raw.downloadCount === 'number' ? raw.downloadCount : 0,
    categories: Array.isArray(raw.categories)
      ? raw.categories
          .map((category) => (typeof category?.name === 'string' ? category.name : null))
          .filter((name): name is string => name !== null)
      : [],
    authors: Array.isArray(raw.authors)
      ? raw.authors
          .map((author) => (typeof author?.name === 'string' ? author.name : null))
          .filter((name): name is string => name !== null)
      : []
  }
}

/** CurseForge CDN paths follow `/files/<id/1000>/<id%1000>/<fileName>`. */
function fallbackDownloadUrl(fileId: number, fileName: string): string {
  return `https://edge.forgecdn.net/files/${Math.floor(fileId / 1000)}/${fileId % 1000}/${encodeURIComponent(fileName)}`
}

/** Newest pack file by publish date (fetchFiles sorts newest first). */
function pickLatestFile(files: readonly CurseForgeFile[]): CurseForgeFile | null {
  return files[0] ?? null
}

/**
 * Picks the newest file allowed by the update channel. `release` keeps only
 * releaseType 1 (release); `beta` also allows beta (2) and alpha (3).
 */
function pickChannelFile(
  files: readonly CurseForgeFile[],
  channel: ModpackUpdateChannel
): CurseForgeFile | null {
  if (channel === 'beta') return files[0] ?? null
  return files.find((file) => file.releaseType === 1) ?? null
}

/** True when the candidate was published before the installed version. */
function isOlderThanInstalled(
  candidateDate: string | null | undefined,
  installedDate: string | null | undefined
): boolean {
  if (!candidateDate || !installedDate) return false
  const candidate = Date.parse(candidateDate)
  const installed = Date.parse(installedDate)
  if (Number.isNaN(candidate) || Number.isNaN(installed)) return false
  return candidate < installed
}

/** Turns "15.0.0-beta.6 for 26.3" into "15.0.0-beta.6" for concise labels. */
function cleanVersionLabel(displayName: string): string {
  const cleaned = displayName.replace(/\s+for\s+.+$/i, '').trim()
  return cleaned.length > 0 ? cleaned : displayName
}

/** Extracts the Minecraft version from a CurseForge file's game versions. */
function gameVersionOfFile(file: CurseForgeFile): string | null {
  return file.gameVersions.find((value) => /^\d+(\.\d+)*$/.test(value)) ?? null
}

function chunk<T>(items: readonly T[], size: number): T[][] {
  const chunks: T[][] = []
  for (let index = 0; index < items.length; index += size) {
    chunks.push(items.slice(index, index + size))
  }
  return chunks
}

async function mapLimit<T, R>(
  items: readonly T[],
  limit: number,
  mapper: (item: T, index: number) => Promise<R>
): Promise<R[]> {
  const results: R[] = new Array(items.length)
  let next = 0
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    for (;;) {
      const index = next
      next += 1
      if (index >= items.length) return
      results[index] = await mapper(items[index]!, index)
    }
  })
  await Promise.all(workers)
  return results
}

interface ProjectMeta {
  name: string
  slug: string
  classId: number
  projectType: CurseForgeProjectType
}

/**
 * CurseForge content through a configurable keyless proxy (MCIM by default).
 * The official API needs an API key; the proxy mirrors the same structure so the
 * mapping below follows the documented v1 responses.
 */
export class CurseForgeService {
  constructor(
    private readonly settings: SettingsService,
    private readonly instances: InstanceService,
    private readonly content: InstanceContentService,
    private readonly tracker: ModpackTrackerService,
    private readonly cacheDirectory: string,
    private readonly fetchImpl: typeof fetch = fetch
  ) {}

  private baseUrl(): string {
    const configured = this.settings.get().curseForgeProxyUrl.trim()
    const base = (configured || 'https://mod.mcimirror.top/curseforge').replace(/\/+$/, '')
    return `${base}/v1`
  }

  private signalFor(signal?: AbortSignal): AbortSignal {
    const timeout = AbortSignal.timeout(REQUEST_TIMEOUT_MS)
    if (!signal) return timeout
    if (typeof AbortSignal.any === 'function') return AbortSignal.any([timeout, signal])
    return timeout
  }

  private async send<T>(
    pathname: string,
    options: {
      method?: 'GET' | 'POST'
      params?: Record<string, string | number | undefined>
      body?: unknown
      signal?: AbortSignal
    } = {}
  ): Promise<T> {
    const url = new URL(`${this.baseUrl()}${pathname}`)
    for (const [key, value] of Object.entries(options.params ?? {})) {
      if (value === undefined) continue
      url.searchParams.set(key, String(value))
    }

    let lastError: unknown = null
    for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt += 1) {
      throwIfAborted(options.signal)
      try {
        const response = await this.fetchImpl(url, {
          method: options.method ?? 'GET',
          headers: {
            accept: 'application/json',
            'user-agent': USER_AGENT,
            ...(options.body === undefined ? {} : { 'content-type': 'application/json' })
          },
          ...(options.body === undefined ? {} : { body: JSON.stringify(options.body) }),
          signal: this.signalFor(options.signal)
        })
        if (response.ok) {
          return (await response.json()) as T
        }
        lastError = new AppError(
          'NETWORK',
          `CurseForge proxy responded with ${response.status}.`
        )
        if (response.status < 500 && response.status !== 429) break
      } catch (error) {
        if (isAbortError(error) && options.signal?.aborted) throw error
        lastError = error
      }
      await new Promise((resolve) => setTimeout(resolve, 400 * attempt))
    }

    logger.warn('CurseForge request failed', { pathname, error: lastError })
    throw lastError instanceof Error
      ? lastError
      : new AppError('NETWORK', 'Could not reach the CurseForge proxy.')
  }

  private request<T>(
    pathname: string,
    params: Record<string, string | number | undefined> = {},
    signal?: AbortSignal
  ): Promise<T> {
    return this.send<T>(pathname, { params, signal })
  }

  private post<T>(pathname: string, body: unknown, signal?: AbortSignal): Promise<T> {
    return this.send<T>(pathname, { method: 'POST', body, signal })
  }

  async search(
    query: string,
    projectType: CurseForgeProjectType,
    index = 0
  ): Promise<CurseForgeSearchResult> {
    const payload = await this.request<{
      data?: RawProject[]
      pagination?: { totalCount?: unknown }
    }>('/mods/search', {
      gameId: GAME_ID,
      classId: CLASS_ID_BY_TYPE[projectType],
      searchFilter: query.trim() === '' ? undefined : query.trim(),
      sortField: 2,
      sortOrder: 'desc',
      index,
      pageSize: PAGE_SIZE
    })

    return {
      projects: (payload.data ?? []).map(mapProject).filter((project) => project.id > 0),
      total: typeof payload.pagination?.totalCount === 'number' ? payload.pagination.totalCount : 0
    }
  }

  private async fetchProjectMeta(projectId: number, signal?: AbortSignal): Promise<ProjectMeta> {
    const payload = await this.request<{ data?: RawProject }>(`/mods/${projectId}`, {}, signal)
    const data = payload.data ?? {}
    const classId = typeof data.classId === 'number' ? data.classId : CLASS_ID_BY_TYPE.mod
    return {
      name: typeof data.name === 'string' ? data.name : 'Unknown',
      slug: typeof data.slug === 'string' ? data.slug : '',
      classId,
      projectType: TYPE_BY_CLASS_ID.get(classId) ?? 'mod'
    }
  }

  private async fetchFiles(projectId: number, signal?: AbortSignal): Promise<CurseForgeFile[]> {
    const payload = await this.request<{ data?: RawFile[] }>(
      `/mods/${projectId}/files`,
      { pageSize: 50 },
      signal
    )
    return (payload.data ?? [])
      .map(mapFile)
      .filter((file): file is CurseForgeFile => file !== null)
      .sort((left, right) => right.fileDate.localeCompare(left.fileDate))
  }

  private async fetchFileMeta(
    projectId: number,
    fileId: number,
    signal?: AbortSignal
  ): Promise<CurseForgeFile> {
    const payload = await this.request<{ data?: RawFile }>(
      `/mods/${projectId}/files/${fileId}`,
      {},
      signal
    )
    const file = payload.data ? mapFile(payload.data) : null
    if (!file) throw new AppError('NOT_FOUND', 'That CurseForge file is unavailable.')
    return file
  }

  async project(projectId: number): Promise<CurseForgeProjectDetail> {
    const payload = await this.request<{ data?: RawProject }>(`/mods/${projectId}`)
    const raw = payload.data ?? {}
    const mapped = mapProject(raw)
    const classId = typeof raw.classId === 'number' ? raw.classId : CLASS_ID_BY_TYPE.mod
    const projectType = TYPE_BY_CLASS_ID.get(classId) ?? 'mod'
    const files = await this.fetchFiles(projectId)
    const rawDescription = typeof raw.description === 'string' ? raw.description : ''

    return {
      ...mapped,
      classId,
      projectType,
      // The MCIM proxy omits the long description; fall back to the summary.
      description: stripHtml(rawDescription) || mapped.summary,
      websiteUrl:
        typeof raw.links?.websiteUrl === 'string'
          ? raw.links.websiteUrl
          : `https://www.curseforge.com/minecraft/${WEBSITE_PATH[projectType]}/${mapped.slug}`,
      files
    }
  }

  /**
   * Resolves a file download URL through the proxy, falling back to the
   * deterministic Forge CDN path when the proxy cannot resolve one.
   */
  private async resolveDownloadUrl(
    projectId: number,
    fileId: number,
    fileName: string,
    signal?: AbortSignal
  ): Promise<string> {
    let resolved: string | null = null
    try {
      const payload = await this.request<{ data?: unknown } | string>(
        `/mods/${projectId}/files/${fileId}/download-url`,
        {},
        signal
      )
      resolved =
        typeof payload === 'string'
          ? payload
          : typeof (payload as { data?: unknown }).data === 'string'
            ? ((payload as { data: string }).data as string)
            : null
    } catch (error) {
      if (isAbortError(error)) throw error
      resolved = null
    }

    if (resolved && /^https:\/\//.test(resolved)) return resolved
    return fallbackDownloadUrl(fileId, fileName)
  }

  async install(
    instanceId: string,
    projectId: number,
    fileId: number
  ): Promise<CurseForgeInstallResult> {
    const instance = this.instances.getInstance(instanceId)
    const project = await this.fetchProjectMeta(projectId)
    if (project.projectType === 'modpack') {
      throw new AppError('VALIDATION', 'Use the modpack install action for CurseForge modpacks.')
    }
    if (project.projectType === 'mod' && instance.loader === 'vanilla') {
      throw new AppError('VALIDATION', 'Install a Fabric, NeoForge or Forge instance first.')
    }

    const file = await this.fetchFileMeta(projectId, fileId)
    const lowerName = file.fileName.toLowerCase()
    if (project.projectType === 'mod' && !lowerName.endsWith('.jar')) {
      throw new AppError('VALIDATION', 'Only mod jars can be installed from CurseForge.')
    }
    if (project.projectType !== 'mod' && !lowerName.endsWith('.zip')) {
      throw new AppError('VALIDATION', 'Only zip archives can be installed as resource packs or shaders.')
    }

    const folder = FOLDER_BY_TYPE[project.projectType]
    const destination = path.join(this.content.folderPath(instanceId, folder), path.basename(file.fileName))

    if (file.sha1) {
      const existing = await sha1File(destination).catch(() => null)
      if (existing === file.sha1) {
        return {
          content: await this.content.getContent(instanceId),
          fileName: path.basename(file.fileName),
          installed: false,
          folder
        }
      }
    }

    const downloadUrl = await this.resolveDownloadUrl(projectId, fileId, file.fileName)
    await mkdir(path.dirname(destination), { recursive: true })
    await downloadFiles(
      [
        {
          url: downloadUrl,
          destination,
          ...(file.sha1 ? { sha1: file.sha1 } : {}),
          ...(file.fileLength > 0 ? { size: file.fileLength } : {}),
          label: path.basename(file.fileName)
        }
      ],
      {
        fetchImpl: this.fetchImpl,
        userAgent: USER_AGENT,
        concurrency: 1
      }
    )

    return {
      content: await this.content.getContent(instanceId),
      fileName: path.basename(file.fileName),
      installed: true,
      folder
    }
  }

  private async bulkProjects(
    ids: number[],
    signal?: AbortSignal
  ): Promise<Map<number, ProjectMeta>> {
    const map = new Map<number, ProjectMeta>()
    const unique = [...new Set(ids)]
    try {
      for (const ids_ of chunk(unique, BULK_CHUNK_SIZE)) {
        throwIfAborted(signal)
        const payload = await this.post<{ data?: RawProject[] }>('/mods', { modIds: ids_ }, signal)
        for (const raw of payload.data ?? []) {
          if (typeof raw.id !== 'number') continue
          const classId = typeof raw.classId === 'number' ? raw.classId : CLASS_ID_BY_TYPE.mod
          map.set(raw.id, {
            name: typeof raw.name === 'string' ? raw.name : 'Unknown',
            slug: typeof raw.slug === 'string' ? raw.slug : '',
            classId,
            projectType: TYPE_BY_CLASS_ID.get(classId) ?? 'mod'
          })
        }
      }
    } catch (error) {
      if (isAbortError(error)) throw error
      logger.warn('CurseForge bulk mod lookup failed; falling back to class defaults', { error })
    }
    return map
  }

  private async bulkFiles(
    ids: number[],
    signal?: AbortSignal
  ): Promise<Map<number, CurseForgeFile>> {
    const map = new Map<number, CurseForgeFile>()
    const unique = [...new Set(ids)]
    try {
      for (const ids_ of chunk(unique, BULK_CHUNK_SIZE)) {
        throwIfAborted(signal)
        const payload = await this.post<{ data?: RawFile[] }>(
          '/mods/files',
          { fileIds: ids_ },
          signal
        )
        for (const raw of payload.data ?? []) {
          const file = mapFile(raw)
          if (file) map.set(file.id, file)
        }
      }
    } catch (error) {
      if (isAbortError(error)) throw error
      logger.warn('CurseForge bulk file lookup failed; falling back to per-file requests', {
        error
      })
    }
    return map
  }

  /**
   * Installs a CurseForge modpack as a new instance: downloads the pack archive,
   * resolves manifest files through the proxy, creates the instance, downloads
   * each file into its class folder and extracts overrides. Supports abort.
   */
  async installModpack(
    input: CurseForgeModpackInstallInput,
    onProgress?: (progress: ModpackInstallProgress) => void,
    signal?: AbortSignal
  ): Promise<CurseForgeModpackInstallResult> {
    try {
      return await this.runModpackInstall(input, onProgress, signal)
    } catch (error) {
      if (isAbortError(error)) {
        throw new AppError('CANCELLED', 'The modpack install was cancelled.')
      }
      throw error
    }
  }

  /**
   * Installs a CurseForge modpack archive chosen from disk. File ids inside the
   * manifest still resolve through the configured CurseForge proxy / CDN.
   */
  async installLocalModpack(
    archivePath: string,
    name?: string,
    onProgress?: (progress: ModpackInstallProgress) => void,
    signal?: AbortSignal
  ): Promise<CurseForgeModpackInstallResult> {
    try {
      return await this.installLocalModpackArchive(archivePath, name, onProgress, signal)
    } catch (error) {
      if (isAbortError(error)) {
        throw new AppError('CANCELLED', 'The modpack install was cancelled.')
      }
      throw error
    }
  }

  private async installLocalModpackArchive(
    archivePath: string,
    name?: string,
    onProgress?: (progress: ModpackInstallProgress) => void,
    signal?: AbortSignal
  ): Promise<CurseForgeModpackInstallResult> {
    throwIfAborted(signal)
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

    const zip = new AdmZip(await readFile(archivePath))
    const manifest = readCurseForgeManifest(zip)
    report('create-instance', 0, 1, manifest.name, null)
    const { planned } = await this.planManifestFiles(manifest, signal)
    const instanceName = this.instances.nextAvailableName(name?.trim() || manifest.name)
    const state = await this.instances.create({
      name: instanceName,
      versionId: manifest.gameVersion,
      loader: manifest.loader,
      loaderVersion: manifest.loaderVersion
    })
    const instanceId = state.activeInstanceId
    if (!instanceId) throw new AppError('FS', 'Could not create an instance for this modpack.')
    report('create-instance', 1, 1, instanceName, instanceId)

    try {
      const directory = this.instances.getDirectory(instanceId)
      for (const folder of new Set(planned.map((item) => item.folder))) {
        await mkdir(this.content.folderPath(instanceId, folder), { recursive: true })
      }

      const totalBytes = planned.reduce((sum, item) => sum + (item.file.fileLength || 0), 0)
      report('download-files', 0, planned.length, instanceName, instanceId, {
        bytes: 0,
        totalBytes
      })

      const specs = await mapLimit(planned, BULK_CONCURRENCY, async (item) => {
        const url = await this.resolveDownloadUrl(
          item.projectId,
          item.file.id,
          item.file.fileName,
          signal
        )
        return {
          url,
          destination: path.resolve(directory, item.relativePath),
          ...(item.file.sha1 ? { sha1: item.file.sha1 } : {}),
          ...(item.file.fileLength > 0 ? { size: item.file.fileLength } : {}),
          label: path.basename(item.file.fileName)
        }
      })

      let downloadedBytes = 0
      if (specs.length > 0) {
        await downloadFiles(specs, {
          fetchImpl: this.fetchImpl,
          userAgent: USER_AGENT,
          concurrency: BULK_CONCURRENCY,
          ...(signal === undefined ? {} : { signal }),
          onFileSettled: (completed, total, spec) => {
            downloadedBytes += spec.size ?? 0
            report('download-files', completed, total, instanceName, instanceId, {
              currentFile: spec.label ?? null,
              bytes: downloadedBytes,
              totalBytes
            })
          }
        })
      }

      report('overrides', 0, 1, instanceName, instanceId)
      const overrides = await extractArchiveOverrides(
        zip,
        [`${manifest.overridesFolder}/`],
        directory
      )
      report('overrides', 1, 1, instanceName, instanceId)

      await this.tracker.write(directory, {
        schemaVersion: 1,
        source: 'local',
        projectId: 'local',
        projectTitle: manifest.name,
        versionId: `local-${Date.now()}`,
        versionNumber: manifest.version || 'local',
        versionDate: new Date().toISOString(),
        gameVersion: manifest.gameVersion,
        loader: manifest.loader,
        loaderVersion: manifest.loaderVersion,
        installedAt: Date.now(),
        files: planned.map((item) => ({
          path: item.relativePath,
          sha1: item.file.sha1 ?? ''
        }))
      })

      return {
        state: this.instances.getState(),
        instanceId,
        name: instanceName,
        files: specs.length,
        overrides
      }
    } catch (error) {
      await this.instances.remove(instanceId).catch(() => undefined)
      throw error
    }
  }

  /** Resolves every manifest file to a class folder and concrete file metadata. */
  private async planManifestFiles(
    manifest: CurseForgeManifest,
    signal?: AbortSignal
  ): Promise<{
    planned: Array<{
      projectId: number
      file: CurseForgeFile
      relativePath: string
      folder: InstanceContentFolder
    }>
    skipped: number
  }> {
    const projectIds = manifest.files.map((entry) => entry.projectId)
    const fileIds = manifest.files.map((entry) => entry.fileId)
    const [projectMap, fileMap] = await Promise.all([
      this.bulkProjects(projectIds, signal),
      this.bulkFiles(fileIds, signal)
    ])

    const missingFileIds = [...new Set(fileIds)].filter((id) => !fileMap.has(id))
    if (missingFileIds.length > 0) {
      const fetched = await mapLimit(missingFileIds, BULK_CONCURRENCY, async (fileId) => {
        const entry = manifest.files.find((candidate) => candidate.fileId === fileId)
        if (!entry) return null
        return this.fetchFileMeta(entry.projectId, fileId, signal).catch(() => null)
      })
      for (const meta of fetched) {
        if (meta) fileMap.set(meta.id, meta)
      }
    }

    throwIfAborted(signal)

    const planned: Array<{
      projectId: number
      file: CurseForgeFile
      relativePath: string
      folder: InstanceContentFolder
    }> = []
    const seenPaths = new Set<string>()
    let skipped = 0

    for (const entry of manifest.files) {
      const meta = fileMap.get(entry.fileId)
      if (!meta) {
        skipped += 1
        continue
      }
      const classId = projectMap.get(entry.projectId)?.classId ?? CLASS_ID_BY_TYPE.mod
      const type = TYPE_BY_CLASS_ID.get(classId) ?? 'mod'
      const folder: InstanceContentFolder =
        type === 'resourcepack' ? 'resourcepacks' : type === 'shader' ? 'shaderpacks' : 'mods'
      const fileName = path.basename(meta.fileName)
      const relativePath = `${folder}/${fileName}`
      if (seenPaths.has(relativePath)) continue
      seenPaths.add(relativePath)
      planned.push({ projectId: entry.projectId, file: meta, relativePath, folder })
    }

    return { planned, skipped }
  }

  /**
   * Checks whether the tracked CurseForge modpack has a newer file than the
   * installed one. Network/proxy failures are surfaced via `checkFailed` so the
   * UI does not claim the pack is up to date.
   */
  async modpackStatus(instanceId: string): Promise<ModpackStatus> {
    const instance = this.instances.getInstance(instanceId)
    const directory = this.instances.getDirectory(instanceId)
    const tracker = await this.tracker.read(directory)

    if (!tracker || tracker.source !== 'curseforge') {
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

    const projectId = Number(tracker.projectId)
    let latest: CurseForgeFile | null = null
    let checkFailed = false
    if (Number.isInteger(projectId) && projectId > 0) {
      try {
        const files = await this.fetchFiles(projectId)
        latest = pickChannelFile(files, this.settings.get().modpackUpdateChannel)
      } catch {
        checkFailed = true
      }
    } else {
      checkFailed = true
    }

    const latestGameVersion = latest ? gameVersionOfFile(latest) : null
    const downgrade = Boolean(
      latest && isOlderThanInstalled(latest.fileDate, tracker.versionDate)
    )
    return {
      tracked: true,
      source: 'curseforge',
      projectId: tracker.projectId,
      projectTitle: tracker.projectTitle,
      currentVersionId: tracker.versionId,
      currentVersionNumber: tracker.versionNumber,
      latestVersionId: latest ? String(latest.id) : null,
      latestVersionNumber: latest ? cleanVersionLabel(latest.displayName || latest.fileName) : null,
      latestGameVersion,
      updateAvailable: Boolean(
        latest && String(latest.id) !== tracker.versionId && !downgrade
      ),
      checkFailed: checkFailed && latest === null,
      gameVersionChanges: Boolean(latestGameVersion && latestGameVersion !== instance.versionId),
      size: latest?.fileLength ?? 0
    }
  }

  /**
   * Updates a CurseForge modpack instance in place to the newest pack file.
   * Mirrors the Modrinth update rules: changed files are replaced via temporary
   * files, dropped files are removed only when unmodified, and saves or
   * user-added files are never touched.
   */
  async updateModpack(
    instanceId: string,
    onProgress?: (progress: ModpackInstallProgress) => void,
    signal?: AbortSignal
  ): Promise<ModpackUpdateResult> {
    try {
      return await this.runModpackUpdate(instanceId, onProgress, signal)
    } catch (error) {
      if (isAbortError(error)) {
        throw new AppError('CANCELLED', 'The modpack update was cancelled.')
      }
      throw error
    }
  }

  private async runModpackUpdate(
    instanceId: string,
    onProgress?: (progress: ModpackInstallProgress) => void,
    signal?: AbortSignal
  ): Promise<ModpackUpdateResult> {
    throwIfAborted(signal)
    const instance = this.instances.getInstance(instanceId)
    const directory = this.instances.getDirectory(instanceId)
    const tracker = await this.tracker.read(directory)
    if (!tracker) {
      throw new AppError('VALIDATION', 'This instance was not created from a modpack.')
    }
    if (tracker.source !== 'curseforge') {
      throw new AppError('VALIDATION', 'This instance was not created from a CurseForge modpack.')
    }
    const projectId = Number(tracker.projectId)
    if (!Number.isInteger(projectId) || projectId <= 0) {
      throw new AppError('VALIDATION', 'The tracked CurseForge project id is invalid.')
    }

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

    const files = await this.fetchFiles(projectId, signal)
    const latest = pickChannelFile(files, this.settings.get().modpackUpdateChannel)
    if (
      !latest ||
      String(latest.id) === tracker.versionId ||
      isOlderThanInstalled(latest.fileDate, tracker.versionDate)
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

    const versionLabel = latest.displayName || latest.fileName
    const downloadDirectory = path.join(this.cacheDirectory, 'modpacks')
    await mkdir(downloadDirectory, { recursive: true })
    const archivePath = path.join(downloadDirectory, `cf-${latest.id}.zip`)
    const archiveUrl = await this.resolveDownloadUrl(projectId, latest.id, latest.fileName, signal)

    report('download-pack', 0, 1, latest.fileName, 0, latest.fileLength)
    await downloadFiles(
      [
        {
          url: archiveUrl,
          destination: archivePath,
          ...(latest.sha1 ? { sha1: latest.sha1 } : {}),
          ...(latest.fileLength > 0 ? { size: latest.fileLength } : {}),
          label: latest.fileName
        }
      ],
      {
        fetchImpl: this.fetchImpl,
        userAgent: USER_AGENT,
        concurrency: 1,
        ...(signal === undefined ? {} : { signal })
      }
    )
    report('download-pack', 1, 1, latest.fileName, latest.fileLength, latest.fileLength)

    throwIfAborted(signal)
    const zip = new AdmZip(await readFile(archivePath))
    const manifest = readCurseForgeManifest(zip)
    const { planned, skipped: metadataSkipped } = await this.planManifestFiles(manifest, signal)

    const previous = new Map(tracker.files.map((entry) => [entry.path, entry.sha1]))
    const nextPaths = new Set(planned.map((item) => item.relativePath))

    let added = 0
    let replaced = 0
    let skipped = metadataSkipped
    const pending: Array<{
      item: (typeof planned)[number]
      destination: string
      temporary: string
    }> = []

    for (const item of planned) {
      throwIfAborted(signal)
      const destination = path.resolve(directory, item.relativePath)
      const currentHash = await sha1File(destination).catch(() => null)
      if (item.file.sha1 && currentHash === item.file.sha1) {
        skipped += 1
        continue
      }
      if (previous.has(item.relativePath)) replaced += 1
      else added += 1
      pending.push({
        item,
        destination,
        temporary: `${destination}.glastra-update`
      })
    }

    const totalBytes = pending.reduce((sum, entry) => sum + (entry.item.file.fileLength || 0), 0)
    report('update-files', 0, pending.length, null, 0, totalBytes)

    if (pending.length > 0) {
      let downloadedBytes = 0
      try {
        const specs: DownloadSpec[] = await mapLimit(pending, BULK_CONCURRENCY, async (entry) => {
          const url = await this.resolveDownloadUrl(
            entry.item.projectId,
            entry.item.file.id,
            entry.item.file.fileName,
            signal
          )
          return {
            url,
            destination: entry.temporary,
            ...(entry.item.file.sha1 ? { sha1: entry.item.file.sha1 } : {}),
            ...(entry.item.file.fileLength > 0 ? { size: entry.item.file.fileLength } : {}),
            label: path.basename(entry.item.file.fileName)
          }
        })
        await downloadFiles(specs, {
          fetchImpl: this.fetchImpl,
          userAgent: USER_AGENT,
          concurrency: BULK_CONCURRENCY,
          ...(signal === undefined ? {} : { signal }),
          onFileSettled: (completed, total, spec) => {
            downloadedBytes += spec.size ?? 0
            report('update-files', completed, total, spec.label ?? null, downloadedBytes, totalBytes)
          }
        })
      } catch (error) {
        // Drop half-written temporaries; the installed pack stays untouched.
        await Promise.all(
          pending.map((entry) => rm(entry.temporary, { force: true }).catch(() => undefined))
        )
        throw error
      }

      for (const entry of pending) {
        await rename(entry.temporary, entry.destination).catch(async () => {
          await rm(entry.destination, { force: true }).catch(() => undefined)
          await rename(entry.temporary, entry.destination)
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
      // Without a recorded hash we cannot prove the file is untouched, so keep it.
      if (entry.sha1 === '' || currentHash !== entry.sha1) {
        preserved += 1
        continue
      }
      await rm(destination, { force: true }).catch(() => undefined)
      removed += 1
    }

    report('overrides', 0, 1, null, 0, 0)
    await extractArchiveOverrides(zip, [`${manifest.overridesFolder}/`], directory)
    report('overrides', 1, 1, null, 0, 0)

    const versionNumber = manifest.version || cleanVersionLabel(versionLabel)
    await this.tracker.write(directory, {
      schemaVersion: 1,
      source: 'curseforge',
      projectId: tracker.projectId,
      projectTitle: tracker.projectTitle,
      versionId: String(latest.id),
      versionNumber,
      versionDate: latest.fileDate,
      gameVersion: manifest.gameVersion,
      loader: manifest.loader,
      loaderVersion: manifest.loaderVersion,
      installedAt: tracker.installedAt,
      files: planned.map((item) => ({
        path: item.relativePath,
        sha1: item.file.sha1 ?? ''
      }))
    })

    if (
      manifest.gameVersion !== instance.versionId ||
      manifest.loader !== instance.loader ||
      manifest.loaderVersion !== instance.loaderVersion
    ) {
      await this.instances
        .update({
          id: instanceId,
          name: instance.name,
          versionId: manifest.gameVersion,
          loader: manifest.loader,
          loaderVersion: manifest.loaderVersion
        })
        .catch(() => undefined)
    }

    return {
      updated: true,
      versionNumber,
      added,
      replaced,
      removed,
      skipped,
      preserved
    }
  }

  private async runModpackInstall(
    input: CurseForgeModpackInstallInput,
    onProgress?: (progress: ModpackInstallProgress) => void,
    signal?: AbortSignal
  ): Promise<CurseForgeModpackInstallResult> {
    throwIfAborted(signal)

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

    const project = await this.fetchProjectMeta(input.projectId, signal)
    if (project.projectType !== 'modpack') {
      throw new AppError('VALIDATION', 'That project is not a CurseForge modpack.')
    }

    let file: CurseForgeFile | null = null
    if (input.fileId) {
      file = await this.fetchFileMeta(input.projectId, input.fileId, signal)
    } else {
      const files = await this.fetchFiles(input.projectId, signal)
      file =
        pickChannelFile(files, this.settings.get().modpackUpdateChannel) ??
        pickLatestFile(files)
    }
    if (!file) throw new AppError('NOT_FOUND', 'This modpack has no downloadable file.')

    const versionLabel = file.displayName || file.fileName
    const downloadDirectory = path.join(this.cacheDirectory, 'modpacks')
    await mkdir(downloadDirectory, { recursive: true })
    const archivePath = path.join(downloadDirectory, `cf-${file.id}.zip`)

    const archiveUrl = await this.resolveDownloadUrl(
      input.projectId,
      file.id,
      file.fileName,
      signal
    )
    report('download-pack', 0, 1, versionLabel, null, {
      currentFile: file.fileName,
      bytes: 0,
      totalBytes: file.fileLength
    })
    await downloadFiles(
      [
        {
          url: archiveUrl,
          destination: archivePath,
          ...(file.sha1 ? { sha1: file.sha1 } : {}),
          ...(file.fileLength > 0 ? { size: file.fileLength } : {}),
          label: file.fileName
        }
      ],
      {
        fetchImpl: this.fetchImpl,
        userAgent: USER_AGENT,
        concurrency: 1,
        ...(signal === undefined ? {} : { signal })
      }
    )
    report('download-pack', 1, 1, versionLabel, null, {
      currentFile: file.fileName,
      bytes: file.fileLength,
      totalBytes: file.fileLength
    })

    throwIfAborted(signal)
    const zip = new AdmZip(await readFile(archivePath))
    const manifest = readCurseForgeManifest(zip)

    // Resolve metadata for every manifest file before creating anything, so a
    // metadata failure never leaves a half-built instance behind.
    const { planned, skipped } = await this.planManifestFiles(manifest, signal)
    void skipped

    const packTitle = manifest.name || project.name
    report('create-instance', 0, 1, packTitle, null)
    const name = this.instances.nextAvailableName(input.name?.trim() || packTitle)
    const state = await this.instances.create({
      name,
      versionId: manifest.gameVersion,
      loader: manifest.loader,
      loaderVersion: manifest.loaderVersion
    })
    const instanceId = state.activeInstanceId
    if (!instanceId) throw new AppError('FS', 'Could not create an instance for this modpack.')
    report('create-instance', 1, 1, name, instanceId)

    try {
      const directory = this.instances.getDirectory(instanceId)
      for (const folder of new Set(planned.map((item) => item.folder))) {
        await mkdir(this.content.folderPath(instanceId, folder), { recursive: true })
      }

      const totalBytes = planned.reduce((sum, item) => sum + (item.file.fileLength || 0), 0)
      report('download-files', 0, planned.length, name, instanceId, {
        bytes: 0,
        totalBytes
      })

      const specs = await mapLimit(planned, BULK_CONCURRENCY, async (item) => {
        const url = await this.resolveDownloadUrl(
          item.projectId,
          item.file.id,
          item.file.fileName,
          signal
        )
        return {
          url,
          destination: path.resolve(directory, item.relativePath),
          ...(item.file.sha1 ? { sha1: item.file.sha1 } : {}),
          ...(item.file.fileLength > 0 ? { size: item.file.fileLength } : {}),
          label: path.basename(item.file.fileName)
        }
      })

      let downloadedBytes = 0
      if (specs.length > 0) {
        await downloadFiles(specs, {
          fetchImpl: this.fetchImpl,
          userAgent: USER_AGENT,
          concurrency: BULK_CONCURRENCY,
          ...(signal === undefined ? {} : { signal }),
          onFileSettled: (completed, total, spec) => {
            downloadedBytes += spec.size ?? 0
            report('download-files', completed, total, name, instanceId, {
              currentFile: spec.label ?? null,
              bytes: downloadedBytes,
              totalBytes
            })
          }
        })
      }

      report('overrides', 0, 1, name, instanceId)
      const overrides = await extractArchiveOverrides(
        zip,
        [`${manifest.overridesFolder}/`],
        directory
      )
      report('overrides', 1, 1, name, instanceId)

      await this.tracker.write(directory, {
        schemaVersion: 1,
        source: 'curseforge',
        projectId: String(input.projectId),
        projectTitle: project.name,
        versionId: String(file.id),
        versionNumber: manifest.version || versionLabel,
        versionDate: file.fileDate,
        gameVersion: manifest.gameVersion,
        loader: manifest.loader,
        loaderVersion: manifest.loaderVersion,
        installedAt: Date.now(),
        files: planned.map((item) => ({
          path: item.relativePath,
          sha1: item.file.sha1 ?? ''
        }))
      })

      return {
        state: this.instances.getState(),
        instanceId,
        name,
        files: specs.length,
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
}
