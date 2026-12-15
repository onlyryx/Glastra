import { spawn, type ChildProcess } from 'node:child_process'
import path from 'node:path'
import { createInterface } from 'node:readline'
import AdmZip from 'adm-zip'
import type {
  InstallOptions,
  InstalledVersionInfo,
  LaunchCommand,
  LaunchCommandOptions,
  LaunchOptions,
  MinecraftAssetIndexJson,
  MinecraftEngineOptions,
  MinecraftInstallMarker,
  MinecraftVersionJson,
  VersionEntryLike
} from './types'
import {
  abortError,
  errorMessage,
  isAbortError,
  MinecraftEngineError,
  throwIfAborted
} from './errors'
import {
  assetIndexPath,
  assetObjectPath,
  assetObjectUrl,
  normalizeAssetHash,
  parseAssetIndexJson,
  virtualAssetPath
} from './assets'
import { buildLaunchCommand } from './arguments'
import { downloadFiles, type DownloadSpec } from './download'
import {
  copyFileAtomic,
  ensureDirectory,
  nonEmptyFileExists,
  pathExists,
  readJsonFile,
  removeDirectory,
  resolveWithin,
  writeFileAtomic,
  writeJsonAtomic
} from './files'
import { planLibraries } from './library'
import { ProgressTracker } from './progress'
import { createRuleContext, DEFAULT_FEATURES } from './rules'
import { isValidVersionId, isSafeDownloadUrl, parseVersionJson } from './version-json'
import { bmclapiClientJar, bmclapiVersionJson, downloadCandidates, type DownloadSource } from '../mirror'

const USER_AGENT = 'Glastra/0.1.0'
const NETWORK_TIMEOUT_MS = 30_000
const VERSION_MARKER = '.glastra-installed.json'

interface FetchOptions {
  fetchImpl?: typeof fetch
  signal?: AbortSignal
  source?: DownloadSource
}

export class MinecraftEngine {
  private readonly dataDir: string
  private readonly versionsDir: string
  private readonly librariesDir: string
  private readonly assetsDir: string
  private readonly launcherName: string
  private readonly launcherVersion: string

  constructor(options: MinecraftEngineOptions) {
    this.dataDir = path.resolve(options.dataDir)
    this.versionsDir = path.join(this.dataDir, 'versions')
    this.librariesDir = path.join(this.dataDir, 'libraries')
    this.assetsDir = path.join(this.dataDir, 'assets')
    this.launcherName = options.launcherName ?? 'Glastra'
    this.launcherVersion = options.launcherVersion ?? '0.1.0'
  }

  versionJsonPath(versionId: string): string {
    this.assertVersionId(versionId)
    return path.join(this.versionsDir, versionId, `${versionId}.json`)
  }

  async isInstalled(entry: VersionEntryLike): Promise<boolean> {
    const versionDir = path.join(this.versionsDir, entry.id)
    const marker = path.join(versionDir, VERSION_MARKER)
    const jsonPath = path.join(versionDir, `${entry.id}.json`)
    const clientJar = entryClientJarPath(versionDir, entry.id)

    return (
      (await pathExists(marker)) &&
      (await nonEmptyFileExists(jsonPath)) &&
      (await nonEmptyFileExists(clientJar))
    )
  }

  async versionJson(
    entry: VersionEntryLike,
    options: FetchOptions & { force?: boolean } = {}
  ): Promise<MinecraftVersionJson> {
    this.assertVersionId(entry.id)
    if (!isSafeDownloadUrl(entry.url)) {
      throw new MinecraftEngineError(
        'INVALID_ENTRY',
        `Version ${entry.id} has an invalid manifest URL.`
      )
    }

    const cachePath = this.versionJsonPath(entry.id)

    if (!options.force) {
      const cached = await this.readCachedVersionJson(cachePath, entry.id)
      if (cached) return cached
    }

    try {
      const raw = await this.fetchJson(entry.url, options, bmclapiVersionJson(entry.id))
      const parsed = parseVersionJson(raw, entry.url)

      if (parsed.id !== entry.id) {
        throw new MinecraftEngineError(
          'INVALID_VERSION',
          `Version JSON id "${parsed.id}" does not match manifest id "${entry.id}".`
        )
      }

      await writeJsonAtomic(cachePath, raw)
      return parsed
    } catch (error) {
      if (isAbortError(error)) throw error
      const cached = await this.readCachedVersionJson(cachePath, entry.id)
      if (cached) return cached

      throw new MinecraftEngineError(
        'NETWORK',
        `Could not download version metadata for ${entry.id}: ${errorMessage(error)}.`,
        { cause: error }
      )
    }
  }

