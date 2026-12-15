import { z } from 'zod'
import type { VersionEntry, VersionManifest } from '@shared/models'
import { AppError } from '../../errors'

function isAbsoluteHttpUrl(value: string): boolean {
  try {
    const url = new URL(value)
    return url.protocol === 'https:' || url.protocol === 'http:'
  } catch {
    return false
  }
}

const versionEntrySchema = z.object({
  id: z.string().min(1),
  type: z.string().min(1),
  url: z.string().refine(isAbsoluteHttpUrl, 'Expected an absolute URL'),
  releaseTime: z.string().min(1),
  time: z.string().min(1).optional()
})

const rawManifestSchema = z.object({
  latest: z
    .object({
      release: z.string().min(1).optional(),
      snapshot: z.string().min(1).optional()
    })
    .optional(),
  versions: z.array(z.unknown())
})

/**
 * Converts the Mojang version manifest into Glastra's internal, strictly typed shape.
 * Individual malformed entries are skipped rather than invalidating the whole manifest.
 */
export function normalizeManifest(raw: unknown, fetchedAt: number, stale: boolean): VersionManifest {
  const manifest = rawManifestSchema.safeParse(raw)

  if (!manifest.success) {
    throw new AppError('VALIDATION', 'The version manifest has an unexpected shape.')
  }

  const versions: VersionEntry[] = []
  const seen = new Set<string>()

  for (const candidate of manifest.data.versions) {
    const parsed = versionEntrySchema.safeParse(candidate)

    if (!parsed.success || seen.has(parsed.data.id)) continue

    seen.add(parsed.data.id)
    versions.push({
      id: parsed.data.id,
      type: parsed.data.type,
      url: parsed.data.url,
      releaseTime: parsed.data.releaseTime,
      ...(parsed.data.time ? { time: parsed.data.time } : {})
    })
  }

  if (versions.length === 0) {
    throw new AppError('VALIDATION', 'The version manifest contains no usable versions.')
  }

  const firstRelease = versions.find((version) => version.type === 'release')
  const firstSnapshot = versions.find((version) => version.type === 'snapshot')

  return {
    latest: {
      release: manifest.data.latest?.release ?? firstRelease?.id ?? versions[0]!.id,
      snapshot: manifest.data.latest?.snapshot ?? firstSnapshot?.id ?? versions[0]!.id
    },
    versions,
    fetchedAt,
    stale
  }
}
