import { mkdtemp, rm } from 'node:fs/promises'
import path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { planLibraries } from '../../src/main/services/minecraft/library'
import { createRuleContext } from '../../src/main/services/minecraft/rules'

const temporaryDirectories: string[] = []

afterEach(async () => {
  await Promise.all(
    temporaryDirectories.splice(0).map((directory) => rm(directory, { recursive: true, force: true }))
  )
})

describe('library planning', () => {
  it('keeps installer-generated local artifacts on the classpath without downloading them', async () => {
    const directory = await mkdtemp(path.join(process.cwd(), 'artifacts', 'unit-library-'))
    temporaryDirectories.push(directory)

    const plan = planLibraries(
      [
        {
          name: 'net.minecraftforge:forge:26.3-66.1.9:client',
          downloads: {
            artifact: {
              path: 'net/minecraftforge/forge/26.3-66.1.9/forge-26.3-66.1.9-client.jar',
              url: '',
              sha1: '5204a74b2c71ae37aa872bffe09ce73971747d23',
              size: 82958210
            }
          }
        }
      ],
      directory,
      createRuleContext()
    )

    expect(plan.classpath).toEqual([
      path.join(
        directory,
        'net',
        'minecraftforge',
        'forge',
        '26.3-66.1.9',
        'forge-26.3-66.1.9-client.jar'
      )
    ])
    expect(plan.classpathDownloads).toEqual([])
  })
})