  /**
   * Installs everything required to run one version. Existing files with the
   * expected size (or checksum where no size is supplied) are reused, so this is
   * safe to call before every launch.
   */
  async install(entry: VersionEntryLike, options: InstallOptions = {}): Promise<InstalledVersionInfo> {
    this.assertVersionId(entry.id)
    const tracker = new ProgressTracker(options.onProgress)
    const versionDir = path.join(this.versionsDir, entry.id)
    const clientJarPath = entryClientJarPath(versionDir, entry.id)
    const nativesDir = path.join(versionDir, 'natives')
    const force = options.force === true
    const fetchImpl = options.fetchImpl ?? globalThis.fetch

    tracker.report('version', 0, 1, `Reading ${entry.id}`)

    const version = await this.versionJson(entry, {
      fetchImpl,
      ...(options.signal === undefined ? {} : { signal: options.signal }),
      ...(options.source === undefined ? {} : { source: options.source }),
      force: false
    })
    throwIfAborted(options.signal)

    const clientDownload = version.downloads?.client
    if (!clientDownload) {
      throw new MinecraftEngineError(
        'INVALID_VERSION',
        `Version ${entry.id} does not include a client download.`
      )
    }

    await downloadFiles(
      [
        {
          url: clientDownload.url,
          mirrorUrl: bmclapiClientJar(entry.id),
          destination: clientJarPath,
          ...(clientDownload.sha1 === undefined ? {} : { sha1: clientDownload.sha1 }),
          ...(clientDownload.size === undefined ? {} : { size: clientDownload.size }),
          label: `${entry.id} client`
        }
      ],
      {
        fetchImpl,
        ...(options.signal === undefined ? {} : { signal: options.signal }),
        force,
        userAgent: USER_AGENT,
        source: options.source,
        onFileSettled: (completed, total) => tracker.report('version', completed, total)
      }
    )
    throwIfAborted(options.signal)

    const context = createRuleContext(DEFAULT_FEATURES)
    const plan = planLibraries(version.libraries, this.librariesDir, context)

    if (plan.classpathDownloads.length > 0) {
      tracker.report('libraries', 0, plan.classpathDownloads.length)
      await downloadFiles(plan.classpathDownloads, {
        fetchImpl,
        ...(options.signal === undefined ? {} : { signal: options.signal }),
        force,
        userAgent: USER_AGENT,
        source: options.source,
        onFileSettled: (completed, total) =>
          tracker.report('libraries', completed, total)
      })
    } else {
      tracker.report('libraries', 0, 0)
    }
    throwIfAborted(options.signal)

    const assetIndexId = version.assetIndex?.id ?? version.assets ?? 'legacy'
    const indexObject = version.assetIndex
      ? await this.installAssets(
          version,
          tracker,
          fetchImpl,
          force,
          options.signal,
          options.source
        )
      : null
    throwIfAborted(options.signal)

    if (plan.nativeDownloads.length > 0) {
      tracker.report('natives', 0, plan.nativeDownloads.length)
      await downloadFiles(plan.nativeDownloads, {
        fetchImpl,
        ...(options.signal === undefined ? {} : { signal: options.signal }),
        force,
        userAgent: USER_AGENT,
        source: options.source,
        onFileSettled: (completed, total) => tracker.report('natives', completed, total)
      })
    } else {
      tracker.report('natives', 0, 0)
    }
    throwIfAborted(options.signal)

    await this.extractNatives(nativesDir, plan.nativeArchives, options.signal)

    const classpath = [...plan.classpath, clientJarPath]
    const marker: MinecraftInstallMarker = {
      schemaVersion: 1,
      id: entry.id,
      type: entry.type,
      installedAt: new Date().toISOString(),
      assetIndexId,
      assetIndexPath: indexObject?.path ?? '',
      clientJarPath,
      classpath,
      nativesDir
    }

    await writeJsonAtomic(path.join(versionDir, VERSION_MARKER), marker)
    tracker.complete(`Minecraft ${entry.id} is ready`)

    return {
      id: entry.id,
      type: entry.type,
      versionDir,
      versionJsonPath: this.versionJsonPath(entry.id),
      clientJarPath,
      assetIndexId,
      assetsDir: this.assetsDir,
      librariesDir: this.librariesDir,
      nativesDir,
      classpath,
      requiredJavaMajor: version.javaVersion?.majorVersion ?? 8,
      versionJson: version
    }
  }

