import { randomBytes } from 'node:crypto'
import type { FileHandle } from 'node:fs/promises'
import {
  chmod,
  cp,
  lstat,
  mkdir,
  open,
  readFile,
  readdir,
  rename,
  rm,
  stat,
  writeFile
} from 'node:fs/promises'
import path from 'node:path'
import AdmZip from 'adm-zip'

/**
 * Progress reported while a Temurin runtime is downloaded and installed.
 *
 * Download progress occupies 0-85%, extraction/installation 85-100%, and the
 * final event always has stage `complete` and percent 100.
 */
export interface JavaProvisionProgress {
  stage: 'download' | 'extract' | 'complete'
  percent: number
  receivedBytes?: number
  totalBytes?: number
  detail?: string
}

export interface ProvisionOptions {
  runtimeRoot: string
  requiredMajor?: number
  fetchImpl?: typeof fetch
  onProgress?: (progress: JavaProvisionProgress) => void
  force?: boolean
  signal?: AbortSignal
}

export interface ProvisionedJava {
  /** Absolute path to bin/java (or bin/java.exe on Windows). */
  path: string
  major: number
  vendor: string
  /** Absolute path to the installed runtime directory under runtimeRoot. */
  versionDir: string
}

const DEFAULT_REQUIRED_MAJOR = 21
const TEMURIN_VENDOR = 'Eclipse Temurin'
const MARKER_FILENAME = 'glastra-runtime.json'
const DOWNLOAD_PERCENT_LIMIT = 85
const PROGRESS_THROTTLE_MS = 100
const MAX_DOWNLOAD_ATTEMPTS = 3
const RETRY_BASE_DELAY_MS = 500
const MAX_JAVA_SEARCH_DEPTH = 6
const MAX_JAVA_SEARCH_DIRECTORIES = 5000

type FetchLike = typeof fetch
type ReportDownload = (received: number, total: number | undefined, complete: boolean) => void
type ProgressReporter = (progress: JavaProvisionProgress, force?: boolean) => void
type ArchiveFormat = 'zip' | 'tar.gz' | 'unknown'

interface JavaLocation {
  home: string
  path: string
}

interface InspectedRuntime {
  runtime: ProvisionedJava
  installedAt: number
}

interface RuntimeMarker {
  major: number
  vendor: string
  source: string
  installedAt: string
}

type MarkerRead =
  | { status: 'missing' }
  | { status: 'invalid' }
  | { status: 'valid'; major: unknown; installedAt: unknown }

interface DownloadRequest {
  url: string
  archivePath: string
  partialPath: string
  fetchImpl?: FetchLike
  signal?: AbortSignal
  report: ReportDownload
}

class HttpStatusError extends Error {
  readonly status: number

  constructor(status: number, url: string) {
    super(`Failed to download the Java runtime: HTTP ${status} from ${url}`)
    this.name = 'HttpStatusError'
    this.status = status
  }
}

/** Maps Node's platform identifiers to Adoptium's OS slug. */
export function platformSlug(platform: NodeJS.Platform): 'windows' | 'mac' | 'linux' {
  if (platform === 'win32') return 'windows'
  if (platform === 'darwin') return 'mac'
  return 'linux'
}

/** Maps Node's architecture identifiers to Adoptium's architecture slug. */
export function archSlug(arch: string): 'x64' | 'aarch64' | 'x86' {
  switch (arch.trim().toLowerCase()) {
    case 'x64':
    case 'amd64':
      return 'x64'
    case 'arm64':
    case 'aarch64':
      return 'aarch64'
    case 'ia32':
    case 'x86':
      return 'x86'
    default:
      throw new TypeError(`Unsupported CPU architecture for Temurin: ${arch}`)
  }
}

/** Builds the latest-GA Temurin JRE download URL for a feature release. */
export function adoptiumUrl(major: number, platform: NodeJS.Platform, arch: string): string {
  const os = platformSlug(platform)
  const cpu = archSlug(arch)
  return `https://api.adoptium.net/v3/binary/latest/${major}/ga/${os}/${cpu}/jre/hotspot/normal/eclipse`
}

/**
 * Returns true when an archive entry name can be extracted without escaping
 * the destination directory. Both POSIX and Windows separators are handled.
 */
