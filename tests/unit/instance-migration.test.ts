import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { InstanceService } from '../../src/main/services/instances'
import { InstanceMigrationService } from '../../src/main/services/instance-migration'

const temporaryDirectories: string[] = []

afterEach(async () => {
  await Promise.all(
    temporaryDirectories.splice(0).map((directory) => rm(directory, { recursive: true, force: true }))
  )
})

async function setup(): Promise<{
  root: string
  source: string
  instances: InstanceService
  migration: InstanceMigrationService
  instanceId: string
  target: string
}> {
  const root = await mkdtemp(path.join(process.cwd(), 'artifacts', 'unit-migration-'))
  temporaryDirectories.push(root)
  const source = path.join(root, 'source-game')
  const instances = new InstanceService(path.join(root, 'instances.json'), path.join(root, 'instances'))
  const state = await instances.create({ name: 'Target', versionId: '26.3' })
  const instanceId = state.activeInstanceId!
  const target = instances.getDirectory(instanceId)

  await mkdir(path.join(source, 'saves', 'Survival', 'region'), { recursive: true })
  await writeFile(path.join(source, 'saves', 'Survival', 'level.dat'), 'source-level')
  await writeFile(path.join(source, 'saves', 'Survival', 'region', 'r.0.0.mca'), 'source-region')
  await mkdir(path.join(source, 'saves', 'Creative'), { recursive: true })
  await writeFile(path.join(source, 'saves', 'Creative', 'level.dat'), 'creative-level')
  await mkdir(path.join(source, 'saves', 'NotAWorld'), { recursive: true })
  await mkdir(path.join(source, 'mods'), { recursive: true })
  await writeFile(path.join(source, 'mods', 'alpha.jar'), 'source-mod')
  await writeFile(path.join(source, 'mods', 'beta.jar.disabled'), 'disabled-mod')
  await writeFile(path.join(source, 'mods', 'readme.txt'), 'not-a-mod')
  await mkdir(path.join(source, 'resourcepacks', 'folderpack'), { recursive: true })
  await writeFile(path.join(source, 'resourcepacks', 'pack.zip'), 'source-pack')
  await writeFile(path.join(source, 'resourcepacks', 'folderpack', 'pack.mcmeta'), '{}')
  await mkdir(path.join(source, 'shaderpacks'), { recursive: true })
  await writeFile(path.join(source, 'shaderpacks', 'shader.zip'), 'source-shader')
  await writeFile(path.join(source, 'options.txt'), 'renderDistance:12\n')

  return { root, source, instances, migration: new InstanceMigrationService(instances), instanceId, target }
}

describe('InstanceMigrationService', () => {
  it('previews importable worlds and content without modifying the source', async () => {
    const { source, migration } = await setup()
    const summary = await migration.inspect(source)

    expect(summary.saves.map((save) => save.name).sort()).toEqual(['Creative', 'Survival'])
    expect(summary.mods).toMatchObject({ count: 2 })
    expect(summary.resourcePacks.count).toBe(2)
    expect(summary.shaderPacks.count).toBe(1)
    expect(summary.optionsTxt).toBe(true)
    expect(summary.totalBytes).toBeGreaterThan(0)
    expect(summary.isOfficial).toBe(false)

    await expect(migration.inspect(path.join(source, 'missing'))).rejects.toThrow()
  })

  it('copies selected content, skips conflicts and never overwrites the target', async () => {
    const { source, instances, migration, instanceId, target } = await setup()
    await mkdir(path.join(target, 'saves', 'Survival'), { recursive: true })
    await writeFile(path.join(target, 'saves', 'Survival', 'level.dat'), 'target-level')
    await writeFile(path.join(target, 'mods', 'alpha.jar'), 'target-mod')

    const result = await migration.apply({
      instanceId,
      path: source,
      selection: { saves: true, mods: true, resourcePacks: true, shaderPacks: true, options: true }
    })

    expect(result).toMatchObject({
      savesCopied: 1,
      savesSkipped: 1,
      modsCopied: 1,
      modsSkipped: 1,
      resourcePacksCopied: 2,
      resourcePacksSkipped: 0,
      shaderPacksCopied: 1,
      shaderPacksSkipped: 0,
      optionsCopied: true
    })
    // Existing content wins.
    expect(await readFile(path.join(target, 'saves', 'Survival', 'level.dat'), 'utf8')).toBe('target-level')
    expect(await readFile(path.join(target, 'mods', 'alpha.jar'), 'utf8')).toBe('target-mod')
    // New content arrived, including folder packs and disabled mods.
    expect(await readFile(path.join(target, 'saves', 'Creative', 'level.dat'), 'utf8')).toBe('creative-level')
    expect(await readFile(path.join(target, 'mods', 'beta.jar.disabled'), 'utf8')).toBe('disabled-mod')
    expect(await readFile(path.join(target, 'resourcepacks', 'folderpack', 'pack.mcmeta'), 'utf8')).toBe('{}')
    expect(await readFile(path.join(target, 'shaderpacks', 'shader.zip'), 'utf8')).toBe('source-shader')
    expect(await readFile(path.join(target, 'options.txt'), 'utf8')).toBe('renderDistance:12\n')
    // Unrelated / unsupported files are not copied.
    await expect(readFile(path.join(target, 'mods', 'readme.txt'))).rejects.toThrow()
    // Source stays intact.
    expect(await readFile(path.join(source, 'saves', 'Survival', 'level.dat'), 'utf8')).toBe('source-level')
    expect(instances.getInstance(instanceId).id).toBe(instanceId)

    // A second run copies nothing and leaves options.txt untouched.
    const second = await migration.apply({
      instanceId,
      path: source,
      selection: { saves: true, mods: true, resourcePacks: true, shaderPacks: true, options: true }
    })
    expect(second.savesCopied).toBe(0)
    expect(second.modsCopied).toBe(0)
    expect(second.optionsCopied).toBe(false)
    expect(second.savesSkipped).toBe(2)
  })

  it('honours the selection and rejects using the instance directory as source', async () => {
    const { source, migration, instanceId, target } = await setup()
    const result = await migration.apply({
      instanceId,
      path: source,
      selection: { saves: true, mods: false, resourcePacks: false, shaderPacks: false, options: false }
    })
    expect(result.savesCopied).toBe(2)
    expect(result.modsCopied).toBe(0)
    expect(result.optionsCopied).toBe(false)
    await expect(readFile(path.join(target, 'mods', 'alpha.jar'))).rejects.toThrow()

    await expect(
      migration.apply({
        instanceId,
        path: target,
        selection: { saves: true, mods: false, resourcePacks: false, shaderPacks: false, options: false }
      })
    ).rejects.toThrow(/already this instance/i)
  })
})
