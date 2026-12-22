import { mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { z } from 'zod'
import { logger } from './logger'

const TRACKER_FILE = '.glastra-modpack.json'

const trackerSchema = z.object({
  schemaVersion: z.literal(1),
  /** Catalog the pack came from; older trackers default to Modrinth. */
  source: z.enum(['modrinth', 'curseforge', 'local']).default('modrinth'),
  projectId: z.string().min(1).max(128),
  projectTitle: z.string().min(1).max(256),
  versionId: z.string().min(1).max(128),
  versionNumber: z.string().min(1).max(128),
  /** Publish date of the installed version (ISO); guards against downgrades. */
  versionDate: z.string().max(64).optional(),
  gameVersion: z.string().min(1).max(64),
  loader: z.enum(['fabric', 'neoforge', 'forge']),
  loaderVersion: z.string().min(1).max(64),
  installedAt: z.number(),
  /** Files the pack installed, used to remove files that a later version drops. */
  files: z
    .array(
      z.object({
        path: z.string().min(1).max(512),
        // CurseForge files can lack a SHA-1; an empty value means "unknown".
        sha1: z.string().max(64)
      })
    )
    .max(5000)
})

export type ModpackTracker = z.infer<typeof trackerSchema>

/**
 * Persists which Modrinth modpack produced an instance. The file lives inside
 * the instance directory so exports, imports and duplicates keep the link.
 */
export class ModpackTrackerService {
  async read(instanceDirectory: string): Promise<ModpackTracker | null> {
    try {
      const raw = JSON.parse(await readFile(path.join(instanceDirectory, TRACKER_FILE), 'utf8'))
      const parsed = trackerSchema.safeParse(raw)
      return parsed.success ? parsed.data : null
    } catch {
      return null
    }
  }

  async write(instanceDirectory: string, tracker: ModpackTracker): Promise<void> {
    await mkdir(instanceDirectory, { recursive: true })
    await writeFile(
      path.join(instanceDirectory, TRACKER_FILE),
      `${JSON.stringify(tracker, null, 2)}\n`,
      'utf8'
    )
  }

  async clear(instanceDirectory: string): Promise<void> {
    await rm(path.join(instanceDirectory, TRACKER_FILE), { force: true }).catch((error) => {
      logger.warn('Could not clear the modpack tracker', { error })
    })
  }
}
