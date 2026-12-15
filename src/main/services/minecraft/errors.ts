export type MinecraftErrorCode =
  | 'INVALID_ENTRY'
  | 'INVALID_VERSION'
  | 'INVALID_ASSET_INDEX'
  | 'NETWORK'
  | 'DOWNLOAD'
  | 'FILESYSTEM'
  | 'LAUNCH'
  | 'ABORTED'

export class MinecraftEngineError extends Error {
  readonly code: MinecraftErrorCode

  constructor(code: MinecraftErrorCode, message: string, options?: ErrorOptions) {
    super(message, options)
    this.name = 'MinecraftEngineError'
    this.code = code
  }
}

export function errorMessage(error: unknown): string {
  if (error instanceof Error) return error.message
  return String(error)
}

export function isAbortError(error: unknown): boolean {
  return (
    error instanceof MinecraftEngineError && error.code === 'ABORTED'
  ) || (
    error instanceof Error &&
    (error.name === 'AbortError' || error.name === 'TimeoutError')
  )
}

/** Throws a typed, descriptive abort error when the supplied signal has fired. */
export function throwIfAborted(signal?: AbortSignal): void {
  if (!signal?.aborted) return

  throw abortError(signal)
}

export function abortError(signal?: AbortSignal): MinecraftEngineError {
  return new MinecraftEngineError(
    'ABORTED',
    'The Minecraft operation was cancelled.',
    signal?.reason === undefined ? undefined : { cause: signal.reason }
  )
}
