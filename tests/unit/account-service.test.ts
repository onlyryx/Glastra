import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { AccountService } from '../../src/main/services/accounts'

const temporaryDirectories: string[] = []

async function temporaryFile(name = 'accounts.json'): Promise<string> {
  const directory = await mkdtemp(path.join(process.cwd(), 'artifacts', 'unit-accounts-'))
  temporaryDirectories.push(directory)
  return path.join(directory, name)
}

afterEach(async () => {
  await Promise.all(
    temporaryDirectories.splice(0).map((directory) => rm(directory, { recursive: true, force: true }))
  )
})

describe('AccountService', () => {
  it('creates an offline profile with a deterministic UUID', async () => {
    const file = await temporaryFile()
    const service = new AccountService(file)
    const state = service.saveOffline({ name: 'Steve' })

    expect(state.activeProfile?.name).toBe('Steve')
    expect(state.activeProfile?.uuid).toMatch(/^[0-9a-f-]{36}$/)
    expect(state.profiles).toHaveLength(1)

    const reloaded = new AccountService(file)
    expect(reloaded.getState().activeProfile?.name).toBe('Steve')
    expect(reloaded.getState().activeProfile?.uuid).toBe(state.activeProfile?.uuid)
  })

  it('renames a profile without changing its id', async () => {
    const file = await temporaryFile()
    const service = new AccountService(file)
    const first = service.saveOffline({ name: 'Steve' })
    const id = first.activeProfile!.id

    const renamed = service.saveOffline({ name: 'Alex', profileId: id })
    expect(renamed.activeProfile?.id).toBe(id)
    expect(renamed.activeProfile?.name).toBe('Alex')
    expect(renamed.activeProfile?.uuid).not.toBe(first.activeProfile?.uuid)
  })

  it('rejects duplicate names and invalid input', async () => {
    const file = await temporaryFile()
    const service = new AccountService(file)
    service.saveOffline({ name: 'Steve' })

    expect(() => service.saveOffline({ name: 'steve' })).toThrow()
    expect(() => service.saveOffline({ name: 'ab' })).toThrow()
    expect(() => service.saveOffline({ name: 'bad name' })).toThrow()
  })

  it('switches the active profile and persists the choice', async () => {
    const file = await temporaryFile()
    const service = new AccountService(file)
    service.saveOffline({ name: 'Steve' })
    const second = service.saveOffline({ name: 'Alex' })

    expect(service.getState().activeProfile?.name).toBe('Alex')
    const firstProfile = service.getState().profiles.find((profile) => profile.name === 'Steve')!

    service.setActive(firstProfile.id)
    expect(service.getState().activeProfile?.name).toBe('Steve')

    const reloaded = new AccountService(file)
    expect(reloaded.getState().activeProfileId).toBe(firstProfile.id)
    expect(second.activeProfile?.name).toBe('Alex')
  })

  it('recovers from a corrupt account file', async () => {
    const file = await temporaryFile()
    await writeFile(file, '{not json', 'utf8')

    const service = new AccountService(file)
    expect(service.getState().profiles).toHaveLength(0)

    const content = await readFile(file, 'utf8')
    expect(JSON.parse(content).schemaVersion).toBe(1)
  })
})
