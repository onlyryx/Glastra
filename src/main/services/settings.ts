import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { z } from 'zod'
import { LANGUAGES, type AppSettings, type Language, type SettingsPatch } from '@shared/models'
import { settingsPatchSchema } from '@shared/schemas'
import { AppError } from '../errors'

const settingsFileSchema = z.object({
  schemaVersion: z.literal(1),
  language: z.enum(LANGUAGES),
  reduceMotion: z.boolean(),
  theme: z.enum(['light', 'dark']).default('light'),
  curseForgeProxyUrl: z
    .string()
    .trim()
    .url()
    .max(300)
    .default('https://mod.mcimirror.top/curseforge'),
  modpackUpdateChannel: z.enum(['release', 'beta']).default('release'),
  javaPath: z.string().max(4096).nullable(),
  gameDirectory: z.string().max(4096).nullable().default(null),
  microsoftClientId: z.string().max(128).nullable().default(null),
  downloadSource: z.enum(['auto', 'mirror', 'official']).default('auto'),
  memoryMb: z.number().int().min(512).max(32768).nullable().default(null),
  windowWidth: z.number().int().min(640).max(7680).nullable().default(null),
  windowHeight: z.number().int().min(480).max(4320).nullable().default(null)
})

export function normalizeLanguage(locale: string): Language {
  return locale.toLowerCase().startsWith('zh') ? 'zh-CN' : 'en-US'
}

export function createDefaultSettings(locale: string): AppSettings {
  return {
    schemaVersion: 1,
    language: normalizeLanguage(locale),
    reduceMotion: false,
    theme: 'light',
    curseForgeProxyUrl: 'https://mod.mcimirror.top/curseforge',
    modpackUpdateChannel: 'release',
    javaPath: null,
    gameDirectory: null,
    microsoftClientId: null,
    downloadSource: 'auto',
    memoryMb: null,
    windowWidth: null,
    windowHeight: null
  }
}

export class SettingsService {
  private current: AppSettings

  constructor(private readonly filePath: string, locale: string) {
    this.current = this.load(locale)
  }

  get(): AppSettings {
    return { ...this.current }
  }

  update(patch: SettingsPatch): AppSettings {
    const parsedPatch = settingsPatchSchema.safeParse(patch)

    if (!parsedPatch.success) {
      throw new AppError('VALIDATION', 'Invalid settings update.')
    }

    const candidate: AppSettings = {
      ...this.current,
      ...parsedPatch.data
    }

    const parsed = settingsFileSchema.safeParse(candidate)

    if (!parsed.success) {
      throw new AppError('VALIDATION', 'The resulting settings are invalid.')
    }

    this.current = parsed.data
    this.persist()
    return this.get()
  }

  private load(locale: string): AppSettings {
    const fallback = createDefaultSettings(locale)
    let raw: string

    try {
      raw = readFileSync(this.filePath, 'utf8')
    } catch {
      this.current = fallback
      this.persist()
      return fallback
    }

    try {
      const data: unknown = JSON.parse(raw)
      const parsed = settingsFileSchema.safeParse(data)

      if (!parsed.success) {
        throw new Error('Settings schema mismatch')
      }

      return parsed.data
    } catch {
      try {
        renameSync(this.filePath, `${this.filePath}.corrupt-${Date.now()}`)
      } catch {
        // Ignore backup failures; defaults still keep the launcher usable.
      }

      this.current = fallback
      this.persist()
      return fallback
    }
  }

  private persist(): void {
    const directory = path.dirname(this.filePath)
    const temporary = `${this.filePath}.tmp`

    mkdirSync(directory, { recursive: true })
    writeFileSync(temporary, `${JSON.stringify(this.current, null, 2)}\n`, 'utf8')
    renameSync(temporary, this.filePath)
  }
}
