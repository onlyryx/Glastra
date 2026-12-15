export const APP_NAME = 'Glastra'

/**
 * Glastra's public Azure application (client) ID used for the OAuth 2.0
 * device-code flow. A client ID is a public identifier, never a secret.
 * Forks and local development can override it with the GLASTRA_MS_CLIENT_ID
 * environment variable (or the legacy `microsoftClientId` settings field).
 */
export const DEFAULT_MICROSOFT_CLIENT_ID = '498a68ae-4adb-4ea5-bc2e-3e2fdcecebbb'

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
