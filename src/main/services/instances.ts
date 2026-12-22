import { randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { cp, mkdir, rename as renameFile, rm, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { z } from 'zod'
import type {
  CreateInstanceInput,
  GameInstance,
  InstanceLaunchOptions,
  InstanceState,
  RenameInstanceInput,
  UpdateInstanceInput
} from '@shared/models'
import { AppError } from '../errors'

const VERSION_ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._-]*$/
const LOADER_VERSION_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._+-]*$/

const instanceSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1).max(32),
  versionId: z.string().min(1).max(64),
  loader: z.enum(['vanilla', 'fabric', 'neoforge', 'forge']).default('vanilla'),
  loaderVersion: z.string().min(1).max(64).nullable().default(null),
  createdAt: z.number(),
  lastPlayedAt: z.number().nullable(),
  quick: z.boolean().optional(),
  launch: z
    .object({
      memoryMb: z.number().int().min(512).max(32768).optional(),
      windowWidth: z.number().int().min(640).max(7680).optional(),
      windowHeight: z.number().int().min(480).max(4320).optional(),
      javaPath: z.string().min(1).max(4096).optional()
    })
    .optional(),
  autoBackup: z.boolean().optional()
})

const instanceFileSchema = z.object({
  schemaVersion: z.literal(1),
  instances: z.array(instanceSchema).max(100),
  activeInstanceId: z.string().nullable()
})

type InstanceFile = z.infer<typeof instanceFileSchema>

const INSTANCE_FOLDERS = ['saves', 'mods', 'resourcepacks', 'shaderpacks', 'config', 'logs']
const MAX_NAME_LENGTH = 32

function cleanLaunchOptions(value: InstanceLaunchOptions | undefined): InstanceLaunchOptions | undefined {
  if (!value) return undefined
  const result: InstanceLaunchOptions = {}
  if (typeof value.memoryMb === 'number') result.memoryMb = value.memoryMb
  if (typeof value.windowWidth === 'number') result.windowWidth = value.windowWidth
  if (typeof value.windowHeight === 'number') result.windowHeight = value.windowHeight
  if (typeof value.javaPath === 'string' && value.javaPath.trim()) {
    result.javaPath = value.javaPath.trim()
  }
  return Object.keys(result).length > 0 ? result : undefined
}

export class InstanceService {
  private data: InstanceFile

  constructor(
    private readonly filePath: string,
    private readonly instancesRoot: string
  ) {
    this.data = this.load()
  }

  getState(): InstanceState {
    return {
      instances: this.data.instances.map((instance) => ({ ...instance })),
      activeInstanceId: this.data.activeInstanceId
    }
  }

  getInstance(id: string): GameInstance {
    const instance = this.data.instances.find((candidate) => candidate.id === id)
    if (!instance) throw new AppError('NOT_FOUND', 'The selected instance no longer exists.')
    return { ...instance }
  }

  getDirectory(id: string): string {
    this.getInstance(id)
    return path.join(this.instancesRoot, id)
  }

  async create(input: CreateInstanceInput): Promise<InstanceState> {
    const name = this.normaliseName(input.name)
    this.assertVersionId(input.versionId)
    this.assertNameAvailable(name)
    this.assertCapacity()

    const loader = input.loader ?? 'vanilla'
    const loaderVersion = loader === 'vanilla' ? null : input.loaderVersion?.trim() ?? ''
    if (loader !== 'vanilla' && !LOADER_VERSION_PATTERN.test(loaderVersion ?? '')) {
      throw new AppError('VALIDATION', 'Choose a loader version.')
    }

    const instance: GameInstance = {
      id: randomUUID(),
      name,
      versionId: input.versionId,
      loader,
      loaderVersion,
      createdAt: Date.now(),
      lastPlayedAt: null,
      autoBackup: true
    }

    const directory = path.join(this.instancesRoot, instance.id)
    await mkdir(directory, { recursive: true })
    await Promise.all(
      INSTANCE_FOLDERS.map((folder) => mkdir(path.join(directory, folder), { recursive: true }))
    )

    this.data.instances.push(instance)
    this.data.activeInstanceId = instance.id
    await this.persist()
    return this.getState()
  }

