import { execFile } from 'node:child_process'
import { appendFileSync, mkdirSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import type { ChildProcess } from 'node:child_process'
import { net, type BrowserWindow } from 'electron'
import { IPC } from '@shared/ipc'
import type {
  GameInstance,
  GameState,
  JavaRuntime,
  LaunchResult,
  VersionEntry
} from '@shared/models'
import type { OfflineAccount } from './minecraft/types'
import { AppError } from '../errors'
import { logger } from './logger'
import type { AccountService } from './accounts'
import type { InstanceService } from './instances'
import type { JavaService } from './java'
import type { ServerService } from './servers'
import type { FabricService } from './fabric'
import type { NeoForgeService } from './neoforge'
import type { ForgeService } from './forge'
import type { MicrosoftAuthService } from './microsoft-auth'
import type { SettingsService } from './settings'
import type { SaveBackupService } from './save-backups'
import { createMirroredFetch } from './mirror'
import type { AppPaths } from './paths'
import type { VersionService } from './versions'
import { MinecraftEngine } from './minecraft/engine'
import { diagnoseLog } from './diagnostics'
import { DEFAULT_RESOLUTION_HEIGHT, DEFAULT_RESOLUTION_WIDTH } from './minecraft/arguments'
import { isAbortError } from './minecraft/errors'
import type { DownloadProgress } from './minecraft/types'
import { findProvisionedJava, provisionTemurin } from './runtime/java-provisioner'
import { selectJavaRuntime } from './java/launch-runtime'

const MAX_LOG_LINES = 220
const MIN_MEMORY_MB = 512

function autoMemoryMb(): number {
  const totalMb = Math.floor(os.totalmem() / 1024 / 1024)
  return Math.min(4096, Math.max(1024, Math.floor(totalMb / 2)))
}

interface GameServiceOptions {
  paths: AppPaths
  versions: VersionService
  java: JavaService
  accounts: AccountService
  instances: InstanceService
  servers: ServerService
  fabric: FabricService
  neoforge: NeoForgeService
  forge: ForgeService
  microsoft: MicrosoftAuthService
  settings: SettingsService
  saveBackups?: SaveBackupService
  appVersion: string
  getWindow: () => BrowserWindow | null
}

function idleState(): GameState {
  return {
    phase: 'idle',
    versionId: null,
    percent: 0,
    detail: '',
    error: null,
    diagnosis: null,
    startedAt: null,
    exitedAt: null,
    exitCode: null,
    pid: null,
    logs: []
  }
}

function netFetch(): typeof fetch {
  type NetInit = Parameters<typeof net.fetch>[1]

  return ((input: string | URL | Request, init?: RequestInit) => {
    const url = input instanceof URL ? input.toString() : typeof input === 'string' ? input : input.url
    return net.fetch(url, init as NetInit) as unknown as Promise<Response>
  }) as typeof fetch
}

export class GameService {
  private state: GameState = idleState()
  private child: ChildProcess | null = null
  private abortController: AbortController | null = null
  private stopRequested = false
  private emitTimer: NodeJS.Timeout | null = null
  private logFile: string | null = null
  private readonly mirroredFetch: typeof fetch

  constructor(private readonly options: GameServiceOptions) {
    this.mirroredFetch = createMirroredFetch(netFetch(), () => this.options.settings.get().downloadSource)
  }

  private fetchImpl(): typeof fetch {
    return this.mirroredFetch
  }

  getState(): GameState {
    return { ...this.state, logs: [...this.state.logs] }
  }

  async launch(versionId: string, instanceId?: string, serverId?: string): Promise<LaunchResult> {
    if (this.isBusy() || this.state.phase === 'running') {
      return { started: false, message: 'A game is already running or being prepared.' }
    }

    const profile = this.options.accounts.getActiveProfile()
    if (!profile) {
      throw new AppError('VALIDATION', 'Create an account before launching the game.')
    }

    let launchAccount: OfflineAccount = { name: profile.name, uuid: profile.uuid }
    if (profile.type === 'microsoft') {
      const session = await this.options.microsoft.getMinecraftSession(profile.id)
      launchAccount = {
        name: session.name,
        uuid: session.uuid,
        accessToken: session.accessToken,
        userType: 'msa'
      }
    }

    const instance = instanceId ? this.options.instances.getInstance(instanceId) : null
    if (instance) versionId = instance.versionId
    const server = serverId ? this.options.servers.get(serverId) : null

    const manifest = await this.options.versions.getManifest()
    let entry = manifest.versions.find((version) => version.id === versionId)
    if (!entry) {
      throw new AppError('NOT_FOUND', 'That Minecraft version is not in the current manifest.')
    }

    if (instance?.loader === 'fabric') {
      if (!instance.loaderVersion) {
        throw new AppError('VALIDATION', 'This instance has no Fabric loader version.')
      }
      entry = await this.options.fabric.prepare(entry, instance.versionId, instance.loaderVersion)
    }

    this.abortController = new AbortController()
    this.stopRequested = false
    this.logFile = this.createLogFile(versionId)
    this.state = {
      ...idleState(),
      phase: 'checking',
      versionId,
      detail: `Preparing Minecraft ${versionId}${instance ? ` … ${instance.name}` : ''}`
    }
    this.appendLog(`--- Glastra launch: ${versionId} ---`)
    if (instance) {
      this.appendLog(
        `Instance: ${instance.name}${instance.loader === 'fabric' ? ` (Fabric ${instance.loaderVersion ?? '?'})` : ''}`
      )
    }
    if (server) this.appendLog(`Server: ${server.name} (${server.host}:${server.port})`)
    this.appendLog(`Profile: ${profile.name} (${profile.uuid})`)
    this.emit(true)

    void this.run(entry, launchAccount, instance, server)
    return { started: true, message: null }
  }

  async stop(): Promise<void> {
    this.stopRequested = true
    this.abortController?.abort()

    if (!this.child) {
      if (this.isBusy()) {
        this.state = {
          ...this.state,
          phase: 'idle',
          percent: 0,
          detail: 'Launch cancelled.',
          error: null,
          pid: null
        }
        this.emit(true)
      }
      return
    }

    const child = this.child
    this.appendLog('Stopping Minecraft…')

    if (process.platform === 'win32' && child.pid !== undefined) {
      execFile(
        'taskkill',
        ['/pid', String(child.pid), '/T', '/F'],
        { windowsHide: true },
        (error) => {
          if (error) {
            logger.warn('taskkill failed while stopping Minecraft', { error })
            child.kill()
          }
        }
      )
    } else {
      child.kill('SIGTERM')
      setTimeout(() => {
        if (this.child === child) child.kill('SIGKILL')
      }, 5000).unref()
    }
  }

  private async run(
    entry: VersionEntry,
    account: OfflineAccount,
    instance: GameInstance | null,
    server: { id: string; name: string; host: string; port: number } | null
  ): Promise<void> {
    const installDirectory = this.options.paths.game
    const gameDirectory = instance
      ? this.options.instances.getDirectory(instance.id)
      : installDirectory
    const engine = new MinecraftEngine({
      dataDir: installDirectory,
      launcherName: 'Glastra',
      launcherVersion: this.options.appVersion
    })

    try {
      let installEntry = entry
      let javaPath: string | null = null

      if (instance && instance.autoBackup !== false && this.options.saveBackups) {
        try {
          this.patchState({ detail: 'Backing up changed worlds before launch…' })
          this.appendLog('Auto-backup: checking changed worlds…')
          const created = await this.options.saveBackups.autoBackup(instance.id)
          if (created.length > 0) {
            this.appendLog(`Auto-backup: saved ${created.length} world(s) before launch.`)
          }
        } catch (error) {
          logger.warn('Automatic world backup before launch failed', { error })
          this.appendLog('Auto-backup failed; continuing launch.')
        }
        this.throwIfStopped()
      }

      if (instance?.loader === 'neoforge' || instance?.loader === 'forge') {
        const baseInfo = await engine.install(entry, {
          fetchImpl: this.fetchImpl(),
          signal: this.abortController?.signal,
          source: this.options.settings.get().downloadSource,
          onProgress: (progress) => this.handleInstallProgress(progress)
        })
        this.throwIfStopped()
        javaPath = await this.ensureJava(baseInfo.requiredJavaMajor, instance?.launch?.javaPath)
        const loaderName = instance.loader === 'neoforge' ? 'NeoForge' : 'Forge'
        this.appendLog(`Installing ${loaderName} ${instance.loaderVersion ?? 'latest'}…`)
        installEntry =
          instance.loader === 'neoforge'
            ? await this.options.neoforge.install(
                entry,
                instance.versionId,
                instance.loaderVersion ?? 'latest',
                javaPath
              )
            : await this.options.forge.install(
                entry,
                instance.versionId,
                instance.loaderVersion ?? 'latest',
                javaPath
              )
        this.throwIfStopped()
      }

      const info = await engine.install(installEntry, {
        fetchImpl: this.fetchImpl(),
        signal: this.abortController?.signal,
        source: this.options.settings.get().downloadSource,
        onProgress: (progress) => this.handleInstallProgress(progress)
      })

      this.throwIfStopped()

      javaPath ??= await this.ensureJava(info.requiredJavaMajor, instance?.launch?.javaPath)
      this.throwIfStopped()

      this.patchState({
        phase: 'launching',
        percent: 98,
        detail: 'Starting Minecraft…'
      })
      this.appendLog(`Launching with Java: ${javaPath}`)
      if (server) mkdirSync(path.join(gameDirectory, 'quickPlay'), { recursive: true })

      const settings = this.options.settings.get()
      const memoryMb = instance?.launch?.memoryMb ?? settings.memoryMb ?? autoMemoryMb()
      const width = instance?.launch?.windowWidth ?? settings.windowWidth ?? DEFAULT_RESOLUTION_WIDTH
      const height = instance?.launch?.windowHeight ?? settings.windowHeight ?? DEFAULT_RESOLUTION_HEIGHT
      const command = engine.buildLaunchCommand(info, {
        account,
        javaPath,
        gameDir: gameDirectory,
        memoryMb,
        minMemoryMb: MIN_MEMORY_MB,
        width,
        height,
        launcherName: 'Glastra',
        launcherVersion: this.options.appVersion,
        quickConnect: server ? { host: server.host, port: server.port } : undefined
      })

      const launched = await engine.launch(info, {
        account,
        javaPath,
        gameDir: gameDirectory,
        memoryMb,
        minMemoryMb: MIN_MEMORY_MB,
        width,
        height,
        launcherName: 'Glastra',
        launcherVersion: this.options.appVersion,
        quickConnect: server ? { host: server.host, port: server.port } : undefined,
        onLog: (line) => this.appendLog(line)
      })

      this.child = launched.child
      this.patchState({
        phase: 'running',
        percent: 100,
        detail: `Minecraft started (pid ${launched.child.pid ?? 'unknown'})`,
        pid: launched.child.pid ?? null,
        startedAt: Date.now(),
        error: null
      })
      this.appendLog(`Minecraft process started (pid ${launched.child.pid ?? 'unknown'})`)
      this.appendLog(`Command: ${command.args.slice(0, 6).join(' ')} …`)

      if (instance) {
        await this.options.instances.touch(instance.id).catch((error) => {
          logger.warn('Could not update instance last-played timestamp', { error })
        })
      }
      if (server) {
        await this.options.servers.touch(server.id).catch((error) => {
          logger.warn('Could not update server last-played timestamp', { error })
        })
      }

      launched.child.once('exit', (code, signal) => {
        if (this.child === launched.child) this.child = null
        const stopped = this.stopRequested
        const failed = !stopped && code !== 0
        const detail = stopped
          ? 'Minecraft was stopped by the launcher.'
          : `Minecraft exited with code ${code ?? 'unknown'}${signal ? ` (${signal})` : ''}.`

        this.patchState({
          phase: failed ? 'error' : 'exited',
          percent: 100,
          detail,
          error: failed ? detail : null,
          diagnosis: failed ? diagnoseLog(this.state.logs) : null,
          exitCode: code ?? null,
          exitedAt: Date.now(),
          pid: null
        })
        this.appendLog(detail)
        this.appendLog('--- Glastra session ended ---')
      })

      launched.child.once('error', (error) => {
        if (this.child === launched.child) this.child = null
        this.patchState({
          phase: 'error',
          percent: 100,
          detail: 'The Minecraft process could not be started.',
          error: error.message,
          pid: null
        })
        this.appendLog(`Process error: ${error.message}`)
      })
    } catch (error) {
      const aborted = isAbortError(error) || this.stopRequested

      if (aborted) {
        this.appendLog('Launch cancelled.')
        this.patchState({
          phase: 'idle',
          percent: 0,
          detail: 'Launch cancelled.',
          error: null,
          pid: null
        })
        return
      }

      const message = error instanceof Error ? error.message : String(error)
      logger.error('Minecraft launch failed', { error })
      this.appendLog(`ERROR: ${message}`)
      this.patchState({
        phase: 'error',
        percent: 100,
        detail: 'Launch failed.',
        error: message,
        diagnosis: diagnoseLog(this.state.logs),
        pid: null
      })
    }
  }

  private handleInstallProgress(progress: DownloadProgress): void {
    this.patchState({
      phase: 'downloading',
      percent: Math.min(82, Math.round(progress.percent * 0.82)),
      detail:
        progress.total > 0
          ? `${progress.stage} ${progress.completed}/${progress.total}${progress.detail ? ` … ${progress.detail}` : ''}`
          : progress.detail ?? progress.stage
    })
  }

  private async ensureJava(requiredMajor: number, preferredPath?: string): Promise<string> {
    let runtimes: JavaRuntime[] = []

    try {
      const scan = await this.options.java.scan()
      runtimes = scan.runtimes
    } catch (error) {
      logger.warn('Java scan failed before launch; falling back to managed runtime', { error })
    }

    const selection = selectJavaRuntime(runtimes, requiredMajor, preferredPath)
    if (preferredPath && !selection.preferredAccepted) {
      logger.warn('The per-instance Java runtime is unavailable or too old; falling back', {
        preferredPath,
        requiredMajor
      })
      this.appendLog('Instance Java runtime not usable; falling back to automatic selection.')
    }
    if (selection.runtime) return selection.runtime.path

    const managed = await findProvisionedJava(this.options.paths.runtime, requiredMajor)
    if (managed) return managed.path

    this.patchState({
      phase: 'java',
      percent: 84,
      detail: `Downloading Java ${requiredMajor}…`
    })
    this.appendLog(`No suitable Java ${requiredMajor}+ runtime found. Downloading Temurin ${requiredMajor}.`)

    const provisioned = await provisionTemurin({
      runtimeRoot: this.options.paths.runtime,
      requiredMajor,
      fetchImpl: this.fetchImpl(),
      signal: this.abortController?.signal,
      onProgress: (progress) => {
        this.patchState({
          phase: 'java',
          percent: Math.min(96, 84 + Math.round(progress.percent * 0.12)),
          detail:
            progress.stage === 'download'
              ? `Downloading Java ${requiredMajor}…${progress.receivedBytes ? ` ${(progress.receivedBytes / 1024 / 1024).toFixed(1)} MB` : ''}`
              : progress.stage === 'extract'
                ? `Extracting Java ${requiredMajor}…`
                : `Java ${requiredMajor} ready.`
        })
      }
    })

    this.appendLog(`Java runtime ready: ${provisioned.path}`)
    return provisioned.path
  }

  private isBusy(): boolean {
    return (
      this.state.phase === 'checking' ||
      this.state.phase === 'downloading' ||
      this.state.phase === 'java' ||
      this.state.phase === 'launching'
    )
  }

  private throwIfStopped(): void {
    if (!this.stopRequested) return

    const error = new Error('Launch cancelled.')
    error.name = 'AbortError'
    throw error
  }

  private createLogFile(versionId: string): string {
    const directory = this.options.paths.logs
    mkdirSync(directory, { recursive: true })
    const safeVersion = versionId.replace(/[^A-Za-z0-9._-]/g, '_')
    return path.join(directory, `game-${safeVersion}-${Date.now()}.log`)
  }

  private appendLog(line: string): void {
    const trimmed = line.trim()
    if (!trimmed) return

    const clipped = trimmed.length > 4000 ? `${trimmed.slice(0, 4000)}…` : trimmed
    this.state = {
      ...this.state,
      logs: [...this.state.logs, clipped].slice(-MAX_LOG_LINES)
    }

    if (this.logFile) {
      try {
        appendFileSync(this.logFile, `${clipped}\n`, 'utf8')
      } catch {
        // Logging must not break the launch.
      }
    }

    this.scheduleEmit()
  }

  private patchState(patch: Partial<GameState>): void {
    this.state = { ...this.state, ...patch }
    this.scheduleEmit()
  }

  private emit(immediate: boolean): void {
    if (this.emitTimer) {
      clearTimeout(this.emitTimer)
      this.emitTimer = null
    }

    if (!immediate) {
      this.emitTimer = setTimeout(() => {
        this.emitTimer = null
        this.sendState()
      }, 120)
      return
    }

    this.sendState()
  }

  private scheduleEmit(): void {
    if (this.emitTimer) return
    this.emitTimer = setTimeout(() => {
      this.emitTimer = null
      this.sendState()
    }, 120)
  }

  private sendState(): void {
    const window = this.options.getWindow()
    if (!window || window.isDestroyed()) return

    window.webContents.send(IPC.gameStateChanged, this.getState())
  }
}
