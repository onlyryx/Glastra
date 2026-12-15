/**
 * Download source selection and mirror rewriting.
 *
 * Direct connections to Mojang, Fabric and Forge infrastructure are unreliable
 * from some networks. `auto` keeps the official endpoint first and only falls
 * back to the mirror when a request fails; `mirror` prefers the mirror and
 * falls back to the official host; `official` disables rewriting entirely.
 *
 * Only hosts whose mirror path layout is verified are rewritten by prefix.
 * Minecraft's `piston-*` hosts need semantic BMCLAPI endpoints instead, so the
 * engine builds those URLs explicitly through the helpers below.
 */
export type DownloadSource = 'auto' | 'mirror' | 'official'

export const DOWNLOAD_SOURCES: readonly DownloadSource[] = ['auto', 'mirror', 'official']

export const BMCLAPI_BASE = 'https://bmclapi2.bangbang93.com'

interface MirrorRule {
  from: string
  to: string
}

const MIRROR_RULES: readonly MirrorRule[] = [
  { from: 'https://libraries.minecraft.net/', to: `${BMCLAPI_BASE}/libraries/` },
  { from: 'https://resources.download.minecraft.net/', to: `${BMCLAPI_BASE}/assets/` },
  { from: 'https://maven.minecraftforge.net/', to: `${BMCLAPI_BASE}/maven/` },
  { from: 'https://meta.fabricmc.net/', to: `${BMCLAPI_BASE}/fabric-meta/` }
]

export function mirrorUrl(url: string): string | null {
  for (const rule of MIRROR_RULES) {
    if (url.startsWith(rule.from)) return rule.to + url.slice(rule.from.length)
  }
  return null
}

/** BMCLAPI's version metadata endpoint for a specific Minecraft version. */
export function bmclapiVersionJson(versionId: string): string {
  return `${BMCLAPI_BASE}/version/${encodeURIComponent(versionId)}/json`
}

/** BMCLAPI's client jar endpoint for a specific Minecraft version. */
export function bmclapiClientJar(versionId: string): string {
  return `${BMCLAPI_BASE}/version/${encodeURIComponent(versionId)}/client`
}

/** BMCLAPI's copy of the version manifest. */
export const BMCLAPI_MANIFEST_URL = `${BMCLAPI_BASE}/mc/game/version_manifest_v2.json`

/**
 * Ordered download candidates for one file. The mirror URL is skipped when it
 * duplicates the official URL so retries never hit the same endpoint twice.
 */
export function downloadCandidates(
  officialUrl: string,
  mirrorCandidate: string | null,
  source: DownloadSource
): string[] {
  const mirror = mirrorCandidate ?? mirrorUrl(officialUrl)
  if (source === 'official' || !mirror || mirror === officialUrl) return [officialUrl]
  return source === 'mirror' ? [mirror, officialUrl] : [officialUrl, mirror]
}

function isRetryable(status: number): boolean {
  return status === 403 || status === 404 || status >= 500
}

/**
 * Wraps a fetch implementation with mirror fallback. Only GET-like requests are
 * redirected; POST requests (OAuth, Modrinth API writes) always stay on the
 * original URL.
 */
export function createMirroredFetch(
  base: typeof fetch,
  getSource: () => DownloadSource
): typeof fetch {
  return (async (input: string | URL | Request, init?: RequestInit) => {
    const source = getSource()
    const url =
      input instanceof URL ? input.toString() : typeof input === 'string' ? input : input.url
    const method = (init?.method ?? (input instanceof Request ? input.method : 'GET')).toUpperCase()

    if (source === 'official' || method !== 'GET') {
      return base(input, init)
    }

    const candidates = downloadCandidates(url, null, source)
    if (candidates.length === 1) return base(input, init)

    let lastError: unknown = null
    let lastResponse: Response | null = null

    for (const candidate of candidates) {
      try {
        const response = await base(candidate, init)
        if (response.ok || !isRetryable(response.status)) return response
        lastResponse = response
      } catch (error) {
        lastError = error
      }
    }

    if (lastResponse) return lastResponse
    throw lastError instanceof Error ? lastError : new Error('Download failed.')
  }) as typeof fetch
}