  buildLaunchCommand(
    info: InstalledVersionInfo,
    options: LaunchCommandOptions
  ): LaunchCommand {
    return buildLaunchCommand(info, options, {
      launcherName: this.launcherName,
      launcherVersion: this.launcherVersion
    })
  }

  async launch(
    info: InstalledVersionInfo,
    options: LaunchOptions
  ): Promise<{ child: ChildProcess; stop: () => void }> {
    const command = this.buildLaunchCommand(info, options)
    const child = spawn(options.javaPath, command.args, {
      cwd: command.cwd,
      windowsHide: false,
      stdio: ['ignore', 'pipe', 'pipe'],
      env: process.env
    })

    const pipe = (stream: NodeJS.ReadableStream | null, name: 'stdout' | 'stderr'): void => {
      if (!stream) return
      const reader = createInterface({ input: stream })
      reader.on('line', (line) => options.onLog?.(line, name))
    }

    pipe(child.stdout, 'stdout')
    pipe(child.stderr, 'stderr')

    const stop = (): void => {
      if (child.killed) return
      child.kill()
    }

    return { child, stop }
  }

  private async installAssets(
    version: MinecraftVersionJson,
    tracker: ProgressTracker,
    fetchImpl: typeof fetch,
    force: boolean,
    signal?: AbortSignal,
    source?: DownloadSource
  ): Promise<{ path: string; index: MinecraftAssetIndexJson }> {
    const descriptor = version.assetIndex!
    const indexPath = assetIndexPath(this.assetsDir, descriptor.id)
    let rawIndex: unknown | undefined
    let index: MinecraftAssetIndexJson | undefined

    if (!force) {
      try {
        rawIndex = await readJsonFile(indexPath)
        index = parseAssetIndexJson(rawIndex, indexPath)
      } catch {
        rawIndex = undefined
        index = undefined
      }
    }

    if (!index) {
      rawIndex = await this.fetchJson(descriptor.url, { fetchImpl, signal })
      index = parseAssetIndexJson(rawIndex, descriptor.url)
      await writeJsonAtomic(indexPath, rawIndex)
    }

    const objects = new Map<string, { hash: string; size: number }>()
    for (const object of Object.values(index.objects)) {
      const hash = normalizeAssetHash(object.hash)
      if (!objects.has(hash)) objects.set(hash, { hash, size: object.size })
    }

    const specs: DownloadSpec[] = [...objects.values()].map((object) => ({
      url: assetObjectUrl(object.hash),
      destination: assetObjectPath(this.assetsDir, object.hash),
      sha1: object.hash,
      size: object.size,
      label: `asset ${object.hash.slice(0, 8)}`
    }))

    if (specs.length > 0) {
      tracker.report('assets', 0, specs.length)
      await downloadFiles(specs, {
        fetchImpl,
        ...(signal === undefined ? {} : { signal }),
        force,
        userAgent: USER_AGENT,
        source,
        concurrency: 12,
        onFileSettled: (completed, total) => tracker.report('assets', completed, total)
      })
    } else {
      tracker.report('assets', 0, 0)
    }
    throwIfAborted(signal)

    if (descriptor.virtual === true || index.virtual === true) {
      for (const [name, object] of Object.entries(index.objects)) {
        await copyFileAtomic(
          assetObjectPath(this.assetsDir, object.hash),
          virtualAssetPath(this.assetsDir, descriptor.id, name)
        )
      }
    }

    if (descriptor.map_to_resources === true || index.map_to_resources === true) {
      const resourcesRoot = path.join(this.dataDir, 'resources')
      for (const [name, object] of Object.entries(index.objects)) {
        await copyFileAtomic(
          assetObjectPath(this.assetsDir, object.hash),
          resolveWithin(resourcesRoot, name, 'asset name')
        )
      }
    }

    return { path: indexPath, index }
  }