export function isSafeArchivePath(entryPath: string): boolean {
  if (typeof entryPath !== 'string' || entryPath.length === 0) return false
  if (entryPath.includes('\0')) return false

  const normalised = entryPath.replace(/\\/g, '/')
  if (normalised.startsWith('/')) return false
  if (/^[A-Za-z]:/.test(normalised)) return false

  const segments = normalised.split('/')
  return segments.every((segment) => segment !== '..')
}

/**
 * Finds the newest valid portable Temurin runtime for `major` below
 * `runtimeRoot`. A marker file is preferred, but a directory with the expected
 * name and a real java executable is accepted when the marker is absent or
 * unreadable. Returns null when nothing usable exists.
 */
export async function findProvisionedJava(
  runtimeRoot: string,
  major: number
): Promise<ProvisionedJava | null> {
  if (typeof runtimeRoot !== 'string' || runtimeRoot.trim().length === 0) return null
  if (!Number.isSafeInteger(major) || major <= 0) return null

  const root = path.resolve(runtimeRoot)
  let entries
  try {
    entries = await readdir(root, { withFileTypes: true })
  } catch {
    return null
  }

  const prefix = `temurin-${major}-`
  let best: InspectedRuntime | null = null

  for (const entry of entries) {
    if (!entry.isDirectory() || !entry.name.startsWith(prefix)) continue

    const candidate = await inspectRuntime(path.join(root, entry.name), major, true)
    if (!candidate) continue

    const isNewer =
      best === null ||
      candidate.installedAt > best.installedAt ||
      (candidate.installedAt === best.installedAt &&
        candidate.runtime.versionDir.localeCompare(best.runtime.versionDir) > 0)

    if (isNewer) best = candidate
  }

  return best?.runtime ?? null
}

/**
 * Downloads (if needed), securely extracts and installs an Eclipse Temurin JRE
 * for the current platform/architecture. Never executes Java; callers should
 * probe/validate the returned executable themselves.
 */
