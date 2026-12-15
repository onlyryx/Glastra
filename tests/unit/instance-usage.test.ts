import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { InstanceService } from '../../src/main/services/instances'
import { InstanceUsageService } from '../../src/main/services/instance-usage'

const temporaryDirectories: string[] = []

afterEach(async () => {
  await Promise.all(
    temporaryDirectories.splice(0).map((directory) => rm(directory, { recursive: true, force: true }))
  )
})

async function setup(): Promise<{
  root: string
  instances: InstanceService
  usage: InstanceUsageService
}> {
  const root = await mkdtemp(path.join(process.cwd(), 'artifacts', 'unit-instance-usage-'))
  temporaryDirectories.push(root)
  const instances = new InstanceService(
    path.join(root, 'instances.json'),
    path.join(root, 'instances')
  )
  return { root, instances, usage: new InstanceUsageService(instances) }
}

async function writeSized(directory: string, name: string, bytes: number): Promise<void> {
  await mkdir(path.dirname(path.join(directory, name)), { recursive: true })
  await writeFile(path.join(directory, name), Buffer.alloc(bytes, 1))
}

describe('instance usage', () => {
  it('sums nested files per instance and in total', async () => {
    const { instances, usage } = await setup()
    const first = await instances.create({
      name: 'Alpha',
      versionId: '26.3',
      loader: 'vanilla',
      loaderVersion: null
    })
    const second = await instances.create({
      name: 'Beta',
      versionId: '26.3',
      loader: 'fabric',
      loaderVersion: '0.20.1'
    })

    const firstId = first.activeInstanceId!
    const secondId = second.activeInstanceId!
    await writeSized(instances.getDirectory(firstId), 'mods/a.jar', 1000)
    await writeSized(instances.getDirectory(firstId), 'saves/world/level.dat', 3000)
    await writeSized(instances.getDirectory(firstId), 'options.txt', 200)
    await writeSized(instances.getDirectory(secondId), 'config/x.toml', 500)
    await writeSized(instances.getDirectory(secondId), 'logs/latest.log', 100)

    const snapshot = await usage.get()
    expect(snapshot.instances[firstId]?.totalBytes).toBe(4200)
    expect(snapshot.instances[firstId]?.categories).toMatchObject({
      mods: 1000,
      saves: 3000,
      other: 200,
      config: 0,
      logs: 0
    })
    expect(snapshot.instances[secondId]?.totalBytes).toBe(600)
    expect(snapshot.instances[secondId]?.categories).toMatchObject({
      config: 500,
      logs: 100,
      mods: 0,
      saves: 0
    })
    expect(snapshot.totalBytes).toBe(4800)
    expect(snapshot.computedAt).toBeGreaterThan(0)
  })

  it('reuses the cached snapshot until invalidated', async () => {
    const { instances, usage } = await setup()
    const state = await instances.create({
      name: 'Gamma',
      versionId: '26.3',
      loader: 'vanilla',
      loaderVersion: null
    })
    const id = state.activeInstanceId!
    await writeSized(instances.getDirectory(id), 'mods/a.jar', 100)

    const first = await usage.get()
    expect(first.instances[id]?.totalBytes).toBe(100)

    await writeSized(instances.getDirectory(id), 'mods/b.jar', 900)
    const cached = await usage.get()
    expect(cached.instances[id]?.totalBytes).toBe(100)

    usage.invalidate()
    const fresh = await usage.get()
    expect(fresh.instances[id]?.totalBytes).toBe(1000)
    expect(fresh.instances[id]?.categories.mods).toBe(1000)
  })
})