  /**
   * Returns the isolated vanilla instance used when a plain game version is
   * launched from Home / Quick Join. Reuses one instance per version so saves
   * and mods stay together instead of being written into the shared game or
   * official `.minecraft` directory.
   */
  async ensureQuick(versionId: string): Promise<{ state: InstanceState; instance: GameInstance }> {
    this.assertVersionId(versionId)

    const existing = this.data.instances.find(
      (instance) =>
        instance.quick === true &&
        instance.versionId === versionId &&
        instance.loader === 'vanilla' &&
        instance.loaderVersion === null
    )
    if (existing) {
      this.data.activeInstanceId = existing.id
      await this.persist()
      return { state: this.getState(), instance: { ...existing } }
    }

    this.assertCapacity()
    const name = this.nextAvailableName(versionId)
    const instance: GameInstance = {
      id: randomUUID(),
      name,
      versionId,
      loader: 'vanilla',
      loaderVersion: null,
      createdAt: Date.now(),
      lastPlayedAt: null,
      quick: true,
      autoBackup: true
    }
    const directory = path.join(this.instancesRoot, instance.id)
    await mkdir(directory, { recursive: true })
    await Promise.all(
      INSTANCE_FOLDERS.map((folder) => mkdir(path.join(directory, folder), { recursive: true }))
    )

    this.data.instances.push(instance)
    this.data.activeInstanceId = instance.id
    await this.persist()
    return { state: this.getState(), instance: { ...instance } }
  }

  /**
   * Returns `requested` when it is free, otherwise appends ` (2)`, ` (3)` …
   * This keeps imports and duplicates from failing on a name collision.
   */
  nextAvailableName(requested: string): string {
    const trimmed = requested.trim()
    const base = (trimmed || 'Instance').slice(0, MAX_NAME_LENGTH)
    const names = new Set(
      this.data.instances.map((instance) => instance.name.toLowerCase())
    )
    if (!names.has(base.toLowerCase())) return base

    for (let index = 2; index < 1000; index += 1) {
      const suffix = ` (${index})`
      const candidate = `${base.slice(0, MAX_NAME_LENGTH - suffix.length)}${suffix}`
      if (!names.has(candidate.toLowerCase())) return candidate
    }
    throw new AppError('VALIDATION', 'Too many instances with the same name.')
  }

  async duplicate(id: string): Promise<InstanceState> {
    const source = this.getInstance(id)
    this.assertCapacity()

    const instance: GameInstance = {
      id: randomUUID(),
      name: this.nextAvailableName(`${source.name} copy`),
      versionId: source.versionId,
      loader: source.loader,
      loaderVersion: source.loaderVersion,
      createdAt: Date.now(),
      lastPlayedAt: null,
      ...(source.launch ? { launch: { ...source.launch } } : {}),
      ...(source.autoBackup === undefined ? {} : { autoBackup: source.autoBackup })
    }

    const sourceDirectory = this.getDirectory(id)
    const directory = path.join(this.instancesRoot, instance.id)
    await mkdir(directory, { recursive: true })
    try {
      await cp(sourceDirectory, directory, {
        recursive: true,
        force: true,
        errorOnExist: false,
        filter: (source) => path.basename(source) !== 'logs'
      })
    } catch (error) {
      await rm(directory, { recursive: true, force: true })
      throw new AppError('FS', `Could not duplicate the instance: ${(error as Error).message}`)
    }

    await Promise.all(
      INSTANCE_FOLDERS.map((folder) => mkdir(path.join(directory, folder), { recursive: true }))
    )

    this.data.instances.push(instance)
    this.data.activeInstanceId = instance.id
    await this.persist()
    return this.getState()
  }

  async rename(input: RenameInstanceInput): Promise<InstanceState> {
    const instance = this.findIndex(input.id)
    const name = this.normaliseName(input.name)
    this.assertNameAvailable(name, input.id)
    this.data.instances[instance]! = { ...this.data.instances[instance]!, name }
    await this.persist()
    return this.getState()
  }