export async function provisionTemurin(options: ProvisionOptions): Promise<ProvisionedJava> {
  if (!options || typeof options !== 'object') {
    throw new TypeError('Provision options are required.')
  }

  if (typeof options.runtimeRoot !== 'string' || options.runtimeRoot.trim().length === 0) {
    throw new TypeError('runtimeRoot must be a non-empty path.')
  }

  const requiredMajor = options.requiredMajor ?? DEFAULT_REQUIRED_MAJOR
  if (!Number.isSafeInteger(requiredMajor) || requiredMajor <= 0) {
    throw new RangeError('requiredMajor must be a positive integer.')
  }

  const runtimeRoot = path.resolve(options.runtimeRoot)
  const os = platformSlug(process.platform)
  const arch = archSlug(process.arch)
  const targetDir = path.join(runtimeRoot, `temurin-${requiredMajor}-${os}-${arch}`)
  const report = createProgressReporter(options.onProgress)
  const signal = options.signal

  assertPathInside(runtimeRoot, targetDir)
  throwIfAborted(signal)

  await mkdir(runtimeRoot, { recursive: true })

  const existing = await inspectRuntime(targetDir, requiredMajor, false)
  if (existing) {
    if (!options.force) {
      report({ stage: 'complete', percent: 100, detail: existing.runtime.path }, true)
      return existing.runtime
    }
  } else if (await pathExists(targetDir) && !options.force) {
    throw new Error(
      `Runtime directory already exists but is not a valid Temurin ${requiredMajor} runtime: ${targetDir}. ` +
        'Pass force to replace it.'
    )
  }

  throwIfAborted(signal)

  const sourceUrl = adoptiumUrl(requiredMajor, process.platform, process.arch)
  const archivePath = `${targetDir}.zip`
  const partialPath = `${archivePath}.part`
  let extractDir: string | undefined

  report({ stage: 'download', percent: 0, detail: 'Downloading Eclipse Temurin JRE' }, true)

  try {
    await downloadArchive({
      url: sourceUrl,
      archivePath,
      partialPath,
      fetchImpl: options.fetchImpl,
      signal,
      report: createDownloadReporter(report)
    })

    throwIfAborted(signal)

    extractDir = path.join(
      runtimeRoot,
      `.extract-${process.pid}-${Date.now()}-${randomBytes(4).toString('hex')}`
    )
    await mkdir(extractDir, { recursive: true })

    report({ stage: 'extract', percent: DOWNLOAD_PERCENT_LIMIT, detail: 'Extracting Temurin JRE' }, true)

    const format = await detectArchiveFormat(archivePath)
    if (format === 'tar.gz') {
      throw new Error(
        'Adoptium served a .tar.gz archive, which is not supported by the zip-only provisioner. ' +
          'This platform needs tar.gz extraction support.'
      )
    }
    if (format !== 'zip') {
      throw new Error('The downloaded Java runtime archive has an unsupported format.')
    }

    await extractZipArchive(archivePath, extractDir, signal)

    throwIfAborted(signal)
    report({ stage: 'extract', percent: 92, detail: 'Locating Java executable' }, true)

    const java = await findJavaExecutable(extractDir)
    if (!java) {
      throw new Error('The downloaded Java runtime does not contain a bin/java executable.')
    }

    if (process.platform !== 'win32') {
      await chmod(java.path, 0o755)
    }

    const relativeHome = path.relative(extractDir, java.home)
    const firstSegment = relativeHome.split(path.sep)[0]
    const sourceRoot = firstSegment ? path.join(extractDir, firstSegment) : extractDir
    const relativeJava = path.relative(sourceRoot, java.path)
    if (!relativeJava || relativeJava.startsWith('..') || path.isAbsolute(relativeJava)) {
      throw new Error('Unable to determine the Java runtime directory layout.')
    }

    const marker: RuntimeMarker = {
      major: requiredMajor,
      vendor: TEMURIN_VENDOR,
      source: sourceUrl,
      installedAt: new Date().toISOString()
    }
    await writeRuntimeMarker(sourceRoot, marker)
    report({ stage: 'extract', percent: 96, detail: 'Installing Temurin JRE' }, true)

    if (await pathExists(targetDir)) {
      if (!options.force) {
        throw new Error(`Refusing to replace an existing runtime without force: ${targetDir}`)
      }
      await removeRuntimeDirectory(runtimeRoot, targetDir)
    }

    await moveDirectory(sourceRoot, targetDir)
    throwIfAborted(signal)

    const installed = await inspectRuntime(targetDir, requiredMajor, false)
    if (!installed) {
      await removeRuntimeDirectory(runtimeRoot, targetDir).catch(() => undefined)
      throw new Error('The provisioned Java runtime could not be verified after installation.')
    }

    report({ stage: 'complete', percent: 100, detail: installed.runtime.path }, true)
    return installed.runtime
  } finally {
    if (extractDir) {
      await rm(extractDir, { recursive: true, force: true, maxRetries: 3, retryDelay: 100 }).catch(
        () => undefined
      )
    }
    await rm(archivePath, { force: true }).catch(() => undefined)
    await rm(partialPath, { force: true }).catch(() => undefined)
  }
}

// ---------------------------------------------------------------------------
// Progress
// ---------------------------------------------------------------------------

function createProgressReporter(
  callback: ((progress: JavaProvisionProgress) => void) | undefined
): ProgressReporter {
  let lastPercent = -1
  let lastEmittedAt = 0

  return (progress, force = false) => {
    if (!callback) return

    const now = Date.now()
    if (!force && now - lastEmittedAt < PROGRESS_THROTTLE_MS) return

    const percent = Math.max(lastPercent, Math.min(100, Math.round(progress.percent)))
    lastPercent = percent
    lastEmittedAt = now

    const emitted: JavaProvisionProgress = { stage: progress.stage, percent }
    if (progress.receivedBytes !== undefined) emitted.receivedBytes = progress.receivedBytes
    if (progress.totalBytes !== undefined) emitted.totalBytes = progress.totalBytes
    if (progress.detail !== undefined) emitted.detail = progress.detail

    try {
      callback(emitted)
    } catch {
      // A progress listener must never break provisioning.
    }
  }
}

function createDownloadReporter(report: ProgressReporter): ReportDownload {
  return (received, total, complete) => {
    const ratio = complete
      ? 1
      : total !== undefined && total > 0
        ? Math.min(1, received / total)
        : 0
    const progress: JavaProvisionProgress = {
      stage: 'download',
      percent: ratio * DOWNLOAD_PERCENT_LIMIT,
      receivedBytes: received
    }
    if (total !== undefined) progress.totalBytes = total
    report(progress, complete)
  }
}

// ---------------------------------------------------------------------------
// Runtime discovery
// ---------------------------------------------------------------------------

