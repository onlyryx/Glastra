import { mkdtemp, readFile, rm } from 'node:fs/promises'
import path from 'node:path'
import AdmZip from 'adm-zip'
import { afterEach, describe, expect, it } from 'vitest'
import { InstanceService } from '../../src/main/services/instances'
import { InstanceContentService } from '../../src/main/services/instance-content'

const temporaryDirectories: string[] = []

async function setup(): Promise<{
  instances: InstanceService
  content: InstanceContentService
  id: string
  directory: string
}> {
  const root = await mkdtemp(path.join(process.cwd(), 'artifacts', 'unit-content-'))
  temporaryDirectories.push(root)
  const instances = new InstanceService(
    path.join(root, 'instances.json'),
    path.join(root, 'instances')
  )
  const content = new InstanceContentService(instances)
  await instances.create({
    name: 'Content Test',
    versionId: '26.3',
    loader: 'fabric',
    loaderVersion: '0.20.1'
  })
  const id = instances.getState().instances[0]!.id
  return { instances, content, id, directory: instances.getDirectory(id) }
}

afterEach(async () => {
  await Promise.all(
    temporaryDirectories.splice(0).map((directory) => rm(directory, { recursive: true, force: true }))
  )
})

describe('InstanceContentService', () => {
  it('reads Fabric mod metadata and toggles/deletes mods', async () => {
    const { content, id, directory } = await setup()
    const mod = new AdmZip()
    mod.addFile(
      'fabric.mod.json',
      Buffer.from(
        JSON.stringify({
          id: 'testmod',
          name: 'Test Mod',
          version: '1.2.3',
          description: 'A tiny test mod',
          authors: ['Sakura']
        })
      )
    )
    mod.writeZip(path.join(directory, 'mods', 'testmod.jar'))

    let state = await content.getContent(id)
    expect(state.mods).toHaveLength(1)
    expect(state.mods[0]).toMatchObject({
      fileName: 'testmod.jar',
      name: 'Test Mod',
      version: '1.2.3',
      id: 'testmod',
      enabled: true,
      authors: ['Sakura']
    })

    state = await content.setModEnabled(id, 'testmod.jar', false)
    expect(state.mods[0]?.fileName).toBe('testmod.jar.disabled')
    expect(state.mods[0]?.enabled).toBe(false)

    state = await content.setModEnabled(id, 'testmod.jar.disabled', true)
    expect(state.mods[0]?.fileName).toBe('testmod.jar')
    expect(state.mods[0]?.enabled).toBe(true)

    state = await content.deleteMod(id, 'testmod.jar')
    expect(state.mods).toHaveLength(0)
  })

  it('reads resource pack metadata', async () => {
    const { content, id, directory } = await setup()
    const pack = new AdmZip()
    pack.addFile(
      'pack.mcmeta',
      Buffer.from(JSON.stringify({ pack: { pack_format: 34, description: 'Sakura pack' } }))
    )
    pack.writeZip(path.join(directory, 'resourcepacks', 'sakura.zip'))

    const state = await content.getContent(id)
    expect(state.resourcePacks).toHaveLength(1)
    expect(state.resourcePacks[0]).toMatchObject({
      fileName: 'sakura.zip',
      name: 'sakura',
      format: 34,
      description: 'Sakura pack'
    })
  })

  it('reads NeoForge and Forge mod metadata from mods.toml', async () => {
    const { content, id, directory } = await setup()
    const neoforge = new AdmZip()
    neoforge.addFile(
      'META-INF/neoforge.mods.toml',
      Buffer.from(
        [
          'modLoader="javafml"',
          'loaderVersion="[66,)"',
          'license="MIT"',
          '',
          '[[mods]]',
          'modId="sodium"',
          'version="0.9.4"',
          'displayName="Sodium"',
          'authors="jellysquid3, Irmo"',
          "description='''",
          'A modern rendering engine.',
          "'''",
          '',
          '[[dependencies.sodium]]',
          'modId="minecraft"',
          'mandatory=true'
        ].join('\n')
      )
    )
    neoforge.writeZip(path.join(directory, 'mods', 'sodium.jar'))

    const forge = new AdmZip()
    forge.addFile(
      'META-INF/mods.toml',
      Buffer.from(
        [
          'modLoader="javafml"',
          '[[mods]]',
          'modId="jei"',
          'version="${file.jarVersion}"',
          'displayName="Just Enough Items"',
          'authors=["mezz", "shedaniel"]',
          'description="Recipe viewer"'
        ].join('\n')
      )
    )
    forge.writeZip(path.join(directory, 'mods', 'jei.jar'))

    const state = await content.getContent(id)
    const sodium = state.mods.find((mod) => mod.fileName === 'sodium.jar')
    const jei = state.mods.find((mod) => mod.fileName === 'jei.jar')
    expect(sodium).toMatchObject({
      name: 'Sodium',
      version: '0.9.4',
      id: 'sodium',
      description: 'A modern rendering engine.',
      authors: ['jellysquid3', 'Irmo']
    })
    expect(jei).toMatchObject({
      name: 'Just Enough Items',
      version: null,
      id: 'jei',
      authors: ['mezz', 'shedaniel']
    })
  })

  it('writes resource pack and shader selections into instance options', async () => {
    const { content, id, directory } = await setup()
    const pack = new AdmZip()
    pack.addFile('pack.mcmeta', Buffer.from(JSON.stringify({ pack: { pack_format: 34 } })))
    pack.writeZip(path.join(directory, 'resourcepacks', 'sakura.zip'))
    pack.writeZip(path.join(directory, 'shaderpacks', 'soft-shaders.zip'))

    let state = await content.setResourcePackEnabled(id, 'sakura.zip', true)
    expect(state.resourcePacks[0]?.enabled).toBe(true)
    const options = await readFile(path.join(directory, 'options.txt'), 'utf8')
    expect(options).toContain('resourcePacks:["file/sakura.zip"]')

    state = await content.setResourcePackEnabled(id, 'sakura.zip', false)
    expect(state.resourcePacks[0]?.enabled).toBe(false)

    state = await content.setShaderPack(id, 'soft-shaders.zip')
    expect(state.shaderPacks[0]?.enabled).toBe(true)
    expect(await readFile(path.join(directory, 'config', 'iris.properties'), 'utf8')).toContain(
      'shaderPack=soft-shaders.zip'
    )

    state = await content.setShaderPack(id, null)
    expect(state.shaderPacks[0]?.enabled).toBe(false)
  })

  it('rejects traversal file names and invalid toggles', async () => {
    const { content, id } = await setup()
    await expect(content.deleteMod(id, '../outside.jar')).rejects.toThrow()
    await expect(content.setModEnabled(id, 'not-a-mod.txt', true)).rejects.toThrow()
  })
})
