import AdmZip from 'adm-zip'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { z } from 'zod'
import type { GameInstance, InstanceState } from '@shared/models'
import { instanceLaunchOptionsSchema } from '@shared/schemas'
import { AppError } from '../errors'
import { assertSafeArchivePath } from './archive-path'
import type { InstanceService } from './instances'

const MANIFEST = 'glastra-instance.json'
const MAX_ARCHIVE_BYTES = 2 * 1024 * 1024 * 1024
const archiveManifestSchema = z
  .object({
    format: z.literal('glastra-instance'),
    version: z.literal(1),
    name: z.string().min(1).max(64),
    versionId: z.string().min(1).max(64),
    loader: z.enum(['vanilla', 'fabric', 'neoforge', 'forge']),
    loaderVersion: z.string().min(1).max(64).nullable(),
    launch: instanceLaunchOptionsSchema.optional(),
    autoBackup: z.boolean().optional()
  })
  .strict()

type ArchiveManifest = z.infer<typeof archiveManifestSchema>

/**
 * Exports and imports a single isolated instance. Logs are deliberately omitted:
 * they are large, machine-specific and not part of the user's content.
 */
export class InstanceArchiveService {
  constructor(private readonly instances: InstanceService) {}

  async export(id: string, destination: string): Promise<void> {
    const instance = this.instances.getInstance(id)
    const directory = this.instances.getDirectory(id)
    const zip = new AdmZip()

    zip.addLocalFolder(directory)
    for (const entry of [...zip.getEntries()]) {
      if (entry.entryName === 'logs' || entry.entryName.startsWith('logs/')) {
        zip.deleteFile(entry.entryName)
      }
    }

    zip.addFile(
      MANIFEST,
      Buffer.from(
        JSON.stringify(this.manifest(instance), null, 2),
        'utf8'
      )
    )
    zip.writeZip(destination)
  }

  async import(source: string): Promise<InstanceState> {
    const zip = new AdmZip(await readFile(source))
    const manifestEntry = zip.getEntry(MANIFEST)
    if (!manifestEntry) {
      throw new AppError('VALIDATION', 'This archive is not a Glastra instance.')
    }

    let manifest: ArchiveManifest
    try {
      manifest = archiveManifestSchema.parse(JSON.parse(manifestEntry.getData().toString('utf8')))
    } catch {
      throw new AppError('VALIDATION', 'The instance manifest is invalid or unsupported.')
    }

    if (manifest.loader !== 'vanilla' && !manifest.loaderVersion) {
      throw new AppError('VALIDATION', 'The instance manifest is missing its loader version.')
    }

    const name = this.instances.nextAvailableName(manifest.name)
    const state = await this.instances.create({
      name,
      versionId: manifest.versionId,
      loader: manifest.loader,
      loaderVersion: manifest.loaderVersion
    })
    const id = state.activeInstanceId
    if (!id) throw new AppError('FS', 'Could not create the imported instance.')

    try {
      if (manifest.launch || manifest.autoBackup !== undefined) {
        await this.instances.update({
          id,
          name,
          versionId: manifest.versionId,
          loader: manifest.loader,
          loaderVersion: manifest.loaderVersion,
          ...(manifest.launch ? { launch: manifest.launch } : {}),
          ...(manifest.autoBackup === undefined ? {} : { autoBackup: manifest.autoBackup })
        })
      }
      await this.extract(zip, this.instances.getDirectory(id))
      return this.instances.getState()
    } catch (error) {
      await this.instances.remove(id).catch(() => undefined)
      throw error
    }
  }

  private async extract(zip: AdmZip, directory: string): Promise<void> {
    let total = 0
    await mkdir(directory, { recursive: true })

    for (const entry of zip.getEntries()) {
      if (entry.isDirectory || entry.entryName === MANIFEST) continue
      const relative = assertSafeArchivePath(entry.entryName)
      const destination = path.resolve(directory, relative)
      if (destination !== directory && !destination.startsWith(`${directory}${path.sep}`)) {
        throw new AppError('VALIDATION', 'The archive contains an unsafe path.')
      }

      const data = entry.getData()
      total += data.length
      if (total > MAX_ARCHIVE_BYTES) {
        throw new AppError('VALIDATION', 'The instance archive is too large.')
      }

      await mkdir(path.dirname(destination), { recursive: true })
      await writeFile(destination, data)
    }
  }

  private manifest(instance: GameInstance): ArchiveManifest {
    return {
      format: 'glastra-instance',
      version: 1,
      name: instance.name,
      versionId: instance.versionId,
      loader: instance.loader,
      loaderVersion: instance.loaderVersion,
      ...(instance.launch ? { launch: instance.launch } : {}),
      ...(instance.autoBackup === undefined ? {} : { autoBackup: instance.autoBackup })
    }
  }

  }