function javaRelativeCandidates(): string[] {
  return process.platform === 'win32'
    ? [
        path.join('bin', 'java.exe'),
        path.join('bin', 'java'),
        path.join('Contents', 'Home', 'bin', 'java.exe'),
        path.join('Contents', 'Home', 'bin', 'java')
      ]
    : [
        path.join('bin', 'java'),
        path.join('bin', 'java.exe'),
        path.join('Contents', 'Home', 'bin', 'java'),
        path.join('Contents', 'Home', 'bin', 'java.exe')
      ]
}

async function findJavaInRuntimeDirectory(directory: string): Promise<string | null> {
  for (const relative of javaRelativeCandidates()) {
    const candidate = path.join(directory, relative)
    if (await isRegularFile(candidate)) return candidate
  }
  return null
}

async function inspectRuntime(
  directory: string,
  major: number,
  allowMissingMarker: boolean
): Promise<InspectedRuntime | null> {
  const javaPath = await findJavaInRuntimeDirectory(directory)
  if (!javaPath) return null

  const marker = await readRuntimeMarker(directory)
  let installedAt = 0

  if (marker.status === 'valid') {
    if (typeof marker.major === 'number' && marker.major !== major) return null
    if (typeof marker.major === 'number') {
      installedAt = toTimestamp(marker.installedAt)
    } else if (!allowMissingMarker) {
      return null
    }
  } else if (marker.status === 'invalid' && !allowMissingMarker) {
    return null
  } else if (marker.status === 'missing' && !allowMissingMarker) {
    return null
  }

  if (installedAt <= 0) {
    installedAt = await getMtime(directory)
  }

  return {
    runtime: {
      path: javaPath,
      major,
      vendor: TEMURIN_VENDOR,
      versionDir: directory
    },
    installedAt
  }
}

async function readRuntimeMarker(directory: string): Promise<MarkerRead> {
  let raw: string
  try {
    raw = await readFile(path.join(directory, MARKER_FILENAME), 'utf8')
  } catch {
    return { status: 'missing' }
  }

  try {
    const parsed: unknown = JSON.parse(raw)
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
      return { status: 'invalid' }
    }
    const record = parsed as Record<string, unknown>
    return { status: 'valid', major: record.major, installedAt: record.installedAt }
  } catch {
    return { status: 'invalid' }
  }
}

async function writeRuntimeMarker(directory: string, marker: RuntimeMarker): Promise<void> {
  const markerPath = path.join(directory, MARKER_FILENAME)
  const temporaryPath = `${markerPath}.tmp-${process.pid}-${Date.now()}`

  try {
    await writeFile(temporaryPath, `${JSON.stringify(marker, null, 2)}\n`, 'utf8')
    await rename(temporaryPath, markerPath)
  } finally {
    await rm(temporaryPath, { force: true }).catch(() => undefined)
  }
}

function toTimestamp(value: unknown): number {
  if (typeof value === 'number' && Number.isFinite(value)) return value
  if (typeof value === 'string') {
    const parsed = Date.parse(value)
    if (!Number.isNaN(parsed)) return parsed
  }
  return 0
}

async function getMtime(target: string): Promise<number> {
  try {
    return (await stat(target)).mtimeMs
  } catch {
    return 0
  }
}

async function findJavaExecutable(root: string): Promise<JavaLocation | null> {
  const executableNames =
    process.platform === 'win32' ? ['java.exe', 'java'] : ['java', 'java.exe']
  const queue: Array<{ directory: string; depth: number }> = [{ directory: root, depth: 0 }]
  let visited = 0

  while (queue.length > 0 && visited < MAX_JAVA_SEARCH_DIRECTORIES) {
    const current = queue.shift()
    if (!current) break
    visited += 1

    for (const name of executableNames) {
      const candidate = path.join(current.directory, 'bin', name)
      if (await isRegularFile(candidate)) {
        return { home: current.directory, path: candidate }
      }
    }

    if (current.depth >= MAX_JAVA_SEARCH_DEPTH) continue

    let entries
    try {
      entries = await readdir(current.directory, { withFileTypes: true })
    } catch {
      continue
    }

    for (const entry of entries) {
      if (entry.isDirectory()) {
        queue.push({
          directory: path.join(current.directory, entry.name),
          depth: current.depth + 1
        })
      }
    }
  }

  return null
}

// ---------------------------------------------------------------------------
// Download
// ---------------------------------------------------------------------------

