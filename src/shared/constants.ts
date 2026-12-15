export const APP_NAME = 'Glastra'

export const VERSION_MANIFEST_URL =
  'https://piston-meta.mojang.com/mc/game/version_manifest_v2.json'

export const MANIFEST_CACHE_TTL_MS = 30 * 60 * 1000
export const MANIFEST_FETCH_TIMEOUT_MS = 15_000
export const MANIFEST_CACHE_FILE = 'version_manifest_v2.json'

/** Current Minecraft releases track recent Java LTS releases; older versions still launch on their required runtime. */
export const RECOMMENDED_JAVA_MAJOR = 25
export const MIN_JAVA_MAJOR = 8

export const EXTERNAL_LINKS = {
  minecraft: 'https://www.minecraft.net/',
  microsoftAccount: 'https://account.microsoft.com/'
} as const
