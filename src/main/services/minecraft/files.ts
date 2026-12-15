import { createHash, randomUUID } from 'node:crypto'
import { createReadStream } from 'node:fs'
import {
  access,
  copyFile,
  mkdir,
  readFile,
  rename,
  rm,
  stat,
  writeFile
} from 'node:fs/promises'
import path from 'node:path'
import { errorMessage, MinecraftEngineError } from './errors'

export async function ensureDirectory(directory: string): Promise<void> {
  await mkdir(directory, { recursive: true })
}

export async function pathExists(target: string): Promise<boolean> {
  try {
    await access(target)
    return true
  } catch {
    return false
  }
}

export async function nonEmptyFileExists(target: string): Promise<boolean> {
  try {
    const result = await stat(target)
    return result.isFile() && result.size > 0
  } catch {
    return false
  }
}

export async function fileSize(target: string): Promise<number | null> {
  try {
    const result = await stat(target)
    return result.isFile() ? result.size : null
  } catch {
    return null
  }
}

export function sha1File(file: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const hash = createHash('sha1')
    const stream = createReadStream(file)
    stream.on('error', reject)
    stream.on('data', (chunk: Buffer) => hash.update(chunk))
    stream.on('end', () => resolve(hash.digest('hex')))
  })
}

export async function readJsonFile(file: string): Promise<unknown> {
  let content: string
  try {
    content = await readFile(file, 'utf8')
  } catch (error) {
    throw new MinecraftEngineError(
      'FILESYSTEM',
      `Could not read ${file}: ${errorMessage(error)}.`,
      { cause: error }
    )
  }

  try {
    return JSON.parse(content)
  } catch (error) {
    throw new MinecraftEngineError(
      'FILESYSTEM',
      `Could not parse JSON from ${file}: ${errorMessage(error)}.`,
      { cause: error }
    )
  }
}

export async function writeJsonAtomic(file: string, value: unknown): Promise<void> {
  await writeFileAtomic(file, `${JSON.stringify(value, null, 2)}\n`)
}

export async function writeFileAtomic(file: string, content: string | Uint8Array): Promise<void> {
  await ensureDirectory(path.dirname(file))
  const temporary = `${file}.${randomUUID()}.part`

  try {
    await writeFile(temporary, content)
    await replaceFileAtomic(temporary, file)
  } catch (error) {
    await rm(temporary, { force: true }).catch(() => undefined)
    throw error instanceof MinecraftEngineError
      ? error
      : new MinecraftEngineError(
          'FILESYSTEM',
          `Could not write ${file}: ${errorMessage(error)}.`,
          { cause: error }
        )
  }
}

/** Renames a fully written temporary file over its destination. */
export async function replaceFileAtomic(temporary: string, destination: string): Promise<void> {
  try {
    await rename(temporary, destination)
  } catch (error) {
    if (!hasErrorCode(error, 'EEXIST') && !hasErrorCode(error, 'EPERM') && !hasErrorCode(error, 'EACCES')) {
      throw error
    }

    // Windows does not replace an existing file with rename(). The temporary
    // file is complete, so removing the old destination is still safe.
    await rm(destination, { force: true })
    await rename(temporary, destination)
  }
}

export async function copyFileAtomic(source: string, destination: string): Promise<void> {
  await ensureDirectory(path.dirname(destination))
  const temporary = `${destination}.${randomUUID()}.part`

  try {
    await copyFile(source, temporary)
    await replaceFileAtomic(temporary, destination)
  } catch (error) {
    await rm(temporary, { force: true }).catch(() => undefined)
    throw new MinecraftEngineError(
      'FILESYSTEM',
      `Could not copy ${source} to ${destination}: ${errorMessage(error)}.`,
      { cause: error }
    )
  }
}

/**
 * Normalizes an archive or asset name into a relative POSIX path and rejects
 * absolute paths, drive letters and parent traversal.
 */
export function safeRelativePath(raw: string, label = 'path'): string {
  if (typeof raw !== 'string' || raw.length === 0 || raw.includes('\0')) {
    throw new MinecraftEngineError('FILESYSTEM', `Unsafe ${label}: empty or contains NUL.`)
  }

  const normalized = raw.replace(/\\/g, '/')
  if (
    normalized.startsWith('/') ||
    /^[A-Za-z]:/.test(normalized) ||
    normalized.startsWith('//')
  ) {
    throw new MinecraftEngineError('FILESYSTEM', `Unsafe absolute ${label}: ${JSON.stringify(raw)}.`)
  }

  const segments: string[] = []
  for (const segment of normalized.split('/')) {
    if (segment === '' || segment === '.') continue
    if (segment === '..') {
      throw new MinecraftEngineError(
        'FILESYSTEM',
        `Unsafe parent traversal in ${label}: ${JSON.stringify(raw)}.`
      )
    }
    segments.push(segment)
  }

  if (segments.length === 0) {
    throw new MinecraftEngineError('FILESYSTEM', `Unsafe empty ${label}: ${JSON.stringify(raw)}.`)
  }

  return segments.join('/')
}

/** Joins a validated relative path to a root and verifies the result stays inside. */
export function resolveWithin(root: string, relative: string, label = 'path'): string {
  const safeRelative = safeRelativePath(relative, label)
  const resolvedRoot = path.resolve(root)
  const resolved = path.resolve(resolvedRoot, ...safeRelative.split('/'))
  const prefix = resolvedRoot.endsWith(path.sep) ? resolvedRoot : `${resolvedRoot}${path.sep}`

  if (resolved !== resolvedRoot && !resolved.startsWith(prefix)) {
    throw new MinecraftEngineError(
      'FILESYSTEM',
      `Path escapes its root (${label}): ${JSON.stringify(relative)}.`
    )
  }

  return resolved
}

export function hasErrorCode(error: unknown, code: string): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (error as { code?: unknown }).code === code
  )
}

export async function removeDirectory(directory: string): Promise<void> {
  await rm(directory, { recursive: true, force: true })
}
