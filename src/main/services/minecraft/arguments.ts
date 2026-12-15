import path from 'node:path'
import type {
  InstalledVersionInfo,
  LaunchCommand,
  LaunchCommandOptions,
  MinecraftArgument,
  MinecraftVersionJson
} from './types'
import { MinecraftEngineError } from './errors'
import type { RuleContext } from './rules'
import { createRuleContext, evaluateRules } from './rules'

export const DEFAULT_MEMORY_MB = 4096
export const DEFAULT_MIN_MEMORY_MB = 512
/** Glastra's default window size, matching the launcher setting fallback. */
export const DEFAULT_RESOLUTION_WIDTH = 1280
export const DEFAULT_RESOLUTION_HEIGHT = 800
export const DEFAULT_LAUNCHER_NAME = 'Glastra'
export const DEFAULT_LAUNCHER_VERSION = '0.1.0'

export interface LaunchDefaults {
  launcherName: string
  launcherVersion: string
}

const PLACEHOLDER_PATTERN = /\$\{([A-Za-z0-9_]+)\}/g

/**
 * Expands known `${placeholder}` names. Unknown placeholders are deliberately
 * left untouched so a newer Mojang argument shape is visible rather than
 * silently becoming an empty command-line value.
 */
export function expandPlaceholders(
  value: string,
  placeholders: Readonly<Record<string, string>>
): string {
  return value.replace(PLACEHOLDER_PATTERN, (match, key: string) => {
    return Object.hasOwn(placeholders, key) ? placeholders[key]! : match
  })
}

/** Evaluates an arguments.jvm/arguments.game array against the current rules. */
export function evaluateArgumentList(
  args: readonly MinecraftArgument[] | undefined,
  context: RuleContext
): string[] {
  if (!args) return []

  const result: string[] = []
  for (const argument of args) {
    if (typeof argument === 'string') {
      result.push(argument)
      continue
    }

    if (!evaluateRules(argument.rules, context)) continue
    if (Array.isArray(argument.value)) {
      result.push(...argument.value)
    } else {
      result.push(argument.value)
    }
  }
  return result
}

/** Legacy versions have no argument arrays, only a whitespace-delimited string. */
export function splitLegacyArguments(minecraftArguments: string | undefined): string[] {
  if (!minecraftArguments) return []
  return minecraftArguments.trim().split(/\s+/).filter((argument) => argument.length > 0)
}

export function buildLaunchPlaceholders(
  info: InstalledVersionInfo,
  options: LaunchCommandOptions,
  defaults: LaunchDefaults = {
    launcherName: DEFAULT_LAUNCHER_NAME,
    launcherVersion: DEFAULT_LAUNCHER_VERSION
  }
): Record<string, string> {
  assertAccount(options.account)
  const gameDirectory = requireNonEmptyString(options.gameDir, 'gameDir')
  const width = positiveInteger(
    options.width ?? DEFAULT_RESOLUTION_WIDTH,
    'width'
  )
  const height = positiveInteger(
    options.height ?? DEFAULT_RESOLUTION_HEIGHT,
    'height'
  )

  const accessToken = options.account.accessToken ?? '0'
  const userType = options.account.userType ?? 'legacy'
  return {
    auth_player_name: options.account.name,
    auth_uuid: options.account.uuid,
    auth_access_token: accessToken,
    auth_session: accessToken,
    user_type: userType,
    version_name: info.id,
    version_type: info.type,
    assets_index_name: info.assetIndexId,
    assets_root: info.assetsDir,
    game_assets: path.join(info.assetsDir, 'virtual', info.assetIndexId),
    game_directory: gameDirectory,
    library_directory: info.librariesDir,
    natives_directory: info.nativesDir,
    classpath: info.classpath.join(path.delimiter),
    classpath_separator: path.delimiter,
    launcher_name: options.launcherName ?? defaults.launcherName,
    launcher_version: options.launcherVersion ?? defaults.launcherVersion,
    resolution_width: String(width),
    resolution_height: String(height),
    // Modern Mojang game arguments reference these even for offline sessions.
    // Empty values are valid command-line values and avoid leaving placeholders
    // in the launch command.
    clientid: '',
    auth_xuid: '',
    user_properties: '{}'
  }
}

/**
 * Pure launch command construction. The returned args exclude the Java
 * executable and the command is not validated against the filesystem.
 */
