import { spawn } from 'node:child_process'
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import path from 'node:path'
import type { VersionEntry } from '@shared/models'
import type { MinecraftLibrary, MinecraftVersionJson } from './minecraft/types'
import { downloadFiles } from './minecraft/download'
import { writeJsonAtomic } from './minecraft/files'
import { parseMavenCoordinate } from './minecraft/maven'
import { AppError } from '../errors'

const MAVEN = 'https://maven.neoforged.net'
const INSTALLER_TIMEOUT_MS = 10 * 60 * 1000
const USER_AGENT = 'Glastra/0.9.0 (Minecraft launcher)'

export class NeoForgeService {
  private readonly cache = new Map<string, { at: number; versions: string[] }>()

  constructor(
    private readonly gameDirectory: () => string,
    private readonly cacheDirectory: string,
    private readonly fetchImpl: typeof fetch = fetch
  ) {}

  async loaderVersions(gameVersion: string): Promise<string[]> {
    const cached = this.cache.get(gameVersion)
    if (cached && Date.now() - cached.at < 30 * 60 * 1000) return cached.versions

    const response = await this.fetchImpl(
      `${MAVEN}/api/maven/versions/releases/net/neoforged/neoforge`,
      { headers: { Accept: 'application/json', 'User-Agent': USER_AGENT } }
    )
    if (!response.ok) throw new AppError('NETWORK', 'Could not load NeoForge versions.')
    const raw = (await response.json()) as { versions?: unknown }
    if (!Array.isArray(raw.versions)) throw new AppError('NETWORK', 'Invalid NeoForge version list.')

    const prefix = neoPrefix(gameVersion)
    if (!prefix) return []
    const versions = raw.versions
      .filter((entry): entry is string => typeof entry === 'string')
      .filter((entry) => entry.startsWith(prefix) && !entry.includes('-'))
      .sort(compareVersionsDescending)

    this.cache.set(gameVersion, { at: Date.now(), versions })
    return versions
  }

  async latest(gameVersion: string): Promise<string> {
    const versions = await this.loaderVersions(gameVersion)
    if (versions.length === 0) {
      throw new AppError('NOT_FOUND', `NeoForge has no build for Minecraft ${gameVersion}.`)
    }
    return versions[0]!
  }

  async install(
    baseEntry: VersionEntry,
    gameVersion: string,
    requestedVersion: string,
    javaPath: string
  ): Promise<VersionEntry> {
    const version =
      !requestedVersion || requestedVersion === 'latest'
        ? await this.latest(gameVersion)
        : requestedVersion

    const directory = this.gameDirectory()
    const baseJsonPath = path.join(directory, 'versions', gameVersion, `${gameVersion}.json`)
    const baseJarPath = path.join(directory, 'versions', gameVersion, `${gameVersion}.jar`)
    try {
      await readFile(baseJsonPath)
      await readFile(baseJarPath)
    } catch {
      throw new AppError('VALIDATION', 'Install the base Minecraft version before NeoForge.')
    }

    const neoId = `neoforge-${version}`
    const generatedPath = path.join(directory, 'versions', neoId, `${neoId}.json`)
    const universalPath = path.join(
      directory,
      'libraries',
      'net',
      'neoforged',
      'neoforge',
      version,
      `neoforge-${version}-universal.jar`
    )
    const patchedPath = path.join(
      directory,
      'libraries',
      'net',
      'neoforged',
      'minecraft-client-patched',
      version,
      `minecraft-client-patched-${version}.jar`
    )

    // The installer is expensive and only needs to run once per game directory.
    if ((await this.exists(universalPath)) && (await this.exists(patchedPath))) {
      try {
        const existing = JSON.parse(await readFile(generatedPath, 'utf8')) as MinecraftVersionJson
        if (existing.downloads?.client && existing.assetIndex) {
          return {
            id: neoId,
            type: baseEntry.type,
            url: baseEntry.url,
            releaseTime: baseEntry.releaseTime,
            ...(baseEntry.time === undefined ? {} : { time: baseEntry.time })
          }
        }
        const base = JSON.parse(await readFile(baseJsonPath, 'utf8')) as MinecraftVersionJson
        await writeJsonAtomic(generatedPath, mergeProfile(base, existing))
        return {
          id: neoId,
          type: baseEntry.type,
          url: baseEntry.url,
          releaseTime: baseEntry.releaseTime,
          ...(baseEntry.time === undefined ? {} : { time: baseEntry.time })
        }
      } catch {
        // Fall through to a fresh installer run.
      }
    }

    const installerPath = path.join(this.cacheDirectory, `neoforge-${version}-installer.jar`)
    await mkdir(this.cacheDirectory, { recursive: true })

    try {
      await readFile(installerPath)
    } catch {
      await downloadFiles(
        [
          {
            url: `${MAVEN}/releases/net/neoforged/neoforge/${version}/neoforge-${version}-installer.jar`,
            destination: installerPath,
            label: `NeoForge ${version} installer`
          }
        ],
        { fetchImpl: this.fetchImpl, userAgent: USER_AGENT }
      )
    }

    await ensureLauncherProfiles(directory)
    const temporary = path.join(this.cacheDirectory, `tmp-${Date.now()}`)
    await mkdir(temporary, { recursive: true })

    try {
      const output = await runInstaller(
        javaPath,
        installerPath,
        directory,
        temporary
      )

      let generated: MinecraftVersionJson
      try {
        generated = JSON.parse(await readFile(generatedPath, 'utf8')) as MinecraftVersionJson
      } catch {
        throw new AppError(
          'FS',
          `NeoForge installer did not create ${neoId}.json.\n${output.slice(-1000)}`
        )
      }
      const inheritedFrom = (generated as { inheritsFrom?: unknown }).inheritsFrom
      if (inheritedFrom !== gameVersion) {
        throw new AppError('VALIDATION', 'NeoForge profile targets a different Minecraft version.')
      }

      const base = JSON.parse(await readFile(baseJsonPath, 'utf8')) as MinecraftVersionJson
      const merged = mergeProfile(base, generated)
      await writeJsonAtomic(generatedPath, merged)

      return {
        id: neoId,
        type: baseEntry.type,
        url: baseEntry.url,
        releaseTime: baseEntry.releaseTime,
        ...(baseEntry.time === undefined ? {} : { time: baseEntry.time })
      }
    } finally {
      await rm(temporary, { recursive: true, force: true })
    }
  }