  private async extractNatives(
    nativesDir: string,
    archives: Array<{ file: string; excludes: string[] }>,
    signal?: AbortSignal
  ): Promise<void> {
    await removeDirectory(nativesDir)
    await ensureDirectory(nativesDir)

    for (const archive of archives) {
      throwIfAborted(signal)
      if (!(await pathExists(archive.file))) {
        throw new MinecraftEngineError(
          'FILESYSTEM',
          `Native archive is missing after download: ${archive.file}.`
        )
      }

      let zip: AdmZip
      try {
        zip = new AdmZip(archive.file)
      } catch (error) {
        throw new MinecraftEngineError(
          'FILESYSTEM',
          `Could not open native archive ${archive.file}: ${errorMessage(error)}.`,
          { cause: error }
        )
      }

      for (const entry of zip.getEntries()) {
        if (entry.isDirectory) continue
        const entryName = entry.entryName.replace(/\\/g, '/')
        if (archive.excludes.some((exclude) => entryName.startsWith(exclude))) continue
        if (entryName.includes('..')) continue

        let destination: string
        try {
          destination = resolveWithin(nativesDir, entryName, 'native entry')
        } catch {
          continue
        }

        await writeFileAtomic(destination, entry.getData())
      }
    }
  }

  private async readCachedVersionJson(
    cachePath: string,
    versionId: string
  ): Promise<MinecraftVersionJson | null> {
    try {
      const raw = await readJsonFile(cachePath)
      const parsed = parseVersionJson(raw, cachePath)
      return parsed.id === versionId ? parsed : null
    } catch {
      return null
    }
  }

  private async fetchJson(
    url: string,
    options: FetchOptions,
    mirrorCandidate?: string
  ): Promise<unknown> {
    if (!isSafeDownloadUrl(url)) {
      throw new MinecraftEngineError('NETWORK', `Invalid URL: ${url}.`)
    }

    const timeout = AbortSignal.timeout(NETWORK_TIMEOUT_MS)
    const signal = options.signal
      ? AbortSignal.any([options.signal, timeout])
      : timeout
    const fetchImpl = options.fetchImpl ?? globalThis.fetch
    const candidates = downloadCandidates(
      url,
      mirrorCandidate ?? null,
      options.source ?? 'auto'
    )

    let lastError: unknown = null

    for (const candidate of candidates) {
      try {
        const response = await fetchImpl(candidate, {
          signal,
          headers: {
            Accept: 'application/json',
            'User-Agent': USER_AGENT
          }
        })

        if (!response.ok) {
          lastError = new MinecraftEngineError(
            'NETWORK',
            `HTTP ${response.status} ${response.statusText} for ${candidate}.`
          )
          continue
        }

        return await response.json()
      } catch (error) {
        if (options.signal?.aborted) throw abortError(options.signal)
        lastError = error
      }
    }

    throw new MinecraftEngineError(
      'NETWORK',
      `Request failed for ${url}: ${errorMessage(lastError)}.`,
      { cause: lastError }
    )
  }

  private assertVersionId(versionId: string): void {
    if (!isValidVersionId(versionId)) {
      throw new MinecraftEngineError(
        'INVALID_ENTRY',
        `Unsafe Minecraft version id: ${JSON.stringify(versionId)}.`
      )
    }
  }
}

function entryClientJarPath(versionDir: string, versionId: string): string {
  return path.join(versionDir, `${versionId}.jar`)
}

// Re-export the public types needed by the main-process integration.
export type {
  DownloadProgress,
  InstallOptions,
  InstalledVersionInfo,
  LaunchCommandOptions,
  LaunchOptions,
  VersionEntryLike
} from './types'
