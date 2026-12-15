import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import {
  MAX_LATENCY_SAMPLES,
  ServerMetricsService
} from '../../src/main/services/server-metrics'

const temporaryDirectories: string[] = []

afterEach(async () => {
  await Promise.all(
    temporaryDirectories.splice(0).map((directory) => rm(directory, { recursive: true, force: true }))
  )
})

async function setup(): Promise<{ filePath: string; metrics: ServerMetricsService }> {
  const root = await mkdtemp(path.join(process.cwd(), 'artifacts', 'unit-server-metrics-'))
  temporaryDirectories.push(root)
  const filePath = path.join(root, 'server-metrics.json')
  return { filePath, metrics: new ServerMetricsService(filePath) }
}

describe('server metrics', () => {
  it('records samples, caps the history and persists atomically', async () => {
    const { filePath, metrics } = await setup()

    for (let index = 1; index <= MAX_LATENCY_SAMPLES + 5; index += 1) {
      await metrics.record('server-a', index)
    }
    await metrics.record('server-b', 42)

    const all = await metrics.getAll()
    expect(all['server-a']).toHaveLength(MAX_LATENCY_SAMPLES)
    expect(all['server-a']?.at(-1)).toBe(MAX_LATENCY_SAMPLES + 5)
    expect(all['server-b']).toEqual([42])

    const file = JSON.parse(await readFile(filePath, 'utf8'))
    expect(file.schemaVersion).toBe(1)
    expect(file.servers['server-b']).toEqual([42])
  })

  it('loads persisted samples in a fresh instance and removes entries', async () => {
    const { filePath, metrics } = await setup()
    await metrics.record('server-a', 30)
    await metrics.record('server-a', 40)

    const reloaded = new ServerMetricsService(filePath)
    expect((await reloaded.getAll())['server-a']).toEqual([30, 40])

    await reloaded.remove('server-a')
    expect((await reloaded.getAll())['server-a']).toBeUndefined()

    const third = new ServerMetricsService(filePath)
    expect(await third.getAll()).toEqual({})
  })

  it('treats a corrupt metrics file as empty and ignores invalid samples', async () => {
    const { filePath, metrics } = await setup()
    await writeFile(filePath, '{not json', 'utf8')

    expect(await metrics.getAll()).toEqual({})
    await metrics.record('server-a', Number.NaN)
    await metrics.record('server-a', -5)
    expect(await metrics.getAll()).toEqual({})
  })
})