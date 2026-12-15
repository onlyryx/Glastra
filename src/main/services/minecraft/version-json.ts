import type { MinecraftVersionJson } from './types'
import { MinecraftEngineError } from './errors'

const VERSION_ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._-]*$/
const SHA1_PATTERN = /^[a-f0-9]{40}$/i

export function isValidVersionId(value: string): boolean {
  return VERSION_ID_PATTERN.test(value) && value !== '.' && value !== '..'
}

export function isSafeDownloadUrl(value: string): boolean {
  try {
    return new URL(value).protocol === 'https:'
  } catch {
    return false
  }
}

export function isSha1(value: string): boolean {
  return SHA1_PATTERN.test(value)
}

export function parseVersionJson(raw: unknown, source: string): MinecraftVersionJson {
  if (!isRecord(raw)) {
    fail(source, 'the root value must be an object')
  }

  const id = requiredString(raw, 'id', source)
  if (!isValidVersionId(id)) {
    fail(source, `"id" contains unsafe characters: ${JSON.stringify(id)}`)
  }
  requiredString(raw, 'type', source)
  requiredString(raw, 'mainClass', source)

  optionalString(raw, 'assets', source)
  optionalString(raw, 'minecraftArguments', source)
  optionalString(raw, 'releaseTime', source)
  optionalString(raw, 'time', source)
  optionalFiniteNumber(raw, 'minimumLauncherVersion', source)
  optionalFiniteNumber(raw, 'complianceLevel', source)

  if (raw.downloads !== undefined) validateDownloads(raw.downloads, `${source}.downloads`)
  if (raw.assetIndex !== undefined) validateAssetIndex(raw.assetIndex, `${source}.assetIndex`)
  if (raw.javaVersion !== undefined) validateJavaVersion(raw.javaVersion, `${source}.javaVersion`)
  if (raw.arguments !== undefined) validateArguments(raw.arguments, `${source}.arguments`)
  if (raw.libraries !== undefined) validateLibraries(raw.libraries, `${source}.libraries`)

  // Every field the engine consumes has been checked above. Returning the
  // original object keeps unknown Mojang fields intact for forward compatibility.
  return raw as unknown as MinecraftVersionJson
}

function validateDownloads(value: unknown, label: string): void {
  const downloads = record(value, label)
  for (const key of ['client', 'server', 'client_mappings', 'server_mappings'] as const) {
    if (downloads[key] !== undefined) validateDownload(downloads[key], `${label}.${key}`)
  }
}

function validateAssetIndex(value: unknown, label: string): void {
  const assetIndex = record(value, label)
  const id = requiredString(assetIndex, 'id', label)
  if (!isValidVersionId(id)) fail(label, `"id" contains unsafe characters: ${JSON.stringify(id)}`)
  validateDownload(value, label)
}

function validateJavaVersion(value: unknown, label: string): void {
  const javaVersion = record(value, label)
  optionalString(javaVersion, 'component', label)
  if (javaVersion.majorVersion !== undefined) {
    const major = javaVersion.majorVersion
    if (typeof major !== 'number' || !Number.isInteger(major) || major <= 0) {
      fail(label, '"majorVersion" must be a positive integer')
    }
  }
}

function validateArguments(value: unknown, label: string): void {
  const argumentsObject = record(value, label)
  for (const key of ['jvm', 'game'] as const) {
    const list = argumentsObject[key]
    if (list === undefined) continue
    if (!Array.isArray(list)) fail(`${label}.${key}`, 'must be an array')

    list.forEach((candidate, index) => {
      validateArgument(candidate, `${label}.${key}[${index}]`)
    })
  }
}

function validateArgument(value: unknown, label: string): void {
  if (typeof value === 'string') return
  if (!isRecord(value)) fail(label, 'must be a string or an argument object')

  const argument = value
  if (argument.rules !== undefined) validateRules(argument.rules, `${label}.rules`)
  if (typeof argument.value === 'string') return
  if (!Array.isArray(argument.value) || argument.value.some((part) => typeof part !== 'string')) {
    fail(label, '"value" must be a string or an array of strings')
  }
}

