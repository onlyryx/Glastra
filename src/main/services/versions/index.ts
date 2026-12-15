import { net } from 'electron'
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import path from 'node:path'
import {
  MANIFEST_CACHE_FILE,
  MANIFEST_CACHE_TTL_MS,
  MANIFEST_FETCH_TIMEOUT_MS,
  VERSION_MANIFEST_URL
} from '@shared/constants'
import type { VersionManifest } from '@shared/models'
import { AppError } from '../../errors'
import { logger } from '../logger'
import { BMCLAPI_MANIFEST_URL, downloadCandidates, type DownloadSource } from '../mirror'
import { normalizeManifest } from './manifest'

interface ManifestCache {
  fetchedAt: number
  raw: unknown
}

export class VersionService {
  private readonly cachePath: string
  private inFlight: Promise<VersionManifest> | null = null

  constructor(
    cacheDirectory: string,
    private readonly appVersion: string,
    private readonly getSource: () => DownloadSource = () => 'auto'
  ) {
    this.cachePath = path.join(cacheDirectory, MANIFEST_CACHE_FILE)
  }

  getManifest(options: { force?: boolean } = {}): Promise<VersionManifest> {
    if (this.inFlight) return this.inFlight

    const request = this.load(options.force === true).finally(() => {
      this.inFlight = null
    })

    this.inFlight = request
    return request
  }

  private async load(force: boolean): Promise<VersionManifest> {
    const cached = await this.readCache()
    const cacheIsFresh =
      cached !== null && Date.now() - cached.fetchedAt < MANIFEST_CACHE_TTL_MS

    if (cached && cacheIsFresh && !force) {
      return normalizeManifest(cached.raw, cached.fetchedAt, false)
    }

    try {
      const raw = await this.fetchManifest()
      const fetchedAt = Date.now()
      await this.writeCache({ fetchedAt, raw })
      logger.info('Minecraft version manifest updated', { fetchedAt })
      return normalizeManifest(raw, fetchedAt, false)
    } catch (error) {
      logger.warn('Version manifest request failed', { error })

      if (cached) {
        try {
          return normalizeManifest(cached.raw, cached.fetchedAt, true)
        } catch {
          // A corrupt cache should not mask the network failure below.
        }
      }

      throw new AppError(
        'NETWORK',
        error instanceof Error
          ? `Could not reach the Minecraft version service: ${error.message}`
          : 'Could not reach the Minecraft version service.'
      )
    }
  }

  private async fetchManifest(): Promise<unknown> {
    const candidates = downloadCandidates(
      VERSION_MANIFEST_URL,
      BMCLAPI_MANIFEST_URL,
      this.getSource()
    )
    let lastError: unknown = null

    for (const url of candidates) {
      const controller = new AbortController()
      const timer = setTimeout(() => controller.abort(), MANIFEST_FETCH_TIMEOUT_MS)

      try {
        const response = await net.fetch(url, {
          signal: controller.signal,
          headers: {
            Accept: 'application/json',
            'User-Agent': `Glastra/${this.appVersion}`
          }
        })

        if (!response.ok) {
          lastError = new Error(`HTTP ${response.status}`)
          continue
        }

        return await response.json()
      } catch (error) {
        lastError = error
      } finally {
        clearTimeout(timer)
      }
    }

    throw lastError instanceof Error ? lastError : new Error('Version manifest unavailable')
  }

  private async readCache(): Promise<ManifestCache | null> {
    try {
      const content = await readFile(this.cachePath, 'utf8')
      const parsed: unknown = JSON.parse(content)

      if (
        typeof parsed !== 'object' ||
        parsed === null ||
        typeof (parsed as ManifestCache).fetchedAt !== 'number' ||
        !Number.isFinite((parsed as ManifestCache).fetchedAt)
      ) {
        return null
      }

      return parsed as ManifestCache
    } catch {
      return null
    }
  }

  private async writeCache(cache: ManifestCache): Promise<void> {
    const directory = path.dirname(this.cachePath)
    const temporary = `${this.cachePath}.tmp`

    try {
      await mkdir(directory, { recursive: true })
      await writeFile(temporary, JSON.stringify(cache), 'utf8')
      await rename(temporary, this.cachePath)
    } catch (error) {
      logger.warn('Could not write the version manifest cache', { error })
    }
  }
}
