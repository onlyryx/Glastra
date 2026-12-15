import { createHash } from 'node:crypto'
import { open, rm } from 'node:fs/promises'
import path from 'node:path'
import {
  abortError,
  errorMessage,
  isAbortError,
  MinecraftEngineError,
  throwIfAborted
} from './errors'
import {
  ensureDirectory,
  fileSize,
  replaceFileAtomic,
  sha1File
} from './files'
import { downloadCandidates, type DownloadSource } from '../mirror'

export const DEFAULT_DOWNLOAD_CONCURRENCY = 8
export const DOWNLOAD_ATTEMPTS = 3

const SHA1_PATTERN = /^[a-f0-9]{40}$/i
const RETRY_BASE_DELAY_MS = 250

export interface DownloadSpec {
  url: string
  /** Absolute destination path. */
  destination: string
  /** Optional mirror endpoint for this exact file (semantic mirrors). */
  mirrorUrl?: string
  sha1?: string
  size?: number
  /** Short display label used in progress details and errors. */
  label?: string
}

export interface DownloadBatchOptions {
  fetchImpl?: typeof fetch
  signal?: AbortSignal
  concurrency?: number
  force?: boolean
  userAgent?: string
  source?: DownloadSource
  onFileSettled?: (completed: number, total: number, spec: DownloadSpec) => void
}

/**
 * Downloads a batch of files with bounded concurrency, resumable-by-skip
 * semantics, atomic `.part` files and three attempts per file.
 */
export async function downloadFiles(
  specs: readonly DownloadSpec[],
  options: DownloadBatchOptions = {}
): Promise<void> {
  throwIfAborted(options.signal)
  const concurrency = normalizeConcurrency(options.concurrency)
  validateSpecs(specs)

  // Guard against duplicate destinations (which can happen with overlapping
  // library entries). Two writers to the same .part file would corrupt it.
  const unique = new Map<string, DownloadSpec>()
  for (const spec of specs) {
    const key = path.resolve(spec.destination)
    if (!unique.has(key)) unique.set(key, spec)
  }
  const queue = [...unique.values()]
  if (queue.length === 0) return

  let nextIndex = 0
  let completed = 0
  let failure: { error: unknown } | null = null

  const worker = async (): Promise<void> => {
    while (failure === null) {
      throwIfAborted(options.signal)
      const index = nextIndex
      nextIndex += 1
      if (index >= queue.length) return

      const spec = queue[index]!
      try {
        const upToDate = await isUpToDate(spec, options.force === true)
        if (!upToDate) {
          await downloadOne(spec, options)
        }
        completed += 1
        options.onFileSettled?.(completed, queue.length, spec)
      } catch (error) {
        if (failure === null) failure = { error }
        return
      }
    }
  }

  const workers = Array.from(
    { length: Math.min(concurrency, queue.length) },
    () => worker()
  )
  await Promise.all(workers)

  const settledFailure = failure as { error: unknown } | null
  if (settledFailure !== null) {
    throw settledFailure.error
  }
  throwIfAborted(options.signal)
}

export function validateDownloadUrl(value: string): void {
  let url: URL
  try {
    url = new URL(value)
  } catch {
    throw new MinecraftEngineError(
      'DOWNLOAD',
      `Invalid download URL: ${JSON.stringify(value)}.`
    )
  }

  if (url.protocol !== 'https:') {
    throw new MinecraftEngineError(
      'DOWNLOAD',
      `Unsupported download URL protocol: ${url.protocol}. Only HTTPS is allowed.`
    )
  }
}

async function downloadOne(
  spec: DownloadSpec,
  options: DownloadBatchOptions
): Promise<void> {
  let lastError: unknown
  const candidates = downloadCandidates(
    spec.url,
    spec.mirrorUrl ?? null,
    options.source ?? 'auto'
  )

  for (let attempt = 1; attempt <= DOWNLOAD_ATTEMPTS; attempt += 1) {
    throwIfAborted(options.signal)

    const url = candidates[(attempt - 1) % candidates.length]!
    try {
      await downloadAttempt(spec, options, url)
      return
    } catch (error) {
      lastError = error
      if (options.signal?.aborted) throw abortError(options.signal)
      if (isAbortError(error)) throw error
      if (attempt < DOWNLOAD_ATTEMPTS) {
        await delay(RETRY_BASE_DELAY_MS * 2 ** (attempt - 1), options.signal)
      }
    }
  }

  const label = spec.label ?? path.basename(spec.destination)
  throw new MinecraftEngineError(
    'DOWNLOAD',
    `Could not download ${label} after ${DOWNLOAD_ATTEMPTS} attempts: ${errorMessage(lastError)}.`,
    { cause: lastError }
  )
}

