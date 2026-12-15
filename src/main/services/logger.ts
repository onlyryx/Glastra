import { app } from 'electron'
import { appendFileSync, existsSync, mkdirSync, renameSync, statSync } from 'node:fs'
import path from 'node:path'

type LogLevel = 'info' | 'warn' | 'error'

const MAX_LOG_BYTES = 2 * 1024 * 1024
let logFilePath: string | null = null

export function initLogger(): void {
  try {
    const directory = app.getPath('logs')
    mkdirSync(directory, { recursive: true })
    const target = path.join(directory, 'main.log')

    if (existsSync(target) && statSync(target).size > MAX_LOG_BYTES) {
      renameSync(target, path.join(directory, `main-${Date.now()}.log`))
    }

    logFilePath = target
  } catch {
    logFilePath = null
  }
}

export function getLogFilePath(): string {
  return logFilePath ?? app.getPath('logs')
}

function serialiseMeta(meta: unknown): string {
  if (meta === undefined) return ''

  try {
    return ` ${JSON.stringify(meta, (_key, value: unknown) => {
      if (value instanceof Error) {
        return { name: value.name, message: value.message, stack: value.stack }
      }
      return value
    })}`
  } catch {
    return ' [metadata unavailable]'
  }
}

function write(level: LogLevel, message: string, meta?: unknown): void {
  const line = `${new Date().toISOString()} [${level.toUpperCase()}] ${message}${serialiseMeta(meta)}\n`

  if (level === 'error') console.error(line.trimEnd())
  else if (level === 'warn') console.warn(line.trimEnd())
  else console.log(line.trimEnd())

  if (!logFilePath) return

  try {
    appendFileSync(logFilePath, line, 'utf8')
  } catch {
    // Logging must never crash the launcher.
  }
}

export const logger = {
  info: (message: string, meta?: unknown) => write('info', message, meta),
  warn: (message: string, meta?: unknown) => write('warn', message, meta),
  error: (message: string, meta?: unknown) => write('error', message, meta)
}
