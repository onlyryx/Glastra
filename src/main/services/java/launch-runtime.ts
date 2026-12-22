import path from 'node:path'
import type { JavaRuntime } from '@shared/models'

export interface JavaRuntimeSelection {
  runtime: JavaRuntime | null
  /** True when no per-instance runtime was requested, or the requested one was accepted. */
  preferredAccepted: boolean
}

function samePath(left: string, right: string): boolean {
  const normalise = (value: string): string => {
    const resolved = path.resolve(value)
    return process.platform === 'win32' ? resolved.toLowerCase() : resolved
  }
  return normalise(left) === normalise(right)
}

/**
 * Chooses the Java runtime used for a launch:
 * 1. the per-instance runtime when it is 64-bit and new enough;
 * 2. the manually configured global runtime when it is suitable;
 * 3. the lowest suitable major version (keeps older packs on their expected Java).
 *
 * Previously the global setting was sorted away by major, so a user-selected
 * Java could be silently ignored in favour of another installed runtime.
 */
export function selectJavaRuntime(
  runtimes: JavaRuntime[],
  requiredMajor: number,
  preferredPath?: string
): JavaRuntimeSelection {
  const suitable = runtimes
    .filter((runtime) => runtime.is64Bit && runtime.major >= requiredMajor)
    .sort((left, right) => left.major - right.major || left.path.localeCompare(right.path))

  if (preferredPath) {
    const preferred = suitable.find((runtime) => samePath(runtime.path, preferredPath))
    if (preferred) return { runtime: preferred, preferredAccepted: true }
  }

  const configured = suitable.find((runtime) => runtime.source === 'configured')
  return {
    runtime: configured ?? suitable[0] ?? null,
    preferredAccepted: !preferredPath
  }
}