async function downloadAttempt(
  spec: DownloadSpec,
  options: DownloadBatchOptions,
  url: string
): Promise<void> {
  const part = `${spec.destination}.part`
  await ensureDirectory(path.dirname(spec.destination))
  await rmPart(part)

  const fetchImpl = options.fetchImpl ?? globalThis.fetch
  let response: Response
  try {
    response = await fetchImpl(url, {
      method: 'GET',
      redirect: 'follow',
      signal: options.signal,
      headers: {
        Accept: '*/*',
        'User-Agent': options.userAgent ?? 'Glastra/0.1.0'
      }
    })
  } catch (error) {
    if (options.signal?.aborted) throw abortError(options.signal)
    throw new MinecraftEngineError(
      'DOWNLOAD',
      `Request failed for ${url}: ${errorMessage(error)}.`,
      { cause: error }
    )
  }

  if (!response.ok) {
    if (response.body) await response.body.cancel().catch(() => undefined)
    throw new MinecraftEngineError(
      'DOWNLOAD',
      `HTTP ${response.status} ${response.statusText} for ${url}.`
    )
  }

  let moved = false
  let handle: Awaited<ReturnType<typeof open>> | undefined
  let reader: ReadableStreamDefaultReader<Uint8Array> | undefined
  try {
    handle = await open(part, 'w')
    const hash = createHash('sha1')
    let bytes = 0

    const writeChunk = async (chunk: Uint8Array): Promise<void> => {
      if (chunk.length === 0) return
      hash.update(chunk)
      bytes += chunk.length
      let offset = 0
      while (offset < chunk.length) {
        const result = await handle!.write(chunk, offset, chunk.length - offset)
        if (result.bytesWritten <= 0) {
          throw new MinecraftEngineError(
            'FILESYSTEM',
            `Could not make progress writing ${part}.`
          )
        }
        offset += result.bytesWritten
      }
    }

    if (response.body) {
      reader = response.body.getReader()
      while (true) {
        throwIfAborted(options.signal)
        const { done, value } = await reader.read()
        if (done) break
        if (value) await writeChunk(value)
      }
    } else {
      await writeChunk(new Uint8Array(await response.arrayBuffer()))
    }

    if (spec.size !== undefined && bytes !== spec.size) {
      throw new MinecraftEngineError(
        'DOWNLOAD',
        `Size mismatch for ${spec.url}: expected ${spec.size} bytes, received ${bytes}.`
      )
    }

    const digest = hash.digest('hex')
    if (spec.sha1 !== undefined && digest !== spec.sha1.toLowerCase()) {
      throw new MinecraftEngineError(
        'DOWNLOAD',
        `SHA-1 mismatch for ${spec.url}: expected ${spec.sha1}, received ${digest}.`
      )
    }

    await handle.close()
    handle = undefined
    await replaceFileAtomic(part, spec.destination)
    moved = true
  } catch (error) {
    if (options.signal?.aborted) throw abortError(options.signal)
    throw error
  } finally {
    if (reader) {
      try {
        await reader.cancel()
      } catch {
        // The stream may already be closed or errored.
      }
      reader.releaseLock()
    }
    if (handle) await handle.close().catch(() => undefined)
    if (!moved) await rmPart(part)
  }
}

async function isUpToDate(spec: DownloadSpec, force: boolean): Promise<boolean> {
  if (force) return false

  const destinationSize = await fileSize(spec.destination)
  if (destinationSize === null) return false
  if (spec.size !== undefined) return destinationSize === spec.size
  if (spec.sha1 !== undefined) {
    try {
      return (await sha1File(spec.destination)).toLowerCase() === spec.sha1.toLowerCase()
    } catch {
      return false
    }
  }

  // Fallback Maven downloads (legacy/custom libraries) carry no checksum. A
  // non-empty existing jar is the only available skip signal.
  return destinationSize > 0
}

function validateSpecs(specs: readonly DownloadSpec[]): void {
  for (const spec of specs) {
    validateDownloadUrl(spec.url)
    if (spec.mirrorUrl !== undefined) validateDownloadUrl(spec.mirrorUrl)
    if (typeof spec.destination !== 'string' || spec.destination.length === 0) {
      throw new MinecraftEngineError('DOWNLOAD', 'Download destination must be a non-empty path.')
    }
    if (spec.size !== undefined && (!Number.isSafeInteger(spec.size) || spec.size < 0)) {
      throw new MinecraftEngineError(
        'DOWNLOAD',
        `Invalid expected size for ${spec.url}.`
      )
    }
    if (spec.sha1 !== undefined && !SHA1_PATTERN.test(spec.sha1)) {
      throw new MinecraftEngineError(
        'DOWNLOAD',
        `Invalid expected SHA-1 for ${spec.url}.`
      )
    }
  }
}

function normalizeConcurrency(value: number | undefined): number {
  if (value === undefined) return DEFAULT_DOWNLOAD_CONCURRENCY
  if (!Number.isSafeInteger(value) || value <= 0) {
    throw new MinecraftEngineError(
      'DOWNLOAD',
      'Download concurrency must be a positive integer.'
    )
  }
  return Math.min(value, 32)
}

function delay(milliseconds: number, signal?: AbortSignal): Promise<void> {
  throwIfAborted(signal)

  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort)
      resolve()
    }, milliseconds)

    const onAbort = (): void => {
      clearTimeout(timer)
      signal?.removeEventListener('abort', onAbort)
      reject(abortError(signal))
    }

    signal?.addEventListener('abort', onAbort, { once: true })
  })
}

async function rmPart(part: string): Promise<void> {
  await rm(part, { force: true }).catch(() => undefined)
}