export function buildLaunchCommand(
  info: InstalledVersionInfo,
  options: LaunchCommandOptions,
  defaults: LaunchDefaults = {
    launcherName: DEFAULT_LAUNCHER_NAME,
    launcherVersion: DEFAULT_LAUNCHER_VERSION
  }
): LaunchCommand {
  const placeholders = buildLaunchPlaceholders(info, options, defaults)
  const baseContext = createRuleContext()
  // Resolution feature rules must use the same explicit dimensions that the
  // placeholders expose.
  const context: RuleContext = {
    ...baseContext,
    features: {
      ...baseContext.features,
      has_custom_resolution: true
    }
  }

  const rawJvmArguments = evaluateArgumentList(info.versionJson.arguments?.jvm, context)
    .map((argument) => expandPlaceholders(argument, placeholders))
  const jvmArguments = normalizeJvmArguments(
    rawJvmArguments,
    placeholders,
    options
  )

  const rawGameArguments = info.versionJson.arguments?.game !== undefined
    ? evaluateArgumentList(info.versionJson.arguments.game, context)
    : splitLegacyArguments(info.versionJson.minecraftArguments)
  const gameArguments = rawGameArguments.map((argument) =>
    expandPlaceholders(argument, placeholders)
  )

  const mainClass = requireNonEmptyString(info.versionJson.mainClass, 'mainClass')
  const quickConnect = options.quickConnect
    ? buildQuickConnectArguments(info, options.gameDir, options.quickConnect)
    : []

  return {
    args: [
      ...jvmArguments,
      mainClass,
      ...gameArguments,
      ...quickConnect
    ],
    cwd: options.gameDir
  }
}

function buildQuickConnectArguments(
  info: InstalledVersionInfo,
  gameDirectory: string,
  connection: { host: string; port: number }
): string[] {
  const address =
    connection.port === 25565 ? connection.host : `${connection.host}:${connection.port}`
  const legacy = info.versionJson.arguments?.game === undefined

  // 1.20+ uses quick play and ignores the old --server/--port options.
  // Keep those options for older clients, which ignore the unknown quick-play flag.
  return [
    ...(legacy
      ? []
      : [
          '--quickPlayMultiplayer',
          address,
          '--quickPlayPath',
          path.join(gameDirectory, 'quickPlay', 'log.json')
        ]),
    '--server',
    connection.host,
    ...(connection.port !== 25565 ? ['--port', String(connection.port)] : [])
  ]
}

function normalizeJvmArguments(
  rawArguments: string[],
  placeholders: Record<string, string>,
  options: LaunchCommandOptions
): string[] {
  const memoryMb = positiveInteger(options.memoryMb ?? DEFAULT_MEMORY_MB, 'memoryMb')
  const minMemoryMb = positiveInteger(
    options.minMemoryMb ?? DEFAULT_MIN_MEMORY_MB,
    'minMemoryMb'
  )

  const cleaned: string[] = []
  for (let index = 0; index < rawArguments.length; index += 1) {
    const argument = rawArguments[index]!
    // Memory sizing is owned by the launcher.
    if (argument === '-Xmx' || argument === '-Xms') {
      index += 1
      continue
    }
    if (/^-Xm[sx].+/.test(argument)) continue

    // Classpath and native path are reconstructed exactly once below.
    if (argument === '-cp' || argument === '-classpath') {
      index += 1
      continue
    }
    if (argument.startsWith('-cp=') || argument.startsWith('-classpath=')) continue
    if (argument === '-Djava.library.path') {
      index += 1
      continue
    }
    if (argument.startsWith('-Djava.library.path=')) continue

    cleaned.push(argument)
  }

  return [
    `-Xmx${memoryMb}M`,
    `-Xms${minMemoryMb}M`,
    ...cleaned,
    `-Djava.library.path=${placeholders.natives_directory}`,
    '-cp',
    placeholders.classpath
  ]
}

function positiveInteger(value: number, field: string): number {
  if (!Number.isSafeInteger(value) || value <= 0) {
    throw new MinecraftEngineError(
      'LAUNCH',
      `Minecraft launch option "${field}" must be a positive integer.`
    )
  }
  return value
}

function assertAccount(account: LaunchCommandOptions['account']): void {
  if (!account || typeof account.name !== 'string' || account.name.length === 0) {
    throw new MinecraftEngineError('LAUNCH', 'A non-empty offline account name is required.')
  }
  if (typeof account.uuid !== 'string' || account.uuid.length === 0) {
    throw new MinecraftEngineError('LAUNCH', 'A non-empty offline account UUID is required.')
  }
}

function requireNonEmptyString(value: string, field: string): string {
  if (typeof value !== 'string' || value.length === 0) {
    throw new MinecraftEngineError('LAUNCH', `Minecraft launch field "${field}" is empty.`)
  }
  return value
}

/**
 * Number of occurrences of an exact argument. Exported for diagnostics and
 * tests that assert flags such as `-cp` are not duplicated.
 */
export function countArgument(args: readonly string[], target: string): number {
  return args.reduce((count, argument) => count + (argument === target ? 1 : 0), 0)
}

/**
 * Exposes the version JSON argument arrays without building a command. Primarily
 * useful to integrations that need the same rule evaluation as the engine.
 */
export function evaluateGameArguments(
  versionJson: MinecraftVersionJson,
  context: RuleContext
): string[] {
  return versionJson.arguments?.game !== undefined
    ? evaluateArgumentList(versionJson.arguments.game, context)
    : splitLegacyArguments(versionJson.minecraftArguments)
}