async function downloadArchive(request: DownloadRequest): Promise<void> {
  const doFetch = request.fetchImpl ?? fetch

  for (let attempt = 1; attempt <= MAX_DOWNLOAD_ATTEMPTS; attempt += 1) {
    throwIfAborted(request.signal)
    await rm(request.partialPath, { force: true }).catch(() => undefined)

    try {
      const init: RequestInit = { redirect: 'follow' }
      if (request.signal) init.signal = request.signal
      const response = await doFetch(request.url, init)

      const status = typeof response.status === 'number' ? response.status : 200
      const ok =
        typeof response.ok === 'boolean' ? response.ok : status >= 200 && status < 300

      if (!ok) {
        await cancelResponseBody(response)
        throw new HttpStatusError(status, request.url)
      }

      const headers = response.headers as Headers | undefined
      const total = parseContentLength(
        headers && typeof headers.get === 'function' ? headers.get('content-length') : null
      )
      request.report(0, total, false)

      const handle = await open(request.partialPath, 'w')
      let received = 0
      try {
        received = await writeResponseBody(response, handle, request.signal, (bytes) => {
          request.report(bytes, total, false)
        })
      } finally {
        await handle.close()
      }

      throwIfAborted(request.signal)
      if (received === 0) {
        throw new Error('The downloaded Java runtime archive is empty.')
      }

      await rm(request.archivePath, { force: true })
      await rename(request.partialPath, request.archivePath)
      request.report(received, total ?? received, true)
      return
    } catch (error) {
      await rm(request.partialPath, { force: true }).catch(() => undefined)

      if (request.signal?.aborted) throw abortError(request.signal)
      if (isAbortError(error)) throw error
      if (attempt >= MAX_DOWNLOAD_ATTEMPTS || !shouldRetry(error)) throw error

      await delay(RETRY_BASE_DELAY_MS * 2 ** (attempt - 1), request.signal)
    }
  }

  throw new Error('Failed to download the Java runtime.')
}

async function writeResponseBody(
  response: Response,
  handle: FileHandle,
  signal: AbortSignal | undefined,
  onBytes: (received: number) => void
): Promise<number> {
  let received = 0

  const writeChunk = async (chunk: Uint8Array | string): Promise<void> => {
    throwIfAborted(signal)
    const buffer = typeof chunk === 'string' ? Buffer.from(chunk) : Buffer.from(chunk)
    if (buffer.length === 0) return
    await handle.write(buffer)
    received += buffer.length
    onBytes(received)
  }

  const body: unknown = response.body

  if (body === null || body === undefined) {
    if (typeof response.arrayBuffer !== 'function') {
      throw new Error('The download response did not contain a body.')
    }
    await writeChunk(new Uint8Array(await response.arrayBuffer()))
    return received
  }

  if (body instanceof Uint8Array || typeof body === 'string') {
    await writeChunk(body)
    return received
  }

  if (typeof (body as { getReader?: unknown }).getReader === 'function') {
    const reader = (body as ReadableStream<Uint8Array>).getReader()
    try {
      for (;;) {
        throwIfAborted(signal)
        const result = await reader.read()
        if (result.done) break
        if (result.value) await writeChunk(result.value)
      }
    } finally {
      reader.releaseLock()
    }
    return received
  }

  if (typeof (body as AsyncIterable<Uint8Array>)[Symbol.asyncIterator] === 'function') {
    for await (const chunk of body as AsyncIterable<Uint8Array | string>) {
      throwIfAborted(signal)
      await writeChunk(chunk)
    }
    return received
  }

  throw new Error('The download response body could not be read.')
}

async function cancelResponseBody(response: Response): Promise<void> {
  try {
    const body: unknown = response.body
    if (body && typeof (body as { cancel?: unknown }).cancel === 'function') {
      await (body as ReadableStream<Uint8Array>).cancel()
    }
  } catch {
    // Ignore cancellation failures; the HTTP error is what matters.
  }
}

function parseContentLength(value: string | null): number | undefined {
  if (!value) return undefined
  const parsed = Number.parseInt(value, 10)
  return Number.isFinite(parsed) && parsed > 0 ? parsed : undefined
}

function shouldRetry(error: unknown): boolean {
  if (isAbortError(error)) return false
  if (error instanceof HttpStatusError) {
    return (
      error.status === 408 ||
      error.status === 425 ||
      error.status === 429 ||
      error.status >= 500
    )
  }
  return true
}

