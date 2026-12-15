import { AppError } from '../errors'

/**
 * Validates a zip entry name before it is used as a relative path under a
 * destination directory. Rejects absolute paths, Windows drive letters and any
 * `..` segment so a hostile archive cannot escape the instance folder.
 */
export function assertSafeArchivePath(entryName: string): string {
  const normalized = entryName.replaceAll('\\', '/')
  if (
    normalized.length === 0 ||
    normalized.startsWith('/') ||
    /^[A-Za-z]:/.test(normalized) ||
    normalized.split('/').some((part) => part === '..')
  ) {
    throw new AppError('VALIDATION', 'The archive contains an unsafe path.')
  }
  return normalized
}