  private async exists(file: string): Promise<boolean> {
    try {
      await readFile(file)
      return true
    } catch {
      return false
    }
  }
}

function neoPrefix(gameVersion: string): string | null {
  const release = /^(\d+)\.(\d+)(?:\.(\d+))?/.exec(gameVersion)
  if (!release) return null
  if (release[1] === '1') return `${release[2]}.${release[3] ?? '0'}.`
  return `${release[1]}.${release[2]}.`
}

function compareVersionsDescending(a: string, b: string): number {
  return b.localeCompare(a, undefined, { numeric: true })
}

function mergeProfile(
  base: MinecraftVersionJson,
  profile: MinecraftVersionJson
): MinecraftVersionJson {
  const libraries = new Map<string, MinecraftLibrary>()
  for (const library of base.libraries ?? []) libraries.set(libraryKey(library.name), library)
  for (const library of profile.libraries ?? []) libraries.set(libraryKey(library.name), library)

  return {
    ...base,
    id: profile.id,
    type: profile.type || base.type,
    mainClass: profile.mainClass,
    libraries: [...libraries.values()],
    arguments: {
      game: [...(base.arguments?.game ?? []), ...(profile.arguments?.game ?? [])],
      jvm: [...(base.arguments?.jvm ?? []), ...(profile.arguments?.jvm ?? [])]
    }
  }
}

function libraryKey(name: string): string {
  try {
    const coordinate = parseMavenCoordinate(name)
    return `${coordinate.group}:${coordinate.artifact}:${coordinate.classifier ?? ''}`
  } catch {
    return name
  }
}

async function ensureLauncherProfiles(directory: string): Promise<void> {
  const file = path.join(directory, 'launcher_profiles.json')
  try {
    await readFile(file)
    return
  } catch {
    await writeFile(
      file,
      `${JSON.stringify({ profiles: {}, settings: {}, version: 3 }, null, 2)}\n`,
      'utf8'
    )
  }
}

function runInstaller(
  javaPath: string,
  installerPath: string,
  directory: string,
  temporary: string
): Promise<string> {
  return new Promise((resolve, reject) => {
    const child = spawn(
      javaPath,
      [`-Djava.io.tmpdir=${temporary}`, '-jar', installerPath, '--installClient', directory],
      { cwd: temporary, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] }
    )
    let output = ''
    const timer = setTimeout(() => {
      child.kill()
      reject(new AppError('NETWORK', 'NeoForge installer timed out.'))
    }, INSTALLER_TIMEOUT_MS)

    child.stdout.on('data', (chunk: Buffer) => {
      output = (output + chunk.toString()).slice(-4000)
    })
    child.stderr.on('data', (chunk: Buffer) => {
      output = (output + chunk.toString()).slice(-4000)
    })
    child.once('error', (error) => {
      clearTimeout(timer)
      reject(new AppError('FS', `Could not run NeoForge installer: ${error.message}`))
    })
    child.once('exit', (code) => {
      clearTimeout(timer)
      if (code === 0) resolve(output)
      else reject(new AppError('FS', `NeoForge installer exited with ${code ?? 'unknown'}.\n${output.slice(-1000)}`))
    })
  })
}
