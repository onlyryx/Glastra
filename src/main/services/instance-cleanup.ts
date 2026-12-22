import { opendir, rm, stat } from 'node:fs/promises'
import path from 'node:path'
import {
  CLEANUP_KINDS,
  type CleanupKind,
  type CleanupPreview,
  type CleanupResult,
  type CleanupTarget
} from '@shared/models'
import type { InstanceService } from './instances'
import type { InstanceContentService } from './instance-content'
import type { SaveBackupService } from './save-backups'
import { logger } from './logger'

/** Backups kept per instance; older ones are offered for cleanup. */
export const KEEP_BACKUPS = 3
const SAMPLE_LIMIT = 5

async function listFiles(
  directory: string
): Promise<Array<{ name: string; bytes: number }>> {
  const files: Array<{ name: string; bytes: number }> = []
  let handle
  try {
    handle = await opendir(directory)
  } catch {
    return files
  }

  try {
    for await (const entry of handle) {
      if (!entry.isFile()) continue
      const info = await stat(path.join(directory, entry.name)).catch(() => null)
      if (info) files.push({ name: entry.name, bytes: info.size })
    }
  } catch (error) {
    logger.warn('Could not list cleanup candidates', { error })
  }

  return files
}

function toTarget(
  kind: CleanupKind,
  files: Array<{ name: string; bytes: number }>
): CleanupTarget {
  return {
    kind,
    files: files.length,
    bytes: files.reduce((sum, file) => sum + file.bytes, 0),
    samples: files.slice(0, SAMPLE_LIMIT).map((file) => file.name)
  }
}

/**
 * Builds safe cleanup proposals for one instance and executes them on demand.
 * Logs are instance-local files, backups are the launcher's own archives, and
 * disabled packs are resource packs that options.txt does not currently use.
 */
export class InstanceCleanupService {
  constructor(
    private readonly instances: InstanceService,
    private readonly content: InstanceContentService,
    private readonly backups: SaveBackupService
  ) {}

  async preview(instanceId: string): Promise<CleanupPreview> {
    const targets: CleanupTarget[] = []
    const directory = this.instances.getDirectory(instanceId)

    const logFiles = await listFiles(path.join(directory, 'logs'))
    targets.push(toTarget('logs', logFiles))

    // Automatic backups are governed by their own per-world retention policy;
    // this user-triggered cleanup only trims older manual snapshots.
    const backups = (await this.backups.listBackups(instanceId)).filter((backup) => !backup.auto)
    targets.push(
      toTarget(
        'backups',
        backups.slice(KEEP_BACKUPS).map((backup) => ({
          name: backup.fileName,
          bytes: backup.size
        }))
      )
    )

    const content = await this.content.getContent(instanceId)
    const disabledPacks = content.resourcePacks.filter((pack) => !pack.enabled)
    const packFiles: Array<{ name: string; bytes: number }> = []
    for (const pack of disabledPacks) {
      const info = await stat(path.join(directory, 'resourcepacks', pack.fileName)).catch(() => null)
      if (info) packFiles.push({ name: pack.fileName, bytes: info.size })
    }
    targets.push(toTarget('disabled-packs', packFiles))

    return {
      targets,
      totalBytes: targets.reduce((sum, target) => sum + target.bytes, 0)
    }
  }

  async execute(instanceId: string, kinds: CleanupKind[]): Promise<CleanupResult> {
    const directory = this.instances.getDirectory(instanceId)
    const requested = new Set(kinds)
    const preview = await this.preview(instanceId)
    const result: CleanupResult = { removedFiles: 0, freedBytes: 0, failures: 0 }

    for (const target of preview.targets) {
      if (!requested.has(target.kind)) continue

      if (target.kind === 'logs') {
        const logFiles = await listFiles(path.join(directory, 'logs'))
        for (const file of logFiles) {
          const removed = await rm(path.join(directory, 'logs', file.name), {
            force: true
          }).then(
            () => true,
            () => false
          )
          if (removed) {
            result.removedFiles += 1
            result.freedBytes += file.bytes
          } else {
            result.failures += 1
          }
        }
        continue
      }

      if (target.kind === 'backups') {
        const backups = (await this.backups.listBackups(instanceId)).filter((backup) => !backup.auto)
        for (const backup of backups.slice(KEEP_BACKUPS)) {
          const removed = await this.backups.removeBackup(instanceId, backup.fileName).then(
            () => true,
            () => false
          )
          if (removed) {
            result.removedFiles += 1
            result.freedBytes += backup.size
          } else {
            result.failures += 1
          }
        }
        continue
      }

      // disabled packs: recompute the disabled list so a pack enabled in the
      // meantime is never deleted.
      const content = await this.content.getContent(instanceId)
      for (const pack of content.resourcePacks.filter((entry) => !entry.enabled)) {
        const filePath = path.join(directory, 'resourcepacks', pack.fileName)
        const info = await stat(filePath).catch(() => null)
        const removed = await rm(filePath, { force: true }).then(
          () => true,
          () => false
        )
        if (removed && info) {
          result.removedFiles += 1
          result.freedBytes += info.size
        } else if (!removed) {
          result.failures += 1
        }
      }
    }

    return result
  }
}

export { CLEANUP_KINDS }
