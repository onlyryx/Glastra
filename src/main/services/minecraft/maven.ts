import { MinecraftEngineError } from './errors'

export const LIBRARIES_BASE_URL = 'https://libraries.minecraft.net/'

export interface MavenCoordinate {
  group: string
  artifact: string
  version: string
  classifier?: string
  extension: string
}

/**
 * Parses `group:artifact:version[:classifier][@extension]`. Mojang uses this
 * syntax for every library entry, including native classifier entries.
 */
export function parseMavenCoordinate(name: string): MavenCoordinate {
  if (typeof name !== 'string' || name.trim() !== name || name.length === 0) {
    throw invalidCoordinate(name)
  }

  let coordinate = name
  let extension = 'jar'
  const at = coordinate.lastIndexOf('@')
  if (at !== -1) {
    extension = coordinate.slice(at + 1)
    coordinate = coordinate.slice(0, at)
    if (!/^[A-Za-z0-9]+$/.test(extension)) throw invalidCoordinate(name)
  }

  const parts = coordinate.split(':')
  if (parts.length < 3 || parts.length > 4) throw invalidCoordinate(name)

  const [group, artifact, version, classifier] = parts
  if (!group || !artifact || !version) throw invalidCoordinate(name)

  assertSegment(group, name)
  assertSegment(artifact, name)
  assertSegment(version, name)
  if (classifier !== undefined) assertSegment(classifier, name)

  return {
    group,
    artifact,
    version,
    ...(classifier === undefined ? {} : { classifier }),
    extension
  }
}

export function mavenPath(
  coordinateOrName: string | MavenCoordinate,
  classifier?: string
): string {
  const coordinate = toCoordinate(coordinateOrName)
  const selectedClassifier = classifier ?? coordinate.classifier
  const fileName = mavenFileName(coordinate, selectedClassifier)
  const groupPath = coordinate.group.split('.').join('/')

  return `${groupPath}/${coordinate.artifact}/${coordinate.version}/${fileName}`
}

export function mavenUrl(
  coordinateOrName: string | MavenCoordinate,
  classifier?: string
): string {
  return `${LIBRARIES_BASE_URL}${mavenPath(coordinateOrName, classifier)}`
}

export function mavenFileName(
  coordinate: MavenCoordinate,
  classifier: string | undefined = coordinate.classifier
): string {
  const suffix = classifier === undefined ? '' : `-${classifier}`
  return `${coordinate.artifact}-${coordinate.version}${suffix}.${coordinate.extension}`
}

function toCoordinate(coordinateOrName: string | MavenCoordinate): MavenCoordinate {
  return typeof coordinateOrName === 'string'
    ? parseMavenCoordinate(coordinateOrName)
    : coordinateOrName
}

function assertSegment(segment: string, name: string): void {
  if (
    segment.length === 0 ||
    segment === '.' ||
    segment === '..' ||
    segment.includes('/') ||
    segment.includes('\\') ||
    segment.includes('\0')
  ) {
    throw invalidCoordinate(name)
  }

  if (segment.split('.').some((part) => part.length === 0)) {
    throw invalidCoordinate(name)
  }
}

function invalidCoordinate(name: unknown): MinecraftEngineError {
  return new MinecraftEngineError(
    'INVALID_VERSION',
    `Invalid Maven library coordinate: ${JSON.stringify(name)}.`
  )
}
