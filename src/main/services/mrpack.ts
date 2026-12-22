import type AdmZip from 'adm-zip'
import { mkdir, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { AppError } from '../errors'
import { assertSafeArchivePath } from './archive-path'

const MRPACK_INDEX = 'modrinth.index.json'
const OVERRIDE_PREFIXES = ['overrides/', 'client-overrides/'] as const

export interface MrpackFile {
  path: string
  url: string
  sha1: string
  sha512: string | null
  size: number | null
}

export interface MrpackIndex {
  name: string
  summary: string
  versionId: string | null
  gameVersion: string
  loader: 'fabric' | 'neoforge' | 'forge'
  loaderVersion: string
  files: MrpackFile[]
}

type Json = Record<string, unknown>

/**
 * Parses `modrinth.index.json` from a `.mrpack` archive. Only the fields the
 * launcher needs are validated; unknown keys are ignored by design so newer
 * Modrinth pack formats keep working.
 */
export function readMrpackIndex(zip: AdmZip): MrpackIndex {
  const entry = zip.getEntry(MRPACK_INDEX)
  if (!entry) {
    throw new AppError('VALIDATION', 'This archive is not a Modrinth modpack (.mrpack).')
  }

  let raw: Json
  try {
    raw = JSON.parse(entry.getData().toString('utf8')) as Json
  } catch {
    throw new AppError('VALIDATION', 'The modpack index is not valid JSON.')
  }

  if (raw.formatVersion !== undefined && raw.formatVersion !== 1) {
    throw new AppError('VALIDATION', 'This modpack format version is not supported.')
  }

  const dependencies = record(raw.dependencies, 'dependencies')
  const gameVersion = requiredString(dependencies.minecraft, 'dependencies.minecraft')
  const { loader, loaderVersion } = resolveLoader(dependencies)

  const files = Array.isArray(raw.files) ? raw.files : []
  const parsedFiles: MrpackFile[] = []

  for (const [index, candidate] of files.entries()) {
    const file = record(candidate, `files[${index}]`)
    const env = file.env === undefined ? null : record(file.env, `files[${index}].env`)
    if (env && env.client === 'unsupported') continue

    const relativePath = assertSafeArchivePath(
      requiredString(file.path, `files[${index}].path`)
    )
    const hashes = record(file.hashes, `files[${index}].hashes`)
    const sha1 = requiredString(hashes.sha1, `files[${index}].hashes.sha1`)
    const downloads = Array.isArray(file.downloads) ? file.downloads : []
    const url = downloads.find((value): value is string => typeof value === 'string')
    if (!url || !url.startsWith('https://')) {
      throw new AppError('VALIDATION', 'The modpack contains an invalid download URL.')
    }

    parsedFiles.push({
      path: relativePath,
      url,
      sha1,
      sha512: typeof hashes.sha512 === 'string' ? hashes.sha512 : null,
      size: typeof file.fileSize === 'number' ? file.fileSize : null
    })
  }

  return {
    name: typeof raw.name === 'string' && raw.name.trim() ? raw.name.trim() : 'Modpack',
    summary: typeof raw.summary === 'string' ? raw.summary : '',
    versionId: typeof raw.versionId === 'string' && raw.versionId.trim() ? raw.versionId.trim() : null,
    gameVersion,
    loader,
    loaderVersion,
    files: parsedFiles
  }
}

/** Extracts `overrides/` and `client-overrides/` into the instance directory. */
export async function extractMrpackOverrides(zip: AdmZip, directory: string): Promise<number> {
  return extractArchiveOverrides(zip, [...OVERRIDE_PREFIXES], directory)
}

/**
 * Extracts files under the supplied folder prefixes into the instance
 * directory. Shared by Modrinth packs (`overrides/`, `client-overrides/`) and
 * CurseForge packs (the manifest's `overrides` folder).
 */
export async function extractArchiveOverrides(
  zip: AdmZip,
  prefixes: readonly string[],
  directory: string
): Promise<number> {
  let written = 0

  for (const entry of zip.getEntries()) {
    if (entry.isDirectory) continue
    const prefix = prefixes.find((candidate) => entry.entryName.startsWith(candidate))
    if (!prefix) continue

    const relative = assertSafeArchivePath(entry.entryName.slice(prefix.length))
    if (relative.length === 0) continue

    const destination = path.resolve(directory, relative)
    if (destination !== directory && !destination.startsWith(`${directory}${path.sep}`)) {
      throw new AppError('VALIDATION', 'The modpack contains an unsafe override path.')
    }

    await mkdir(path.dirname(destination), { recursive: true })
    await writeFile(destination, entry.getData())
    written += 1
  }

  return written
}

function resolveLoader(dependencies: Json): {
  loader: MrpackIndex['loader']
  loaderVersion: string
} {
  const fabric = dependencies['fabric-loader']
  if (fabric !== undefined) {
    return { loader: 'fabric', loaderVersion: requiredString(fabric, 'dependencies.fabric-loader') }
  }

  const neoforge = dependencies.neoforge
  if (neoforge !== undefined) {
    return { loader: 'neoforge', loaderVersion: requiredString(neoforge, 'dependencies.neoforge') }
  }

  const forge = dependencies.forge
  if (forge !== undefined) {
    // Modrinth records the Forge build as "<mc>-<build>"; older packs use the
    // full "<mc>-<forge>" string. Keep whichever the installer expects later.
    return { loader: 'forge', loaderVersion: requiredString(forge, 'dependencies.forge') }
  }

  if (dependencies['quilt-loader'] !== undefined) {
    throw new AppError('VALIDATION', 'Quilt modpacks are not supported yet.')
  }

  throw new AppError('VALIDATION', 'The modpack does not declare a supported mod loader.')
}

function record(value: unknown, label: string): Json {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new AppError('VALIDATION', `The modpack index is missing "${label}".`)
  }
  return value as Json
}

function requiredString(value: unknown, label: string): string {
  if (typeof value !== 'string' || value.trim().length === 0) {
    throw new AppError('VALIDATION', `The modpack index is missing "${label}".`)
  }
  return value.trim()
}
