import type AdmZip from 'adm-zip'
import { AppError } from '../errors'
import { assertSafeArchivePath } from './archive-path'

const MANIFEST_FILE = 'manifest.json'
const DEFAULT_OVERRIDES = 'overrides'

export interface CurseForgeManifestFile {
  projectId: number
  fileId: number
}

export interface CurseForgeManifest {
  name: string
  version: string
  gameVersion: string
  loader: 'fabric' | 'neoforge' | 'forge'
  /** Normalised the same way the instance records loader versions. */
  loaderVersion: string
  /** Archive folder whose contents become overrides (no trailing slash). */
  overridesFolder: string
  files: CurseForgeManifestFile[]
}

type Json = Record<string, unknown>

/**
 * Reads `manifest.json` from a CurseForge modpack archive. Only the fields the
 * launcher needs are validated; unknown keys are ignored so newer manifests keep
 * working.
 */
export function readCurseForgeManifest(zip: AdmZip): CurseForgeManifest {
  const entry = zip.getEntry(MANIFEST_FILE)
  if (!entry) {
    throw new AppError('VALIDATION', 'This archive is not a CurseForge modpack (manifest.json missing).')
  }

  let raw: Json
  try {
    raw = JSON.parse(entry.getData().toString('utf8')) as Json
  } catch {
    throw new AppError('VALIDATION', 'The modpack manifest is not valid JSON.')
  }

  if (raw.manifestType !== 'minecraftModpack') {
    throw new AppError('VALIDATION', 'This archive is not a CurseForge Minecraft modpack.')
  }

  const minecraft = record(raw.minecraft, 'minecraft')
  const gameVersion = requiredString(minecraft.version, 'minecraft.version')
  const { loader, loaderVersion } = resolveLoader(minecraft.modLoaders, gameVersion)

  const rawFiles = Array.isArray(raw.files) ? raw.files : []
  const files: CurseForgeManifestFile[] = []
  for (const candidate of rawFiles) {
    if (typeof candidate !== 'object' || candidate === null) continue
    const file = candidate as Json
    // Optional files are skipped: the launcher installs a predictable base pack.
    if (file.required === false) continue
    const projectId = file.projectID
    const fileId = file.fileID
    if (
      typeof projectId !== 'number' ||
      !Number.isInteger(projectId) ||
      projectId <= 0 ||
      typeof fileId !== 'number' ||
      !Number.isInteger(fileId) ||
      fileId <= 0
    ) {
      continue
    }
    files.push({ projectId, fileId })
  }

  const overridesFolder = resolveOverridesFolder(raw.overrides)

  return {
    name:
      typeof raw.name === 'string' && raw.name.trim().length > 0 ? raw.name.trim() : 'Modpack',
    version:
      typeof raw.version === 'string' && raw.version.trim().length > 0
        ? raw.version.trim()
        : '1.0.0',
    gameVersion,
    loader,
    loaderVersion,
    overridesFolder,
    files
  }
}

function resolveOverridesFolder(value: unknown): string {
  if (typeof value !== 'string') return DEFAULT_OVERRIDES
  const trimmed = value.trim().replace(/^\/+|\/+$/g, '')
  if (trimmed.length === 0 || trimmed === '.') return DEFAULT_OVERRIDES
  // Reuse the archive guard so a manifest cannot point overrides outside the instance.
  return assertSafeArchivePath(trimmed)
}

function resolveLoader(
  loaders: unknown,
  gameVersion: string
): { loader: CurseForgeManifest['loader']; loaderVersion: string } {
  if (!Array.isArray(loaders) || loaders.length === 0) {
    throw new AppError('VALIDATION', 'The modpack does not specify a mod loader.')
  }

  const candidates = loaders.filter(
    (entry): entry is Json => typeof entry === 'object' && entry !== null
  )
  const primary = candidates.find((entry) => entry.primary === true) ?? candidates[0]
  const rawId = primary?.id
  if (typeof rawId !== 'string' || rawId.trim().length === 0) {
    throw new AppError('VALIDATION', 'The modpack does not specify a mod loader.')
  }

  const id = rawId.trim()
  const separator = id.indexOf('-')
  if (separator <= 0 || separator === id.length - 1) {
    throw new AppError('VALIDATION', 'The modpack loader id is not recognised.')
  }
  const loaderName = id.slice(0, separator).toLowerCase()
  const version = id.slice(separator + 1).trim()
  if (version.length === 0) {
    throw new AppError('VALIDATION', 'The modpack loader version is missing.')
  }

  if (loaderName === 'fabric') return { loader: 'fabric', loaderVersion: version }
  if (loaderName === 'neoforge') return { loader: 'neoforge', loaderVersion: version }
  if (loaderName === 'forge') {
    // CurseForge writes "forge-<build>"; the launcher records "<mc>-<build>".
    const normalised = version.startsWith(`${gameVersion}-`) ? version : `${gameVersion}-${version}`
    return { loader: 'forge', loaderVersion: normalised }
  }
  if (loaderName === 'quilt') {
    throw new AppError('VALIDATION', 'Quilt modpacks are not supported yet.')
  }

  throw new AppError('VALIDATION', 'The modpack uses an unsupported mod loader.')
}

function record(value: unknown, label: string): Json {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new AppError('VALIDATION', `The modpack manifest is missing "${label}".`)
  }
  return value as Json
}

function requiredString(value: unknown, label: string): string {
  if (typeof value !== 'string' || value.trim().length === 0) {
    throw new AppError('VALIDATION', `The modpack manifest is missing "${label}".`)
  }
  return value.trim()
}