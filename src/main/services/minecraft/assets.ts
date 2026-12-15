import path from 'node:path'
import type { MinecraftAssetIndexJson, MinecraftAssetObject } from './types'
import { MinecraftEngineError } from './errors'
import { resolveWithin, safeRelativePath } from './files'

export const ASSET_RESOURCES_BASE_URL = 'https://resources.download.minecraft.net/'

const ASSET_HASH_PATTERN = /^[a-f0-9]{40}$/i

export function normalizeAssetHash(hash: string): string {
  if (!ASSET_HASH_PATTERN.test(hash)) {
    throw new MinecraftEngineError(
      'INVALID_ASSET_INDEX',
      `Invalid asset SHA-1 hash: ${JSON.stringify(hash)}.`
    )
  }
  return hash.toLowerCase()
}

/** `assets/objects/<first two hash characters>/<hash>` */
export function assetObjectPath(assetsDir: string, hash: string): string {
  const normalized = normalizeAssetHash(hash)
  return path.join(assetsDir, 'objects', normalized.slice(0, 2), normalized)
}

export function assetObjectUrl(hash: string): string {
  const normalized = normalizeAssetHash(hash)
  return `${ASSET_RESOURCES_BASE_URL}${normalized.slice(0, 2)}/${normalized}`
}

export function assetIndexPath(assetsDir: string, indexId: string): string {
  return path.join(assetsDir, 'indexes', `${indexId}.json`)
}

export function virtualAssetPath(assetsDir: string, indexId: string, assetName: string): string {
  const root = path.join(assetsDir, 'virtual', indexId)
  return resolveWithin(root, safeRelativePath(assetName, 'asset name'), 'asset name')
}

/**
 * Validates and normalizes an assets index. Hash keys are lower-cased because
 * the resource CDN and object paths are lower-case by definition.
 */
export function parseAssetIndexJson(raw: unknown, source: string): MinecraftAssetIndexJson {
  if (!isRecord(raw) || !isRecord(raw.objects)) {
    fail(source, '"objects" must be an object keyed by asset name')
  }

  const objects: Record<string, MinecraftAssetObject> = {}
  for (const [name, rawObject] of Object.entries(raw.objects)) {
    if (name.length === 0) fail(source, 'asset names must not be empty')
    safeRelativePath(name, 'asset name')

    if (!isRecord(rawObject)) fail(source, `asset "${name}" must be an object`)
    const hash = rawObject.hash
    const size = rawObject.size
    if (typeof hash !== 'string' || !ASSET_HASH_PATTERN.test(hash)) {
      fail(source, `asset "${name}" has an invalid SHA-1 hash`)
    }
    if (typeof size !== 'number' || !Number.isSafeInteger(size) || size < 0) {
      fail(source, `asset "${name}" has an invalid size`)
    }

    objects[name] = { hash: hash.toLowerCase(), size }
  }

  if (raw.virtual !== undefined && typeof raw.virtual !== 'boolean') {
    fail(source, '"virtual" must be a boolean when present')
  }
  if (raw.map_to_resources !== undefined && typeof raw.map_to_resources !== 'boolean') {
    fail(source, '"map_to_resources" must be a boolean when present')
  }

  return {
    objects,
    ...(raw.virtual === undefined ? {} : { virtual: raw.virtual }),
    ...(raw.map_to_resources === undefined ? {} : { map_to_resources: raw.map_to_resources })
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function fail(source: string, reason: string): never {
  throw new MinecraftEngineError(
    'INVALID_ASSET_INDEX',
    `Invalid Minecraft asset index (${source}): ${reason}.`
  )
}
