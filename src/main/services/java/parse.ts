export interface JavaProbe {
  version: string
  major: number
  vendor: string
  arch: string
  is64Bit: boolean
  home: string
}

/**
 * Java 8 reports `1.8.0_402`, modern runtimes report `21.0.1`.
 * Returns 0 when no major version can be identified.
 */
export function parseJavaVersion(version: string): number {
  const trimmed = version.trim()
  if (!trimmed) return 0

  const legacy = /^1\.(\d+)/.exec(trimmed)
  if (legacy) return Number(legacy[1])

  const modern = /^(\d+)/.exec(trimmed)
  return modern ? Number(modern[1]) : 0
}

/** Parses the `key = value` block printed by `java -XshowSettings:properties -version`. */
export function parseJavaProperties(output: string): Record<string, string> {
  const properties: Record<string, string> = {}
  const pattern = /^\s*([A-Za-z][\w.]*)\s*=\s*(.+?)\s*$/gm

  for (const match of output.matchAll(pattern)) {
    const key = match[1]
    const value = match[2]
    if (key && value) properties[key] = value
  }

  return properties
}

export function parseJavaProbeOutput(output: string): JavaProbe | null {
  const properties = parseJavaProperties(output)
  const version = properties['java.version']

  if (!version) return null

  const arch = properties['os.arch'] ?? ''
  const major = parseJavaVersion(version)

  if (major === 0) return null

  return {
    version,
    major,
    vendor: properties['java.vendor'] ?? 'Unknown vendor',
    arch,
    is64Bit: /64|aarch64|arm64/i.test(arch),
    home: properties['java.home'] ?? ''
  }
}
