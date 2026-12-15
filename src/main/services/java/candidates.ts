import path from 'node:path'
import type { JavaSource } from '@shared/models'

export type CandidateSpec =
  | { kind: 'path'; pattern: string; source: JavaSource }
  | { kind: 'walk'; root: string; source: JavaSource }

interface CollectOptions {
  platform: NodeJS.Platform
  env: NodeJS.ProcessEnv
  homeDir: string
}

function addPath(
  specs: CandidateSpec[],
  seen: Set<string>,
  pattern: string | undefined,
  source: JavaSource
): void {
  if (!pattern) return

  const normalized = path.normalize(pattern)
  if (seen.has(normalized)) return

  seen.add(normalized)
  specs.push({ kind: 'path', pattern: normalized, source })
}

function addWalk(
  specs: CandidateSpec[],
  seen: Set<string>,
  root: string | undefined,
  source: JavaSource
): void {
  if (!root) return

  const normalized = path.normalize(root)
  if (seen.has(`walk:${normalized}`)) return

  seen.add(`walk:${normalized}`)
  specs.push({ kind: 'walk', root: normalized, source })
}

/**
 * Builds the list of places worth inspecting. Nothing here touches the filesystem:
 * the Java service expands and probes these specs asynchronously.
 */
export function collectCandidateSpecs({ platform, env, homeDir }: CollectOptions): CandidateSpec[] {
  const specs: CandidateSpec[] = []
  const seen = new Set<string>()
  const executable = platform === 'win32' ? 'java.exe' : 'java'
  const home = (...segments: string[]): string => path.join(homeDir, ...segments)

  if (env.JAVA_HOME?.trim()) {
    addPath(specs, seen, path.join(env.JAVA_HOME.trim(), 'bin', executable), 'java_home')
  }

  for (const entry of (env.PATH ?? '').split(path.delimiter)) {
    const directory = entry.trim()
    if (directory) addPath(specs, seen, path.join(directory, executable), 'path')
  }

  if (platform === 'win32') {
    const programFiles = [env.ProgramFiles, env['ProgramFiles(x86)']].filter(
      (value): value is string => Boolean(value?.trim())
    )
    const vendors = [
      'Java',
      'Eclipse Adoptium',
      'AdoptOpenJDK',
      'Microsoft',
      'Zulu',
      'BellSoft',
      'Amazon Corretto',
      'Semeru'
    ]

    for (const base of programFiles) {
      for (const vendor of vendors) {
        addPath(specs, seen, path.join(base, vendor, '*', 'bin', 'java.exe'), 'common')
      }
    }

    if (env.LOCALAPPDATA) {
      addPath(
        specs,
        seen,
        path.join(env.LOCALAPPDATA, 'Programs', 'Eclipse Adoptium', '*', 'bin', 'java.exe'),
        'common'
      )
      addPath(
        specs,
        seen,
        path.join(env.LOCALAPPDATA, 'Programs', 'Microsoft', '*', 'bin', 'java.exe'),
        'common'
      )
      addWalk(
        specs,
        seen,
        path.join(
          env.LOCALAPPDATA,
          'Packages',
          'Microsoft.4297127D64EC6_8wekyb3d8bbwe',
          'LocalCache',
          'Local',
          'runtime'
        ),
        'minecraft'
      )
    }

    if (env['ProgramFiles(x86)']) {
      addWalk(
        specs,
        seen,
        path.join(env['ProgramFiles(x86)'], 'Minecraft Launcher', 'runtime'),
        'minecraft'
      )
    }

    if (env.APPDATA) {
      addWalk(specs, seen, path.join(env.APPDATA, '.minecraft', 'runtime'), 'minecraft')
      addWalk(
        specs,
        seen,
        path.join(env.APPDATA, 'PrismLauncher', 'java'),
        'minecraft'
      )
    }

    if (env.ProgramData) {
      addPath(
        specs,
        seen,
        path.join(env.ProgramData, 'chocolatey', 'lib', '*', 'tools', '*', 'bin', 'java.exe'),
        'common'
      )
    }

    addPath(specs, seen, home('.jdks', '*', 'bin', 'java.exe'), 'common')
    addWalk(specs, seen, home('.gradle', 'jdks'), 'common')
    addPath(specs, seen, home('scoop', 'apps', '*', 'current', 'bin', 'java.exe'), 'common')
  }

  if (platform === 'darwin') {
    addPath(
      specs,
      seen,
      '/Library/Java/JavaVirtualMachines/*/Contents/Home/bin/java',
      'system'
    )
    addPath(
      specs,
      seen,
      home('Library', 'Java', 'JavaVirtualMachines', '*', 'Contents', 'Home', 'bin', 'java'),
      'common'
    )
    addPath(specs, seen, '/opt/homebrew/opt/openjdk*/bin/java', 'common')
    addPath(specs, seen, '/usr/local/opt/openjdk*/bin/java', 'common')
    addPath(specs, seen, '/opt/homebrew/Cellar/openjdk*/*/bin/java', 'common')
    addPath(specs, seen, '/usr/local/Cellar/openjdk*/*/bin/java', 'common')
    addWalk(
      specs,
      seen,
      home('Library', 'Application Support', 'minecraft', 'runtime'),
      'minecraft'
    )
    addWalk(specs, seen, home('.jdks'), 'common')
  }

  if (platform === 'linux') {
    addPath(specs, seen, '/usr/lib/jvm/*/bin/java', 'system')
    addPath(specs, seen, '/usr/java/*/bin/java', 'system')
    addPath(specs, seen, '/opt/java/*/bin/java', 'common')
    addPath(specs, seen, '/opt/openjdk*/bin/java', 'common')
    addPath(specs, seen, home('.sdkman', 'candidates', 'java', '*', 'bin', 'java'), 'common')
    addPath(specs, seen, home('.jdks', '*', 'bin', 'java'), 'common')
    addWalk(specs, seen, home('.minecraft', 'runtime'), 'minecraft')
    addWalk(specs, seen, home('.local', 'share', 'minecraft', 'runtime'), 'minecraft')
  }

  return specs
}

export function wildcardToRegExp(segment: string): RegExp {
  const escaped = segment.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*')
  return new RegExp(`^${escaped}$`, process.platform === 'win32' ? 'i' : '')
}
