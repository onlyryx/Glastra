import { readFileSync, renameSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { screen } from 'electron'

export interface StoredWindowState {
  x?: number
  y?: number
  width: number
  height: number
  maximized: boolean
}

export interface WindowBounds {
  x?: number
  y?: number
  width: number
  height: number
}

const DEFAULT_WIDTH = 1320
const DEFAULT_HEIGHT = 840
const MIN_WIDTH = 1080
const MIN_HEIGHT = 700

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value)
}

export function sanitiseWindowState(raw: unknown): StoredWindowState | null {
  if (typeof raw !== 'object' || raw === null) return null

  const candidate = raw as Record<string, unknown>
  if (!isFiniteNumber(candidate.width) || !isFiniteNumber(candidate.height)) return null

  const displays = screen.getAllDisplays()
  const widest = Math.max(...displays.map((display) => display.workArea.width))
  const tallest = Math.max(...displays.map((display) => display.workArea.height))
  const width = Math.round(Math.min(Math.max(candidate.width, MIN_WIDTH), widest))
  const height = Math.round(Math.min(Math.max(candidate.height, MIN_HEIGHT), tallest))
  const x = isFiniteNumber(candidate.x) ? Math.round(candidate.x) : undefined
  const y = isFiniteNumber(candidate.y) ? Math.round(candidate.y) : undefined

  let visible = false
  if (x !== undefined && y !== undefined) {
    visible = displays.some((display) => {
      const area = display.workArea
      const overlapX = Math.max(0, Math.min(x + width, area.x + area.width) - Math.max(x, area.x))
      const overlapY = Math.max(0, Math.min(y + height, area.y + area.height) - Math.max(y, area.y))
      return overlapX >= 120 && overlapY >= 100
    })
  }

  return {
    ...(visible && x !== undefined ? { x } : {}),
    ...(visible && y !== undefined ? { y } : {}),
    width,
    height,
    maximized: candidate.maximized === true
  }
}

export function loadWindowState(filePath: string): StoredWindowState | null {
  try {
    const raw: unknown = JSON.parse(readFileSync(filePath, 'utf8'))
    return sanitiseWindowState(raw)
  } catch {
    return null
  }
}

export function saveWindowState(filePath: string, state: StoredWindowState): void {
  const temporary = `${filePath}.tmp`
  writeFileSync(temporary, `${JSON.stringify(state, null, 2)}\n`, 'utf8')
  renameSync(temporary, path.resolve(filePath))
}

export function defaultWindowBounds(): WindowBounds {
  const primary = screen.getPrimaryDisplay().workArea
  const width = Math.min(DEFAULT_WIDTH, primary.width - 48)
  const height = Math.min(DEFAULT_HEIGHT, primary.height - 48)

  return {
    width: Math.max(width, MIN_WIDTH),
    height: Math.max(height, MIN_HEIGHT)
  }
}