  /**
   * Changes the instance name, Minecraft version and loader. Installed content
   * is intentionally untouched: the caller warns that mods may no longer match.
   */
  async update(input: UpdateInstanceInput): Promise<InstanceState> {
    const index = this.findIndex(input.id)
    const name = this.normaliseName(input.name)
    this.assertNameAvailable(name, input.id)
    this.assertVersionId(input.versionId)

    const loader = input.loader
    const loaderVersion = loader === 'vanilla' ? null : (input.loaderVersion ?? '').trim()
    if (loader !== 'vanilla' && !LOADER_VERSION_PATTERN.test(loaderVersion ?? '')) {
      throw new AppError('VALIDATION', 'Choose a loader version.')
    }

    const updated: GameInstance = {
      ...this.data.instances[index]!,
      name,
      versionId: input.versionId,
      loader,
      loaderVersion
    }
    if (input.launch !== undefined) {
      const launch = cleanLaunchOptions(input.launch)
      if (launch) updated.launch = launch
      else delete updated.launch
    }
    if (input.autoBackup !== undefined) updated.autoBackup = input.autoBackup
    this.data.instances[index] = updated
    await this.persist()
    return this.getState()
  }

  async remove(id: string): Promise<InstanceState> {
    const index = this.findIndex(id)
    const directory = path.join(this.instancesRoot, id)

    this.data.instances.splice(index, 1)
    if (this.data.activeInstanceId === id) {
      this.data.activeInstanceId = this.data.instances[0]?.id ?? null
    }

    await rm(directory, { recursive: true, force: true })
    await this.persist()
    return this.getState()
  }

  async setActive(id: string | null): Promise<InstanceState> {
    if (id === null) {
      // Plain-version launches have no instance context; clearing the active
      // instance lets Home fall back to the selected game version.
      this.data.activeInstanceId = null
    } else {
      this.findIndex(id)
      this.data.activeInstanceId = id
    }
    await this.persist()
    return this.getState()
  }

  async touch(id: string): Promise<void> {
    const index = this.findIndex(id)
    this.data.instances[index] = {
      ...this.data.instances[index]!,
      lastPlayedAt: Date.now()
    }
    this.data.activeInstanceId = id
    await this.persist()
  }

  private findIndex(id: string): number {
    const index = this.data.instances.findIndex((instance) => instance.id === id)
    if (index === -1) throw new AppError('NOT_FOUND', 'The selected instance no longer exists.')
    return index
  }

  private normaliseName(value: string): string {
    const name = value.trim()
    if (name.length === 0 || name.length > MAX_NAME_LENGTH) {
      throw new AppError('VALIDATION', `Instance name must be 1-${MAX_NAME_LENGTH} characters.`)
    }
    return name
  }

  private assertVersionId(versionId: string): void {
    if (!VERSION_ID_PATTERN.test(versionId)) {
      throw new AppError('VALIDATION', 'Invalid Minecraft version id.')
    }
  }

  private assertNameAvailable(name: string, exceptId?: string): void {
    const duplicate = this.data.instances.some(
      (instance) =>
        instance.id !== exceptId && instance.name.toLowerCase() === name.toLowerCase()
    )
    if (duplicate) throw new AppError('VALIDATION', 'An instance with that name already exists.')
  }

  private assertCapacity(): void {
    if (this.data.instances.length >= 100) {
      throw new AppError('VALIDATION', 'Glastra supports up to 100 instances.')
    }
  }

  private load(): InstanceFile {
    try {
      const raw: unknown = JSON.parse(readFileSync(this.filePath, 'utf8'))
      const parsed = instanceFileSchema.safeParse(raw)
      if (parsed.success) {
        // `null` is a real state (plain-version launch target). Only repair an
        // id that points to an instance which no longer exists.
        const activeInstanceId =
          parsed.data.activeInstanceId === null ||
          parsed.data.instances.some((instance) => instance.id === parsed.data.activeInstanceId)
            ? parsed.data.activeInstanceId
            : (parsed.data.instances[0]?.id ?? null)

        return { ...parsed.data, activeInstanceId }
      }
    } catch {
      // Missing or corrupt stores start empty.
    }

    return { schemaVersion: 1, instances: [], activeInstanceId: null }
  }

  private async persist(): Promise<void> {
    const directory = path.dirname(this.filePath)
    const temporary = `${this.filePath}.tmp`
    await mkdir(directory, { recursive: true })
    await writeFile(temporary, `${JSON.stringify(this.data, null, 2)}\n`, 'utf8')
    await renameFile(temporary, this.filePath)
  }
}
