import { existsSync } from 'node:fs'
import { mkdir, readFile, rm, stat, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { nativeImage } from 'electron'
import { AppError } from '../errors'
import type { InstanceService } from './instances'
import type { AppPaths } from './paths'

const MAX_SOURCE_BYTES = 30 * 1024 * 1024
const COVER_MAX_WIDTH = 960
const BACKGROUND_MAX_WIDTH = 1920
const JPEG_QUALITY = 82
const COVER_FILE = 'cover.jpg'
const BACKGROUND_FILE = 'custom-background.jpg'

/**
 * Stores user-picked images (instance covers and the launcher background).
 * Electron's nativeImage reads PNG and JPEG sources; they are normalised to
 * JPEG at a bounded width so the renderer can consume them as compact data
 * URLs without touching the filesystem.
 */
export class MediaAssetService {
  constructor(
    private readonly paths: AppPaths,
    private readonly instances: InstanceService
  ) {}

  hasCustomBackground(): boolean {
    return existsSync(this.backgroundPath())
  }

  async customBackground(): Promise<string | null> {
    return this.readDataUrl(this.backgroundPath())
  }

  async setCustomBackground(sourcePath: string): Promise<string> {
    await this.writeImage(sourcePath, this.backgroundPath(), BACKGROUND_MAX_WIDTH)
    const dataUrl = await this.customBackground()
    if (!dataUrl) throw new AppError('FS', 'Could not save the background image.')
    return dataUrl
  }

  async clearCustomBackground(): Promise<void> {
    await rm(this.backgroundPath(), { force: true })
  }

  async instanceCover(instanceId: string): Promise<string | null> {
    return this.readDataUrl(this.coverPath(instanceId))
  }

  async setInstanceCover(instanceId: string, sourcePath: string): Promise<string> {
    await this.writeImage(sourcePath, this.coverPath(instanceId), COVER_MAX_WIDTH)
    const dataUrl = await this.instanceCover(instanceId)
    if (!dataUrl) throw new AppError('FS', 'Could not save the instance cover.')
    return dataUrl
  }

  async clearInstanceCover(instanceId: string): Promise<void> {
    await rm(this.coverPath(instanceId), { force: true })
  }

  private backgroundPath(): string {
    return path.join(this.paths.userData, BACKGROUND_FILE)
  }

  private coverPath(instanceId: string): string {
    return path.join(this.instances.getDirectory(instanceId), COVER_FILE)
  }

  private async readDataUrl(filePath: string): Promise<string | null> {
    try {
      const data = await readFile(filePath)
      return data.length > 0 ? `data:image/jpeg;base64,${data.toString('base64')}` : null
    } catch {
      return null
    }
  }

  private async writeImage(
    sourcePath: string,
    destination: string,
    maxWidth: number
  ): Promise<void> {
    const info = await stat(sourcePath).catch(() => null)
    if (!info || !info.isFile()) {
      throw new AppError('VALIDATION', 'The selected image no longer exists.')
    }
    if (info.size > MAX_SOURCE_BYTES) {
      throw new AppError('VALIDATION', 'That image is too large (maximum 30 MB).')
    }

    let image = nativeImage.createFromPath(sourcePath)
    if (image.isEmpty()) {
      throw new AppError('VALIDATION', 'That file is not a supported image.')
    }
    const size = image.getSize()
    if (size.width > maxWidth) {
      image = image.resize({ width: maxWidth, quality: 'good' })
    }
    const jpeg = image.toJPEG(JPEG_QUALITY)
    if (jpeg.length === 0) {
      throw new AppError('VALIDATION', 'Could not convert that image.')
    }

    await mkdir(path.dirname(destination), { recursive: true })
    await writeFile(destination, jpeg)
  }
}