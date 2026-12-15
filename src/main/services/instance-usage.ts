import { opendir, stat } from 'node:fs/promises'
import path from 'node:path'
import {
  INSTANCE_USAGE_CATEGORIES,
  type InstanceUsage,
  type InstanceUsageCategory,
  type InstanceUsageEntry
} from '@shared/models'
import type { InstanceService } from './instances'
import { logger } from './logger'

const DEFAULT_TTL_MS = 60_000
/** Guards against pathological directories (e.g. a symlink loop). */
const MAX_ENTRIES = 200_000
const MAX_DEPTH = 24

const CATEGORY_BY_FOLDER = new Set<string>(['mods', 'saves', 'resourcepacks', 'shaderpacks', 'config', 'logs'])

/** Buckets files by the instance's top-level folder, everything else is "other". */
function categoryOf(relativePath: string): InstanceUsageCategory {
  const [first] = relativePath.split(/[\\/]/)
  return first && CATEGORY_BY_FOLDER.has(first) ? (first as InstanceUsageCategory) : 'other'
}

function emptyEntry(): InstanceUsageEntry {
  const categories = {} as Record<InstanceUsageCategory, number>
  for (const category of INSTANCE_USAGE_CATEGORIES) categories[category] = 0
  return { totalBytes: 0, categories }
}

async function scanInstance(root: string): Promise<InstanceUsageEntry> {
  const entry = emptyEntry()
  let entries = 0
  const stack: Array<{ directory: string; depth: number; prefix: string }> = [
    { directory: root, depth: 0, prefix: '' }
  ]

  while (stack.length > 0) {
    const current = stack.pop()!
    let handle
    try {
      handle = await opendir(current.directory)
    } catch {
      continue
    }

    try {
      for await (const item of handle) {
        entries += 1
        if (entries > MAX_ENTRIES) return entry
        const relative = current.prefix ? `${current.prefix}/${item.name}` : item.name
        const full = path.join(current.directory, item.name)
        if (item.isSymbolicLink()) continue
        if (item.isDirectory()) {
          if (current.depth < MAX_DEPTH) {
            stack.push({ directory: full, depth: current.depth + 1, prefix: relative })
          }
          continue
        }
        if (!item.isFile()) continue
        try {
          const size = (await stat(full)).size
          entry.categories[categoryOf(relative)] += size
          entry.totalBytes += size
        } catch {
          // Files removed mid-scan are ignored.
        }
      }
    } catch (error) {
      logger.warn('Could not scan an instance directory', { error })
    }
  }

  return entry
}

/**
 * Sums the on-disk size of every instance directory, bucketed by content type.
 * The snapshot is cached for a minute because scanning thousands of files is far
 * too slow to run on every render.
 */
export class InstanceUsageService {
  private cache: InstanceUsage | null = null
  private inflight: Promise<InstanceUsage> | null = null

  constructor(
    private readonly instances: InstanceService,
    private readonly ttlMs = DEFAULT_TTL_MS
  ) {}

  invalidate(): void {
    this.cache = null
  }

  async get(): Promise<InstanceUsage> {
    if (this.cache && Date.now() - this.cache.computedAt < this.ttlMs) return this.cache
    if (this.inflight) return this.inflight

    this.inflight = this.compute().finally(() => {
      this.inflight = null
    })
    return this.inflight
  }

  private async compute(): Promise<InstanceUsage> {
    const state = this.instances.getState()
    const entries: Record<string, InstanceUsageEntry> = {}

    await Promise.all(
      state.instances.map(async (instance) => {
        try {
          entries[instance.id] = await scanInstance(this.instances.getDirectory(instance.id))
        } catch {
          entries[instance.id] = emptyEntry()
        }
      })
    )

    const snapshot: InstanceUsage = {
      totalBytes: Object.values(entries).reduce((sum, entry) => sum + entry.totalBytes, 0),
      instances: entries,
      computedAt: Date.now()
    }
    this.cache = snapshot
    return snapshot
  }
}