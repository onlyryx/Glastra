import AdmZip from 'adm-zip'
import { readFile, stat } from 'node:fs/promises'
import path from 'node:path'
import type {
  LocalModpackInstallResult,
  LocalModpackKind,
  LocalModpackPreview,
  ModpackInstallProgress,
  ModpackStatus
} from '@shared/models'
import { AppError } from '../errors'
import { readCurseForgeManifest } from './curseforge-manifest'
import { readMrpackIndex } from './mrpack'
import type { ModpackTracker } from './modpack-tracker'
import type { ModrinthService } from './modrinth'
import type { CurseForgeService } from './curseforge'

const MAX_LOCAL_PACK_BYTES = 2 * 1024 * 1024 * 1024

/**
 * Inspection and installation of `.mrpack` / CurseForge archives chosen from
 * disk. The heavy lifting reuses the same pipelines as the catalog installs.
 */
export class LocalModpackService {
  constructor(
    private readonly modrinth: ModrinthService,
    private readonly curseforge: CurseForgeService
  ) {}

  async inspect(filePath: string): Promise<LocalModpackPreview> {
    const { archivePath, zip, kind } = await this.readArchive(filePath)
    const size = (await stat(archivePath)).size
    if (kind === 'mrpack') {
      const index = readMrpackIndex(zip)
      return {
        path: archivePath,
        kind,
        name: index.name,
        version: index.versionId,
        summary: index.summary || null,
        gameVersion: index.gameVersion,
        loader: index.loader,
        loaderVersion: index.loaderVersion,
        fileCount: index.files.length,
        fileSize: size,
        needsNetwork: index.files.length > 0
      }
    }

    const manifest = readCurseForgeManifest(zip)
    return {
      path: archivePath,
      kind,
      name: manifest.name,
      version: manifest.version,
      summary: null,
      gameVersion: manifest.gameVersion,
      loader: manifest.loader,
      loaderVersion: manifest.loaderVersion,
      fileCount: manifest.files.length,
      fileSize: size,
      needsNetwork: manifest.files.length > 0
    }
  }

  async install(
    filePath: string,
    name?: string,
    onProgress?: (progress: ModpackInstallProgress) => void,
    signal?: AbortSignal
  ): Promise<LocalModpackInstallResult> {
    const { archivePath, kind } = await this.readArchive(filePath)
    const result =
      kind === 'mrpack'
        ? await this.modrinth.installLocalMrpack(archivePath, name, onProgress, signal)
        : await this.curseforge.installLocalModpack(archivePath, name, onProgress, signal)
    return { ...result, kind }
  }

  private async readArchive(
    filePath: string
  ): Promise<{ archivePath: string; zip: AdmZip; kind: LocalModpackKind }> {
    if (!path.isAbsolute(filePath)) {
      throw new AppError('VALIDATION', 'Choose a modpack file from disk.')
    }
    const archivePath = path.resolve(filePath)
    const info = await stat(archivePath).catch(() => null)
    if (!info || !info.isFile()) {
      throw new AppError('VALIDATION', 'That modpack file does not exist.')
    }
    if (info.size > MAX_LOCAL_PACK_BYTES) {
      throw new AppError('VALIDATION', 'That modpack file is too large.')
    }

    let zip: AdmZip
    try {
      zip = new AdmZip(await readFile(archivePath))
    } catch {
      throw new AppError('VALIDATION', 'That file is not a readable zip archive.')
    }

    if (zip.getEntry('glastra-instance.json')) {
      throw new AppError(
        'VALIDATION',
        'This is a Glastra instance archive. Use “Import instance” instead.'
      )
    }
    if (zip.getEntry('modrinth.index.json')) return { archivePath, zip, kind: 'mrpack' }
    if (zip.getEntry('manifest.json')) {
      // Only classify as CurseForge if the manifest parser accepts it, so a
      // random zip with a manifest.json still gets a clear error below.
      try {
        readCurseForgeManifest(zip)
        return { archivePath, zip, kind: 'curseforge' }
      } catch {
        // fall through
      }
    }
    throw new AppError(
      'VALIDATION',
      'This file is not a supported modpack (.mrpack or CurseForge zip).'
    )
  }
}

/** Local packs cannot check for updates; expose their recorded metadata. */
export function localModpackStatus(tracker: ModpackTracker): ModpackStatus {
  return {
    tracked: true,
    source: 'local',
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
