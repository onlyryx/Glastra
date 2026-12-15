import type { DownloadProgress, DownloadStage } from './types'

interface StageBoundary {
  start: number
  weight: number
}

const STAGE_BOUNDARIES: Record<DownloadStage, StageBoundary> = {
  version: { start: 0, weight: 2 },
  libraries: { start: 2, weight: 18 },
  assets: { start: 20, weight: 70 },
  natives: { start: 90, weight: 10 },
  complete: { start: 100, weight: 0 }
}

export const PROGRESS_STAGE_WEIGHTS: Readonly<Record<DownloadStage, number>> = Object.freeze({
  version: STAGE_BOUNDARIES.version.weight,
  libraries: STAGE_BOUNDARIES.libraries.weight,
  assets: STAGE_BOUNDARIES.assets.weight,
  natives: STAGE_BOUNDARIES.natives.weight,
  complete: STAGE_BOUNDARIES.complete.weight
})

/**
 * Calculates the weighted overall percentage for one stage. An empty stage is
 * treated as complete so a version with no libraries or natives still advances
 * through the advertised weights.
 */
export function calculateOverallPercent(
  stage: DownloadStage,
  completed: number,
  total: number
): number {
  if (stage === 'complete') return 100

  const boundary = STAGE_BOUNDARIES[stage]
  const fraction = total <= 0
    ? 1
    : Math.min(1, Math.max(0, completed / total))
  return Math.min(100, Math.max(0, boundary.start + boundary.weight * fraction))
}

export interface ProgressTrackerOptions {
  /** Minimum delay between callbacks. Defaults to 12 callbacks per second. */
  minIntervalMs?: number
  now?: () => number
}

/**
 * Turns per-stage work counters into a monotonic, throttled overall progress
 * stream. There are no timers: callbacks happen on report()/complete(), so a
 * stalled download cannot keep the event loop alive.
 */
export class ProgressTracker {
  private readonly onProgress: ((progress: DownloadProgress) => void) | undefined
  private readonly minIntervalMs: number
  private readonly now: () => number
  private lastEmitAt = Number.NEGATIVE_INFINITY
  private hasEmitted = false
  private percent = 0
  private stage: DownloadStage = 'version'
  private completed = 0
  private total = 0
  private detail: string | undefined

  constructor(
    onProgress?: (progress: DownloadProgress) => void,
    options: ProgressTrackerOptions = {}
  ) {
    this.onProgress = onProgress
    this.minIntervalMs = options.minIntervalMs ?? Math.ceil(1000 / 12)
    this.now = options.now ?? Date.now
  }

  report(
    stage: Exclude<DownloadStage, 'complete'>,
    completed: number,
    total: number,
    detail?: string
  ): void {
    this.stage = stage
    this.completed = Math.max(0, Math.trunc(completed))
    this.total = Math.max(0, Math.trunc(total))
    this.detail = detail
    this.percent = Math.max(
      this.percent,
      calculateOverallPercent(stage, this.completed, this.total)
    )
    this.emit(false)
  }

  complete(detail?: string): void {
    this.stage = 'complete'
    this.completed = 1
    this.total = 1
    this.detail = detail
    this.percent = 100
    this.emit(true)
  }

  private emit(force: boolean): void {
    if (!this.onProgress) return
    if (!force && this.hasEmitted && this.now() - this.lastEmitAt < this.minIntervalMs) {
      return
    }

    this.lastEmitAt = this.now()
    this.hasEmitted = true
    this.onProgress({
      stage: this.stage,
      percent: this.percent,
      completed: this.completed,
      total: this.total,
      ...(this.detail === undefined ? {} : { detail: this.detail })
    })
  }
}
