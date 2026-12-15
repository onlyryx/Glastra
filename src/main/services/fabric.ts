import path from 'node:path'
import type { FabricLoaderVersion, VersionEntry } from '@shared/models'
import { AppError } from '../errors'
import { ensureDirectory, writeJsonAtomic } from './minecraft/files'
import { mavenPath, parseMavenCoordinate } from './minecraft/maven'
import type { MinecraftLibrary, MinecraftVersionJson } from './minecraft/types'
import { parseVersionJson } from './minecraft/version-json'

const FABRIC_META = 'https://meta.fabricmc.net/v2/versions/loader'
const FABRIC_MAVEN = 'https://maven.fabricmc.net/'
const LOADER_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._+-]*$/

interface FabricLoaderResponse {
  loader?: { version?: unknown; stable?: unknown }
}

interface FabricProfile {
  id?: unknown
  inheritsFrom?: unknown
  mainClass?: unknown
  arguments?: { game?: unknown; jvm?: unknown }
  libraries?: unknown
}

interface FabricLibrary extends MinecraftLibrary {
  url?: string
  sha1?: string
  size?: number
}

export class FabricService {
  private readonly loaderCache = new Map<string, { at: number; versions: FabricLoaderVersion[] }>()

  constructor(
    private readonly gameDirectory: () => string,
    private readonly fetchImpl: typeof fetch = fetch
  ) {}

  async loaderVersions(gameVersion: string): Promise<FabricLoaderVersion[]> {
    const cached = this.loaderCache.get(gameVersion)
    if (cached && Date.now() - cached.at < 30 * 60 * 1000) return cached.versions

    const response = await this.fetchImpl(
      `${FABRIC_META}/${encodeURIComponent(gameVersion)}`,
      { signal: AbortSignal.timeout(20_000) }
    )
    if (!response.ok) {
      throw new AppError('NETWORK', `Fabric meta returned HTTP ${response.status}.`)
    }
    const raw: unknown = await response.json()
    if (!Array.isArray(raw)) throw new AppError('NETWORK', 'Invalid Fabric loader response.')

    const versions = raw
      .map((entry) => entry as FabricLoaderResponse)
      .filter(
        (entry) =>
          typeof entry.loader?.version === 'string' && entry.loader.version.length <= 64
      )
      .map((entry) => ({
        version: entry.loader!.version as string,
        stable: entry.loader?.stable === true
      }))

    if (versions.length === 0) {
      throw new AppError('NOT_FOUND', `Fabric has no loader for Minecraft ${gameVersion}.`)
    }

    this.loaderCache.set(gameVersion, { at: Date.now(), versions })
    return versions
  }

