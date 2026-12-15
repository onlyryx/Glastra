import { app, BrowserWindow, shell } from 'electron'
import { existsSync } from 'node:fs'
import path from 'node:path'
import { IPC } from '@shared/ipc'
import { logger } from './services/logger'
import {
  defaultWindowBounds,
  loadWindowState,
  saveWindowState,
  type StoredWindowState
} from './services/window-state'
import type { AppPaths } from './services/paths'

let mainWindow: BrowserWindow | null = null
let saveTimer: NodeJS.Timeout | null = null

export function getMainWindow(): BrowserWindow | null {
  return mainWindow && !mainWindow.isDestroyed() ? mainWindow : null
}

function windowIconPath(): string | undefined {
  const candidates = app.isPackaged
    ? [path.join(process.resourcesPath, 'icon.png')]
    : [path.join(app.getAppPath(), 'build', 'icon.png')]

  return candidates.find((candidate) => existsSync(candidate))
}

function notifyMaximised(window: BrowserWindow): void {
  if (window.isDestroyed()) return
  window.webContents.send(IPC.windowMaximizedChanged, window.isMaximized())
}

export async function createMainWindow(paths: AppPaths): Promise<BrowserWindow> {
  const statePath = path.join(paths.userData, 'window-state.json')
  const savedState = loadWindowState(statePath)
  const fallback = defaultWindowBounds()
  const isMac = process.platform === 'darwin'

  const window = new BrowserWindow({
    width: savedState?.width ?? fallback.width,
    height: savedState?.height ?? fallback.height,
    ...(savedState?.x !== undefined ? { x: savedState.x } : {}),
    ...(savedState?.y !== undefined ? { y: savedState.y } : {}),
    minWidth: 1080,
    minHeight: 700,
    show: false,
    title: 'Glastra',
    backgroundColor: '#faf6f2',
    frame: isMac,
    ...(isMac ? { titleBarStyle: 'hiddenInset' as const, trafficLightPosition: { x: 18, y: 18 } } : {}),
    ...(windowIconPath() ? { icon: windowIconPath() } : {}),
    webPreferences: {
      preload: path.join(__dirname, '../preload/index.js'),
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      webviewTag: false,
      spellcheck: false
    }
  })

  mainWindow = window

  const persistState = (): void => {
    if (window.isDestroyed()) return

    const bounds = window.isMaximized() ? window.getNormalBounds() : window.getBounds()
    const state: StoredWindowState = {
      x: bounds.x,
      y: bounds.y,
      width: bounds.width,
      height: bounds.height,
      maximized: window.isMaximized()
    }

    try {
      saveWindowState(statePath, state)
    } catch (error) {
      logger.warn('Could not persist window state', { error })
    }
  }

  const schedulePersist = (): void => {
    if (saveTimer) clearTimeout(saveTimer)
    saveTimer = setTimeout(() => {
      saveTimer = null
      persistState()
    }, 500)
  }

  window.on('resize', schedulePersist)
  window.on('move', schedulePersist)
  window.on('maximize', () => {
    notifyMaximised(window)
    schedulePersist()
  })
  window.on('unmaximize', () => {
    notifyMaximised(window)
    schedulePersist()
  })
  window.on('close', () => {
    if (saveTimer) {
      clearTimeout(saveTimer)
      saveTimer = null
    }
    persistState()
  })
  window.on('closed', () => {
    if (mainWindow === window) mainWindow = null
  })

  window.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://')) void shell.openExternal(url)
    return { action: 'deny' }
  })

  window.webContents.on('will-navigate', (event, url) => {
    const devServer = process.env.ELECTRON_RENDERER_URL
    const allowed =
      devServer !== undefined && new URL(url).origin === new URL(devServer).origin

    if (!allowed) event.preventDefault()
  })

  window.webContents.on('will-attach-webview', (event) => {
    event.preventDefault()
  })

  window.webContents.on('render-process-gone', (_event, details) => {
    logger.error('Renderer process terminated unexpectedly', details)
  })

  window.once('ready-to-show', () => {
    if (savedState?.maximized) window.maximize()
    window.show()
  })

  const rendererUrl = process.env.ELECTRON_RENDERER_URL

  if (rendererUrl) {
    await window.loadURL(rendererUrl)
  } else {
    await window.loadFile(path.join(__dirname, '../renderer/index.html'))
  }

  logger.info('Main window created', { dev: Boolean(rendererUrl) })
  return window
}