// ---------------------------------------------------------------------------
// Archive extraction
// ---------------------------------------------------------------------------

async function detectArchiveFormat(archivePath: string): Promise<ArchiveFormat> {
  const handle = await open(archivePath, 'r')
  try {
    const header = Buffer.alloc(4)
    const { bytesRead } = await handle.read(header, 0, header.length, 0)
    if (bytesRead >= 2 && header[0] === 0x50 && header[1] === 0x4b) return 'zip'
    if (bytesRead >= 2 && header[0] === 0x1f && header[1] === 0x8b) return 'tar.gz'
    return 'unknown'
  } finally {
    await handle.close()
  }
}

async function extractZipArchive(
  archivePath: string,
  destination: string,
  signal: AbortSignal | undefined
): Promise<void> {
  throwIfAborted(signal)

  let zip: AdmZip
  try {
    zip = new AdmZip(archivePath)
  } catch (error) {
    throw new Error('The downloaded Java runtime is not a valid zip archive.', { cause: error })
  }

  const entries = zip.getEntries()
  if (entries.length === 0) {
    throw new Error('The downloaded Java runtime archive is empty.')
  }

  for (const entry of entries) {
    if (!isSafeArchivePath(entry.entryName)) {
      throw new Error(`The Java runtime archive contains an unsafe path: ${entry.entryName}`)
    }
    resolveArchivePath(destination, entry.entryName)
  }

  throwIfAborted(signal)
  await zip.extractAllToAsync(destination, true, true)
  throwIfAborted(signal)
}

// ---------------------------------------------------------------------------
// Filesystem helpers
// ---------------------------------------------------------------------------

function resolveArchivePath(root: string, entryName: string): string {
  const resolved = path.resolve(root, entryName.replace(/\\/g, '/'))
  if (!isPathInsideOrEqual(root, resolved)) {
    throw new Error(`Archive entry escapes the destination directory: ${entryName}`)
  }
  return resolved
}

function isPathInsideOrEqual(parent: string, child: string): boolean {
  const relative = path.relative(parent, child)
  return (
    relative === '' ||
    (relative !== '..' && !relative.startsWith(`..${path.sep}`) && !path.isAbsolute(relative))
  )
}

function isPathInside(parent: string, child: string): boolean {
  return child !== parent && isPathInsideOrEqual(parent, child)
}

function assertPathInside(root: string, candidate: string): void {
  if (!isPathInside(root, candidate)) {
    throw new Error(`Refusing to operate on a path outside the runtime root: ${candidate}`)
  }
}

async function removeRuntimeDirectory(runtimeRoot: string, targetDir: string): Promise<void> {
  assertPathInside(runtimeRoot, targetDir)
  await rm(targetDir, { recursive: true, force: true, maxRetries: 3, retryDelay: 100 })
}

async function moveDirectory(source: string, target: string): Promise<void> {
  try {
    await rename(source, target)
    return
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code
    if (code !== 'EXDEV') throw error
  }

  await cp(source, target, { recursive: true, force: false, errorOnExist: true })
  await rm(source, { recursive: true, force: true })
}

async function pathExists(target: string): Promise<boolean> {
  try {
    await lstat(target)
    return true
  } catch {
    return false
  }
}

async function isRegularFile(target: string): Promise<boolean> {
  try {
    return (await stat(target)).isFile()
  } catch {
    return false
  }
}

// ---------------------------------------------------------------------------
// Abort / retry helpers
// ---------------------------------------------------------------------------

function throwIfAborted(signal: AbortSignal | undefined): void {
  if (signal?.aborted) throw abortError(signal)
}

function abortError(signal: AbortSignal | undefined): Error {
  const reason = signal?.reason
  if (reason instanceof Error) return reason

  const error = new Error('Java runtime provisioning was aborted.')
  error.name = 'AbortError'
  return error
}

function isAbortError(error: unknown): boolean {
  return error instanceof Error && error.name === 'AbortError'
}

function delay(ms: number, signal: AbortSignal | undefined): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(abortError(signal))
      return
    }

    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort)
      resolve()
    }, ms)

    function onAbort(): void {
      clearTimeout(timer)
      reject(abortError(signal))
    }

    signal?.addEventListener('abort', onAbort, { once: true })
  })
}
