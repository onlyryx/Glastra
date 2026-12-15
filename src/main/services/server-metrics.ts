import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { z } from 'zod'
import { logger } from './logger'

export const MAX_LATENCY_SAMPLES = 24

const metricsSchema = z.object({
  schemaVersion: z.literal(1),
  servers: z.record(
    z.string(),
    z.array(z.number().min(0).max(600_000)).max(MAX_LATENCY_SAMPLES)
  )
})

export type ServerMetrics = Record<string, number[]>

/**
 * Keeps the recent latency samples per saved server so the ping sparkline
 * survives restarts. Writes are serialised and atomic to avoid corrupting the
 * file when several pings finish at once.
 */
export class ServerMetricsService {
  private metrics: ServerMetrics = {}
  private loaded = false
  private writeQueue: Promise<void> = Promise.resolve()

  constructor(private readonly filePath: string) {}

  async getAll(): Promise<ServerMetrics> {
    await this.load()
    return { ...this.metrics }
  }

  async record(serverId: string, latencyMs: number): Promise<void> {
    await this.load()
    if (!Number.isFinite(latencyMs) || latencyMs < 0 || latencyMs > 600_000) return
    const samples = [...(this.metrics[serverId] ?? []), Math.round(latencyMs)].slice(
      -MAX_LATENCY_SAMPLES
    )
    this.metrics = { ...this.metrics, [serverId]: samples }
    await this.persist()
  }

  async remove(serverId: string): Promise<void> {
    await this.load()
    if (!(serverId in this.metrics)) return
    const { [serverId]: _removed, ...rest } = this.metrics
    this.metrics = rest
    await this.persist()
  }

  private async load(): Promise<void> {
    if (this.loaded) return
    this.loaded = true
    try {
      const parsed = metricsSchema.safeParse(
        JSON.parse(await readFile(this.filePath, 'utf8'))
      )
      if (parsed.success) this.metrics = parsed.data.servers
    } catch {
      // Missing or unreadable metrics simply start empty.
    }
  }

  private persist(): Promise<void> {
    const snapshot: ServerMetrics = { ...this.metrics }
    this.writeQueue = this.writeQueue.then(async () => {
      try {
        await mkdir(path.dirname(this.filePath), { recursive: true })
        const temporary = `${this.filePath}.tmp`
        await writeFile(
          temporary,
          `${JSON.stringify({ schemaVersion: 1, servers: snapshot }, null, 2)}\n`,
          'utf8'
        )
        await rename(temporary, this.filePath)
      } catch (error) {
        logger.warn('Could not persist server metrics', { error })
      }
    })
    return this.writeQueue
  }
}