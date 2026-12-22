import { mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { InstanceService } from '../../src/main/services/instances'

const temporaryDirectories: string[] = []

async function createService(): Promise<{ service: InstanceService; file: string; root: string }> {
  const directory = await mkdtemp(path.join(process.cwd(), 'artifacts', 'unit-instances-'))
  temporaryDirectories.push(directory)
  const file = path.join(directory, 'instances.json')
  const root = path.join(directory, 'instances')
  return { service: new InstanceService(file, root), file, root }
}

afterEach(async () => {
  await Promise.all(
    temporaryDirectories.splice(0).map((directory) => rm(directory, { recursive: true, force: true }))
  )
})

describe('InstanceService', () => {
  it('creates isolated folders and persists the instance', async () => {
    const { service, file, root } = await createService()
    const state = await service.create({ name: 'Survival', versionId: '26.3' })
    const instance = state.instances[0]!

    expect(instance.name).toBe('Survival')
    expect(instance.versionId).toBe('26.3')
    expect(state.activeInstanceId).toBe(instance.id)
    expect((await stat(path.join(root, instance.id, 'saves'))).isDirectory()).toBe(true)
    expect((await stat(path.join(root, instance.id, 'mods'))).isDirectory()).toBe(true)

    const persisted = JSON.parse(await readFile(file, 'utf8')) as { instances: unknown[] }
    expect(persisted.instances).toHaveLength(1)

    const reloaded = new InstanceService(file, root)
    expect(reloaded.getState().instances[0]?.name).toBe('Survival')
  })

  it('renames, activates and touches instances', async () => {
    const { service } = await createService()
    await service.create({ name: 'One', versionId: '1.20.1' })
    const state = await service.create({ name: 'Two', versionId: '26.3' })
    const first = state.instances[0]!
    const second = state.instances[1]!

    await service.rename({ id: first.id, name: 'Renamed' })
    await service.setActive(first.id)
    await service.touch(first.id)

    const updated = service.getState()
    expect(updated.instances[0]?.name).toBe('Renamed')
    expect(updated.activeInstanceId).toBe(first.id)
    expect(updated.instances[0]?.lastPlayedAt).toBeTypeOf('number')
    expect(second.id).not.toBe(first.id)
  })

  it('can clear the active instance for plain-version launches', async () => {
    const { service, file, root } = await createService()
    await service.create({ name: 'One', versionId: '26.3' })

    const cleared = await service.setActive(null)
    expect(cleared.activeInstanceId).toBeNull()
    expect(new InstanceService(file, root).getState().activeInstanceId).toBeNull()

    await expect(service.setActive('missing-instance')).rejects.toThrow()
  })

  it('creates Fabric instances with a loader version', async () => {
    const { service } = await createService()
    const state = await service.create({
      name: 'Fabric world',
      versionId: '26.3',
      loader: 'fabric',
      loaderVersion: '0.20.1'
    })
    expect(state.instances[0]?.loader).toBe('fabric')
    expect(state.instances[0]?.loaderVersion).toBe('0.20.1')

    await expect(
      service.create({ name: 'No loader', versionId: '26.3', loader: 'fabric' })
    ).rejects.toThrow()
  })

  it('creates and reuses an isolated quick instance for plain-version launches', async () => {
    const { service, file, root } = await createService()
    const first = await service.ensureQuick('26.4.1-rc-3')

    expect(first.instance).toMatchObject({
      name: '26.4.1-rc-3',
      versionId: '26.4.1-rc-3',
      loader: 'vanilla',
      loaderVersion: null,
      quick: true
    })
    expect(first.state.activeInstanceId).toBe(first.instance.id)
    expect((await stat(path.join(root, first.instance.id, 'saves'))).isDirectory()).toBe(true)
    expect((await stat(path.join(root, first.instance.id, 'mods'))).isDirectory()).toBe(true)

    const second = await service.ensureQuick('26.4.1-rc-3')
    expect(second.instance.id).toBe(first.instance.id)
    expect(second.state.instances).toHaveLength(1)

    const other = await service.ensureQuick('26.3')
    expect(other.instance.id).not.toBe(first.instance.id)
    expect(other.state.instances).toHaveLength(2)
    expect(other.state.activeInstanceId).toBe(other.instance.id)

    const reloaded = new InstanceService(file, root)
    expect(reloaded.getState().instances.find((instance) => instance.id === first.instance.id)?.quick).toBe(true)
    await expect(service.ensureQuick('../evil')).rejects.toThrow()
  })

  it('rejects duplicate names and invalid versions', async () => {
    const { service } = await createService()
    await service.create({ name: 'Survival', versionId: '26.3' })

    await expect(service.create({ name: 'survival', versionId: '26.3' })).rejects.toThrow()
    await expect(service.create({ name: 'Bad version', versionId: '../evil' })).rejects.toThrow()
    await expect(service.create({ name: ' ', versionId: '26.3' })).rejects.toThrow()
  })

  it('duplicates an instance with its content but without logs', async () => {
    const { service } = await createService()
    const state = await service.create({
      name: 'Copy source',
      versionId: '26.3',
      loader: 'neoforge',
      loaderVersion: '26.3.0.113'
    })
    const source = state.instances[0]!
    const directory = service.getDirectory(source.id)
    await writeFile(path.join(directory, 'mods', 'example.jar'), 'jar')
    await writeFile(path.join(directory, 'logs', 'latest.log'), 'log')

    const after = await service.duplicate(source.id)
    const copy = after.instances.find((instance) => instance.id !== source.id)!

    expect(copy.id).not.toBe(source.id)
    expect(copy.name).toBe('Copy source copy')
    expect(copy.versionId).toBe('26.3')
    expect(copy.loader).toBe('neoforge')
    expect(copy.loaderVersion).toBe('26.3.0.113')
    expect(after.activeInstanceId).toBe(copy.id)

    const copyDirectory = service.getDirectory(copy.id)
    expect(await readFile(path.join(copyDirectory, 'mods', 'example.jar'), 'utf8')).toBe('jar')
    await expect(stat(path.join(copyDirectory, 'logs'))).resolves.toBeTruthy()
    expect(await readFile(path.join(directory, 'mods', 'example.jar'), 'utf8')).toBe('jar')
  })

  it('numbers duplicated and imported names when they collide', async () => {
    const { service } = await createService()
    await service.create({ name: 'Same', versionId: '26.3' })

    expect(service.nextAvailableName('Same')).toBe('Same (2)')
    expect(service.nextAvailableName('Same (2)')).toBe('Same (2)')
    expect(service.nextAvailableName('Other')).toBe('Other')
  })

  it('updates name, version and loader of an existing instance', async () => {
    const { service, file } = await createService()
    const state = await service.create({ name: 'Before', versionId: '1.20.1' })
    const target = state.instances[0]!

    const after = await service.update({
      id: target.id,
      name: 'After',
      versionId: '26.3',
      loader: 'fabric',
      loaderVersion: '0.20.1'
    })

    expect(after.instances[0]).toMatchObject({
      id: target.id,
      name: 'After',
      versionId: '26.3',
      loader: 'fabric',
      loaderVersion: '0.20.1'
    })

    const reloaded = new InstanceService(file, path.dirname(file))
    expect(reloaded.getInstance(target.id).name).toBe('After')

    await expect(
      service.update({
        id: target.id,
        name: 'After',
        versionId: '26.3',
        loader: 'fabric',
        loaderVersion: null
      })
    ).rejects.toThrow()
  })

  it('clears the loader version when switching back to vanilla', async () => {
    const { service } = await createService()
    const state = await service.create({
      name: 'Loader',
      versionId: '26.3',
      loader: 'neoforge',
      loaderVersion: '26.3.0.113'
    })
    const target = state.instances[0]!

    const after = await service.update({
      id: target.id,
      name: 'Vanilla again',
      versionId: '26.3',
      loader: 'vanilla',
      loaderVersion: '26.3.0.113'
    })

    expect(after.instances[0]?.loader).toBe('vanilla')
    expect(after.instances[0]?.loaderVersion).toBeNull()
  })

  it('removes the instance directory and falls back to another active instance', async () => {
    const { service, root } = await createService()
    await service.create({ name: 'One', versionId: '1.20.1' })
    const state = await service.create({ name: 'Two', versionId: '26.3' })
    const removed = state.instances[1]!
    const remaining = state.instances[0]!

    const after = await service.remove(removed.id)
    expect(after.instances).toHaveLength(1)
    expect(after.activeInstanceId).toBe(remaining.id)
    await expect(stat(path.join(root, removed.id))).rejects.toThrow()
  })

  it('stores per-instance launch overrides and auto-backup preference, duplicating them', async () => {
    const { service, file, root } = await createService()
    const state = await service.create({ name: 'Configured', versionId: '26.3' })
    const target = state.instances[0]!

    const updated = await service.update({
      id: target.id,
      name: target.name,
      versionId: target.versionId,
      loader: target.loader,
      loaderVersion: target.loaderVersion,
      launch: {
        memoryMb: 8192,
        windowWidth: 1920,
        windowHeight: 1080,
        javaPath: 'C:\\Java\\bin\\java.exe'
      },
      autoBackup: false
    })
    expect(updated.instances[0]?.launch).toEqual({
      memoryMb: 8192,
      windowWidth: 1920,
      windowHeight: 1080,
      javaPath: 'C:\\Java\\bin\\java.exe'
    })
    expect(updated.instances[0]?.autoBackup).toBe(false)

    // Reloads from disk with the new fields intact.
    const reloaded = new InstanceService(file, root)
    expect(reloaded.getInstance(target.id).launch?.memoryMb).toBe(8192)
    expect(reloaded.getInstance(target.id).autoBackup).toBe(false)

    const duplicated = await service.duplicate(target.id)
    const copy = duplicated.instances.find((instance) => instance.id !== target.id)!
    expect(copy.launch).toEqual(updated.instances[0]?.launch)
    expect(copy.autoBackup).toBe(false)

    // An empty launch override means "follow global settings".
    const cleared = await service.update({
      id: target.id,
      name: target.name,
      versionId: target.versionId,
      loader: target.loader,
      loaderVersion: target.loaderVersion,
      launch: {}
    })
    expect(cleared.instances.find((instance) => instance.id === target.id)?.launch).toBeUndefined()
  })
})