  /**
   * Downloads the Fabric loader profile and merges it with the vanilla version
   * so the existing installer/launcher can handle it as one self-contained
   * version. The merged JSON is written to versions/<fabricId>/.
   */
  async prepare(
    baseEntry: VersionEntry,
    gameVersion: string,
    loaderVersion: string
  ): Promise<VersionEntry> {
    if (!LOADER_PATTERN.test(loaderVersion)) {
      throw new AppError('VALIDATION', 'Invalid Fabric loader version.')
    }

    const base = await this.fetchJson(baseEntry.url, `Minecraft ${gameVersion}`)
    const baseJson = parseVersionJson(base, baseEntry.url)
    if (baseJson.id !== gameVersion) {
      throw new AppError('VALIDATION', 'The selected base version does not match.')
    }

    const profileRaw = await this.fetchJson(
      `${FABRIC_META}/${encodeURIComponent(gameVersion)}/${encodeURIComponent(loaderVersion)}/profile/json`,
      `Fabric ${loaderVersion}`
    )
    const profile = profileRaw as FabricProfile
    const profileId =
      typeof profile.id === 'string' && /^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(profile.id)
        ? profile.id
        : `fabric-loader-${loaderVersion}-${gameVersion}`

    if (typeof profile.mainClass !== 'string' || !profile.mainClass.trim()) {
      throw new AppError('VALIDATION', 'Fabric profile has no main class.')
    }
    if (
      typeof profile.inheritsFrom === 'string' &&
      profile.inheritsFrom !== gameVersion
    ) {
      throw new AppError('VALIDATION', 'Fabric profile targets a different Minecraft version.')
    }

    const fabricLibraries = this.normaliseLibraries(profile.libraries)
    const libraries = new Map<string, MinecraftLibrary>()
    for (const library of baseJson.libraries ?? []) {
      libraries.set(libraryKey(library.name), library)
    }
    for (const library of fabricLibraries) {
      libraries.set(libraryKey(library.name), library)
    }

    const profileGameArgs = this.stringArray(profile.arguments?.game)
    const profileJvmArgs = this.stringArray(profile.arguments?.jvm)
    const merged: MinecraftVersionJson = {
      ...baseJson,
      id: profileId,
      type: baseJson.type,
      mainClass: profile.mainClass.trim(),
      libraries: [...libraries.values()],
      arguments: {
        game: [...(baseJson.arguments?.game ?? []), ...profileGameArgs],
        jvm: [...(baseJson.arguments?.jvm ?? []), ...profileJvmArgs]
      }
    }
    delete (merged as { inheritsFrom?: string }).inheritsFrom

    const versionDirectory = path.join(this.gameDirectory(), 'versions', profileId)
    await ensureDirectory(versionDirectory)
    await writeJsonAtomic(path.join(versionDirectory, `${profileId}.json`), merged)

    return {
      id: profileId,
      type: baseEntry.type,
      url: baseEntry.url,
      releaseTime: baseEntry.releaseTime,
      ...(baseEntry.time === undefined ? {} : { time: baseEntry.time })
    }
  }

  private normaliseLibraries(raw: unknown): MinecraftLibrary[] {
    if (!Array.isArray(raw)) return []

    return raw.map((entry) => {
      const library = entry as FabricLibrary
      if (!library || typeof library.name !== 'string') {
        throw new AppError('VALIDATION', 'Fabric profile contains an invalid library.')
      }
      if (library.downloads?.artifact) return library

      const coordinate = parseMavenCoordinate(library.name)
      const base =
        typeof library.url === 'string' && /^https:\/\//.test(library.url)
          ? library.url
          : FABRIC_MAVEN
      const mavenRelative = mavenPath(coordinate)
      const url = new URL(mavenRelative, base.endsWith('/') ? base : `${base}/`).toString()

      return {
        ...library,
        downloads: {
          artifact: {
            url,
            path: mavenRelative,
            ...(typeof library.sha1 === 'string' ? { sha1: library.sha1 } : {}),
            ...(typeof library.size === 'number' ? { size: library.size } : {})
          }
        }
      }
    })
  }

  private stringArray(value: unknown): string[] {
    if (!Array.isArray(value)) return []
    return value.filter((entry): entry is string => typeof entry === 'string')
  }

  private async fetchJson(url: string, label: string): Promise<unknown> {
    if (!/^https:\/\//.test(url)) {
      throw new AppError('VALIDATION', `${label} has an invalid URL.`)
    }

    try {
      const response = await this.fetchImpl(url, { signal: AbortSignal.timeout(20_000) })
      if (!response.ok) {
        throw new AppError('NETWORK', `${label} returned HTTP ${response.status}.`)
      }
      return (await response.json()) as unknown
    } catch (error) {
      if (error instanceof AppError) throw error
      throw new AppError('NETWORK', `Could not fetch ${label}: ${errorMessage(error)}`)
    }
  }
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

function libraryKey(name: string): string {
  try {
    const coordinate = parseMavenCoordinate(name)
    return `${coordinate.group}:${coordinate.artifact}:${coordinate.classifier ?? ''}`
  } catch {
    return name
  }
}
