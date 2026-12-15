import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import {
  SettingsService,
  createDefaultSettings,
  normalizeLanguage
} from '../../src/main/services/settings'
import { normalizeManifest } from '../../src/main/services/versions/manifest'
import { parseJavaProperties, parseJavaProbeOutput, parseJavaVersion } from '../../src/main/services/java/parse'

const temporaryDirectories: string[] = []

async function temporaryFile(name = 'settings.json'): Promise<string> {
  const directory = await mkdtemp(path.join(process.cwd(), 'artifacts', 'unit-settings-'))
  temporaryDirectories.push(directory)
  return path.join(directory, name)
}

afterEach(async () => {
  await Promise.all(
    temporaryDirectories.splice(0).map((directory) => rm(directory, { recursive: true, force: true }))
  )
})

describe('settings', () => {
  it('normalises the system locale', () => {
    expect(normalizeLanguage('zh-CN')).toBe('zh-CN')
    expect(normalizeLanguage('zh-Hans')).toBe('zh-CN')
    expect(normalizeLanguage('en-US')).toBe('en-US')
    expect(normalizeLanguage('de-DE')).toBe('en-US')
  })

  it('creates defaults and persists updates atomically', async () => {
    const file = await temporaryFile()
    const defaults = createDefaultSettings('zh-CN')
    expect(defaults.language).toBe('zh-CN')

    const service = new SettingsService(file, 'zh-CN')
    expect(service.get()).toEqual(defaults)

    const updated = service.update({ reduceMotion: true, language: 'en-US' })
    expect(updated.reduceMotion).toBe(true)
    expect(updated.language).toBe('en-US')

    const reloaded = new SettingsService(file, 'zh-CN')
    expect(reloaded.get()).toEqual(updated)
  })

  it('migrates settings created before gameDirectory existed', async () => {
    const file = await temporaryFile()
    await writeFile(
      file,
      JSON.stringify({
        schemaVersion: 1,
        language: 'zh-CN',
        reduceMotion: false,
        javaPath: null
      }),
      'utf8'
    )

    const service = new SettingsService(file, 'zh-CN')
    expect(service.get().gameDirectory).toBeNull()
    service.update({ reduceMotion: true })
    const raw = JSON.parse(await readFile(file, 'utf8')) as { gameDirectory: string | null }
    expect(raw.gameDirectory).toBeNull()
  })

  it('defaults the modpack update channel to release and persists changes', async () => {
    const file = await temporaryFile()
    const defaults = createDefaultSettings('en-US')
    expect(defaults.modpackUpdateChannel).toBe('release')

    // Older settings files without the field migrate to the release default.
    await writeFile(
      file,
      JSON.stringify({ schemaVersion: 1, language: 'en-US', reduceMotion: false, javaPath: null }),
      'utf8'
    )
    const service = new SettingsService(file, 'en-US')
    expect(service.get().modpackUpdateChannel).toBe('release')

    const updated = service.update({ modpackUpdateChannel: 'beta' })
    expect(updated.modpackUpdateChannel).toBe('beta')
    expect(new SettingsService(file, 'en-US').get().modpackUpdateChannel).toBe('beta')
    expect(() => service.update({ modpackUpdateChannel: 'nightly' as never })).toThrow()
  })

  it('rejects unknown or invalid updates', async () => {
    const file = await temporaryFile()
    const service = new SettingsService(file, 'en-US')
    expect(() => service.update({ language: 'fr-FR' as never })).toThrow()
    expect(service.get().language).toBe('en-US')
  })

  it('recovers from a corrupt settings file', async () => {
    const file = await temporaryFile()
    await writeFile(file, '{"schemaVersion":99}', 'utf8')
    const service = new SettingsService(file, 'en-US')
    expect(service.get().language).toBe('en-US')
    const raw = JSON.parse(await readFile(file, 'utf8')) as { schemaVersion: number }
    expect(raw.schemaVersion).toBe(1)
  })
})

describe('version manifest normalization', () => {
  it('keeps valid entries and falls back to the first release', () => {
    const manifest = normalizeManifest(
      {
        versions: [
          { id: '21.0', type: 'snapshot', url: 'https://example.com/21.json', releaseTime: '2026-01-01T00:00:00Z' },
          { id: '20.0', type: 'release', url: 'https://example.com/20.json', releaseTime: '2025-12-01T00:00:00Z' },
          { id: '20.0', type: 'release', url: 'https://example.com/20.json', releaseTime: '2025-12-01T00:00:00Z' },
          { id: '', type: 'release', url: 'not-a-url', releaseTime: '2025-11-01T00:00:00Z' }
        ]
      },
      1000,
      false
    )

    expect(manifest.versions.map((version) => version.id)).toEqual(['21.0', '20.0'])
    expect(manifest.latest.release).toBe('20.0')
    expect(manifest.latest.snapshot).toBe('21.0')
    expect(manifest.fetchedAt).toBe(1000)
    expect(manifest.stale).toBe(false)
  })

  it('throws when no entries survive', () => {
    expect(() => normalizeManifest({ versions: [] }, 0, true)).toThrow()
    expect(() => normalizeManifest({ nope: true }, 0, true)).toThrow()
  })
})

describe('Java parsing', () => {
  it('parses legacy and modern versions', () => {
    expect(parseJavaVersion('1.8.0_402')).toBe(8)
    expect(parseJavaVersion('17.0.9')).toBe(17)
    expect(parseJavaVersion('21.0.1+12-LTS')).toBe(21)
    expect(parseJavaVersion('26-ea')).toBe(26)
    expect(parseJavaVersion('unknown')).toBe(0)
  })

  it('parses the XshowSettings properties output', () => {
    const output = `
Property settings:
    java.home = C:\\Program Files\\Java\\jdk-21
    java.vendor = Eclipse Adoptium
    java.version = 21.0.1
    os.arch = amd64
`

    expect(parseJavaProperties(output)['java.version']).toBe('21.0.1')
    const probe = parseJavaProbeOutput(output)
    expect(probe).toEqual({
      version: '21.0.1',
      major: 21,
      vendor: 'Eclipse Adoptium',
      arch: 'amd64',
      is64Bit: true,
      home: 'C:\\Program Files\\Java\\jdk-21'
    })
    expect(parseJavaProbeOutput('no properties here')).toBeNull()
  })
})