function validateLibraries(value: unknown, label: string): void {
  if (!Array.isArray(value)) fail(label, 'must be an array')

  value.forEach((candidate, index) => {
    const libraryLabel = `${label}[${index}]`
    const library = record(candidate, libraryLabel)
    requiredString(library, 'name', libraryLabel)

    if (library.rules !== undefined) validateRules(library.rules, `${libraryLabel}.rules`)

    if (library.downloads !== undefined) {
      const downloads = record(library.downloads, `${libraryLabel}.downloads`)
      if (downloads.artifact !== undefined) {
        validateDownload(downloads.artifact, `${libraryLabel}.downloads.artifact`, true)
      }
      if (downloads.classifiers !== undefined) {
        const classifiers = record(downloads.classifiers, `${libraryLabel}.downloads.classifiers`)
        for (const [classifier, download] of Object.entries(classifiers)) {
          validateDownload(download, `${libraryLabel}.downloads.classifiers.${classifier}`)
        }
      }
    }

    if (library.natives !== undefined) {
      const natives = record(library.natives, `${libraryLabel}.natives`)
      for (const [osName, classifier] of Object.entries(natives)) {
        if (typeof classifier !== 'string' || classifier.length === 0) {
          fail(`${libraryLabel}.natives`, `classifier for "${osName}" must be a non-empty string`)
        }
      }
    }

    if (library.extract !== undefined) {
      const extract = record(library.extract, `${libraryLabel}.extract`)
      if (extract.exclude !== undefined) {
        if (!Array.isArray(extract.exclude) || extract.exclude.some((entry) => typeof entry !== 'string')) {
          fail(`${libraryLabel}.extract.exclude`, 'must be an array of strings')
        }
      }
    }
  })
}

function validateRules(value: unknown, label: string): void {
  if (!Array.isArray(value)) fail(label, 'must be an array')

  value.forEach((candidate, index) => {
    const ruleLabel = `${label}[${index}]`
    const rule = record(candidate, ruleLabel)
    const action = rule.action
    if (action !== 'allow' && action !== 'disallow') {
      fail(ruleLabel, '"action" must be "allow" or "disallow"')
    }

    if (rule.os !== undefined) {
      const os = record(rule.os, `${ruleLabel}.os`)
      optionalString(os, 'name', `${ruleLabel}.os`)
      optionalString(os, 'arch', `${ruleLabel}.os`)
      optionalString(os, 'version', `${ruleLabel}.os`)
    }

    if (rule.features !== undefined) {
      const features = record(rule.features, `${ruleLabel}.features`)
      for (const [feature, enabled] of Object.entries(features)) {
        if (typeof enabled !== 'boolean') {
          fail(`${ruleLabel}.features`, `feature "${feature}" must be a boolean`)
        }
      }
    }
  })
}

function validateDownload(value: unknown, label: string, allowLocal = false): void {
  if (!isRecord(value)) fail(label, 'must be an object')

  const url = value.url
  if (typeof url !== 'string') fail(label, '"url" must be a string')
  if (url.length === 0) {
    if (!allowLocal || typeof value.path !== 'string' || value.path.length === 0) {
      fail(label, '"url" must be an absolute HTTPS URL')
    }
  } else if (!isSafeDownloadUrl(url)) {
    fail(label, '"url" must be an absolute HTTPS URL')
  }

  if (value.sha1 !== undefined) {
    if (typeof value.sha1 !== 'string' || !isSha1(value.sha1)) {
      fail(label, '"sha1" must be a 40-character hexadecimal SHA-1 hash')
    }
  }
  if (value.size !== undefined) {
    if (typeof value.size !== 'number' || !Number.isFinite(value.size) || value.size < 0) {
      fail(label, '"size" must be a non-negative finite number')
    }
  }
  if (value.path !== undefined) {
    if (typeof value.path !== 'string' || value.path.length === 0) {
      fail(label, '"path" must be a non-empty string')
    }
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function record(value: unknown, label: string): Record<string, unknown> {
  if (!isRecord(value)) fail(label, 'must be an object')
  return value
}

function requiredString(
  value: Record<string, unknown>,
  key: string,
  label: string
): string {
  const field = value[key]
  if (typeof field !== 'string' || field.length === 0) {
    fail(label, `"${key}" must be a non-empty string`)
  }
  return field
}

function optionalString(value: Record<string, unknown>, key: string, label: string): void {
  const field = value[key]
  if (field !== undefined && (typeof field !== 'string' || field.length === 0)) {
    fail(label, `"${key}" must be a non-empty string when present`)
  }
}

function optionalFiniteNumber(value: Record<string, unknown>, key: string, label: string): void {
  const field = value[key]
  if (field !== undefined && (typeof field !== 'number' || !Number.isFinite(field))) {
    fail(label, `"${key}" must be a finite number when present`)
  }
}

function fail(source: string, reason: string): never {
  throw new MinecraftEngineError(
    'INVALID_VERSION',
    `Invalid Minecraft version JSON (${source}): ${reason}.`
  )
}
