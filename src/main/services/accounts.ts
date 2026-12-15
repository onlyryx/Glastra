import { createHash } from 'node:crypto'
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { z } from 'zod'
import type {
  AccountProfile,
  AccountState,
  MicrosoftProfile,
  OfflineProfile,
  SaveOfflineProfileInput
} from '@shared/models'
import { offlineProfileInputSchema } from '@shared/schemas'
import { AppError } from '../errors'

const baseProfileSchema = {
  id: z.string().min(1),
  name: z.string().min(1),
  uuid: z.string().min(1),
  createdAt: z.number()
}

const offlineProfileSchema = z.object({
  ...baseProfileSchema,
  type: z.literal('offline').default('offline')
})

const microsoftProfileSchema = z.object({
  ...baseProfileSchema,
  type: z.literal('microsoft'),
  skinUrl: z.string().max(4096).nullable().default(null)
})

const profileSchema = z.union([offlineProfileSchema, microsoftProfileSchema])

const accountFileSchema = z.object({
  schemaVersion: z.literal(1),
  profiles: z.array(profileSchema).max(8),
  activeProfileId: z.string().nullable()
})

type AccountFile = z.infer<typeof accountFileSchema>

function offlineUuid(name: string): string {
  const hash = createHash('md5').update(`OfflinePlayer:${name}`, 'utf8').digest()
  hash[6] = ((hash[6] ?? 0) & 0x0f) | 0x30
  hash[8] = ((hash[8] ?? 0) & 0x3f) | 0x80
  const hex = hash.toString('hex')

  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`
}

export class AccountService {
  private data: AccountFile

  constructor(private readonly filePath: string) {
    this.data = this.load()
  }

  getState(): AccountState {
    const activeProfile =
      this.data.profiles.find((profile) => profile.id === this.data.activeProfileId) ?? null

    return {
      profiles: this.data.profiles.map((profile) => ({ ...profile })),
      activeProfileId: activeProfile?.id ?? null,
      activeProfile: activeProfile ? { ...activeProfile } : null
    }
  }

  getActiveProfile(): AccountProfile | null {
    return this.getState().activeProfile
  }

  getProfile(profileId: string): AccountProfile {
    const profile = this.data.profiles.find((candidate) => candidate.id === profileId)
    if (!profile) throw new AppError('NOT_FOUND', 'The selected profile no longer exists.')
    return { ...profile }
  }

  saveOffline(input: SaveOfflineProfileInput): AccountState {
    const parsed = offlineProfileInputSchema.safeParse(input)

    if (!parsed.success) {
      throw new AppError('VALIDATION', parsed.error.issues[0]?.message ?? 'Invalid profile.')
    }

    const name = parsed.data.name
    const existingIndex = parsed.data.profileId
      ? this.data.profiles.findIndex((profile) => profile.id === parsed.data.profileId)
      : -1

    if (parsed.data.profileId && existingIndex === -1) {
      throw new AppError('NOT_FOUND', 'The selected profile no longer exists.')
    }
    if (existingIndex >= 0 && this.data.profiles[existingIndex]!.type !== 'offline') {
      throw new AppError('VALIDATION', 'Microsoft accounts cannot be renamed as offline profiles.')
    }

    const duplicate = this.data.profiles.some(
      (profile) =>
        profile.name.toLowerCase() === name.toLowerCase() &&
        profile.id !== parsed.data.profileId
    )

    if (duplicate) {
      throw new AppError('VALIDATION', 'That player name is already in use.')
    }

    const now = Date.now()
    const profile: OfflineProfile = {
      id:
        existingIndex >= 0
          ? this.data.profiles[existingIndex]!.id
          : `${offlineUuid(name)}-${now.toString(36)}`,
      name,
      uuid: offlineUuid(name),
      createdAt:
        existingIndex >= 0 ? this.data.profiles[existingIndex]!.createdAt : now,
      type: 'offline'
    }

    if (existingIndex >= 0) {
      this.data.profiles[existingIndex] = profile
    } else {
      this.assertCapacity()
      this.data.profiles.push(profile)
    }

    this.data.activeProfileId = profile.id
    this.persist()
    return this.getState()
  }

  saveMicrosoft(profile: MicrosoftProfile): AccountState {
    if (!profile.id || !profile.name || !profile.uuid) {
      throw new AppError('VALIDATION', 'Invalid Microsoft profile.')
    }

    const duplicateName = this.data.profiles.some(
      (candidate) =>
        candidate.id !== profile.id &&
        candidate.name.toLowerCase() === profile.name.toLowerCase()
    )
    if (duplicateName) {
      throw new AppError('VALIDATION', 'That player name is already in use.')
    }

    const existingIndex = this.data.profiles.findIndex(
      (candidate) =>
        candidate.id === profile.id ||
        (candidate.type === 'microsoft' && candidate.uuid === profile.uuid)
    )
    const stored: MicrosoftProfile = {
      ...profile,
      type: 'microsoft',
      createdAt:
        existingIndex >= 0 ? this.data.profiles[existingIndex]!.createdAt : profile.createdAt
    }

    if (existingIndex >= 0) {
      this.data.profiles[existingIndex] = stored
    } else {
      this.assertCapacity()
      this.data.profiles.push(stored)
    }

    this.data.activeProfileId = stored.id
    this.persist()
    return this.getState()
  }

  setActive(profileId: string): AccountState {
    if (!this.data.profiles.some((profile) => profile.id === profileId)) {
      throw new AppError('NOT_FOUND', 'The selected profile no longer exists.')
    }

    this.data.activeProfileId = profileId
    this.persist()
    return this.getState()
  }

  private assertCapacity(): void {
    if (this.data.profiles.length >= 8) {
      throw new AppError('VALIDATION', 'Glastra supports up to eight accounts.')
    }
  }

  private load(): AccountFile {
    try {
      const raw: unknown = JSON.parse(readFileSync(this.filePath, 'utf8'))
      const parsed = accountFileSchema.safeParse(raw)

      if (parsed.success) {
        const activeProfileId = parsed.data.profiles.some(
          (profile) => profile.id === parsed.data.activeProfileId
        )
          ? parsed.data.activeProfileId
          : (parsed.data.profiles[0]?.id ?? null)

        return { ...parsed.data, activeProfileId }
      }
    } catch {
      // Missing or corrupt file falls back to an empty account store.
    }

    const empty: AccountFile = { schemaVersion: 1, profiles: [], activeProfileId: null }
    this.data = empty
    this.persist()
    return empty
  }

  private persist(): void {
    const directory = path.dirname(this.filePath)
    const temporary = `${this.filePath}.tmp`

    mkdirSync(directory, { recursive: true })
    writeFileSync(temporary, `${JSON.stringify(this.data, null, 2)}\n`, 'utf8')
    renameSync(temporary, this.filePath)
  }
}
