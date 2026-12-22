import { create } from 'zustand'
import type {
  AccountState,
  AppSettings,
  AppUpdateState,
  CreateInstanceInput,
  MicrosoftDeviceCode,
  MicrosoftLoginResult,
  FabricLoaderVersion,
  GameDirectoryInfo,
  GameInstance,
  GameState,
  InstanceExportResult,
  InstanceState,
  JavaScanResult,
  OpenDirectoryKind,
  RenameInstanceInput,
  UpdateInstanceInput,
  SaveOfflineProfileInput,
  SaveServerInput,
  ServerEntry,
  ServerState,
  ServerStatus,
  SettingsPatch,
  SystemInfo,
  VersionManifest
} from '@shared/models'
import { api, ApiError } from '../lib/api'
import type { MessageKey } from '../i18n/messages'

export type Route = 'home' | 'versions' | 'library' | 'discover' | 'servers' | 'settings'
export type LoadStatus = 'idle' | 'loading' | 'ready' | 'error'
export type ToastTone = 'info' | 'success' | 'warning' | 'error'

export interface Toast {
  id: number
  messageKey: MessageKey
  tone: ToastTone
  params?: Record<string, string | number>
  leaving?: boolean
}

export interface LaunchTarget {
  versionId: string
  instanceId?: string
  instanceName?: string
  serverId?: string
  serverName?: string
  serverAddress?: string
}

export const IDLE_GAME: GameState = {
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

interface AppState {
  route: Route
  booted: boolean
  bootError: string | null
  settings: AppSettings | null
  system: SystemInfo | null
  /** Data URL of the user-picked launcher background, or null. */
  customBackground: string | null
  manifest: VersionManifest | null
  manifestStatus: LoadStatus
  manifestError: string | null
  selectedVersionId: string | null
  java: JavaScanResult | null
  javaStatus: LoadStatus
  javaError: string | null
  accounts: AccountState | null
  accountDialogOpen: boolean
  gameDirectory: GameDirectoryInfo | null
  instances: InstanceState | null
  fabricLoaderVersions: FabricLoaderVersion[]
  fabricLoaderStatus: LoadStatus
  neoforgeVersions: string[]
  neoforgeStatus: LoadStatus
  forgeVersions: string[]
  forgeStatus: LoadStatus
  servers: ServerState | null
  launchDialogOpen: boolean
  launchTarget: LaunchTarget | null
  game: GameState
  appUpdate: AppUpdateState | null
  localImportPath: string | null
  toasts: Toast[]
  initialize: () => Promise<void>
  navigate: (route: Route) => void
  updateSettings: (patch: SettingsPatch) => Promise<boolean>
  loadCustomBackground: () => Promise<void>
  chooseCustomBackground: () => Promise<boolean>
  removeCustomBackground: () => Promise<boolean>
  refreshManifest: (force?: boolean, silent?: boolean) => Promise<void>
  scanJava: (force?: boolean, silent?: boolean) => Promise<void>
  chooseJava: () => Promise<void>
  loadAccounts: () => Promise<void>
  loadGameDirectory: () => Promise<void>
  chooseGameDirectory: () => Promise<void>
  useOfficialGameDirectory: () => Promise<void>
  resetGameDirectory: () => Promise<void>
  loadInstances: () => Promise<void>
  applyInstanceState: (state: InstanceState) => void
  loadFabricLoaderVersions: (gameVersion: string) => Promise<void>
  loadNeoForgeVersions: (gameVersion: string) => Promise<void>
  loadForgeVersions: (gameVersion: string) => Promise<void>
  createInstance: (input: CreateInstanceInput) => Promise<boolean>
  renameInstance: (input: RenameInstanceInput) => Promise<boolean>
  updateInstance: (input: UpdateInstanceInput) => Promise<boolean>
  removeInstance: (id: string) => Promise<boolean>
  duplicateInstance: (id: string) => Promise<boolean>
  exportInstance: (id: string) => Promise<InstanceExportResult | null>
  importInstance: () => Promise<boolean>
  setActiveInstance: (id: string | null) => Promise<void>
  chooseLaunchVersion: (id: string) => Promise<void>
  chooseLaunchInstance: (instance: GameInstance) => Promise<void>
  openInstanceDirectory: (id: string) => Promise<void>
  loadServers: () => Promise<void>
  saveServer: (input: SaveServerInput) => Promise<boolean>
  removeServer: (id: string) => Promise<boolean>
  pingServer: (id: string) => Promise<ServerStatus | null>
  launchServer: (server: ServerEntry) => void
  openLaunchDialog: (target: LaunchTarget) => void
  closeLaunchDialog: () => void
  launchInstance: (instance: GameInstance) => void
  setAccountDialogOpen: (open: boolean) => void
  saveOfflineProfile: (name: string, profileId?: string) => Promise<boolean>
  setActiveProfile: (profileId: string) => Promise<void>
  refreshSkin: (profileId: string) => Promise<boolean>
  startMicrosoftLogin: () => Promise<MicrosoftDeviceCode>
  pollMicrosoftLogin: (deviceCode: string) => Promise<MicrosoftLoginResult | null>
  launchGame: (versionId: string, instanceId?: string, serverId?: string) => Promise<boolean>
  stopGame: () => Promise<void>
  setGameState: (state: GameState) => void
  setAppUpdateState: (state: AppUpdateState) => void
  checkForUpdates: () => Promise<void>
  installUpdate: () => Promise<void>
  openLocalImport: (path: string) => void
  closeLocalImport: () => void
  openDirectory: (kind: OpenDirectoryKind) => Promise<void>
  openExternal: (url: string) => Promise<void>
  setSelectedVersion: (id: string) => void
  pushToast: (
    messageKey: MessageKey,
    tone?: ToastTone,
    params?: Record<string, string | number>
  ) => void
  dismissToast: (id: number) => void
}

let initializePromise: Promise<void> | null = null
let toastSequence = 0

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

export const useAppStore = create<AppState>((set, get) => ({
  route: 'home',
  booted: false,
  bootError: null,
  settings: null,
  system: null,
  customBackground: null,
  manifest: null,
  manifestStatus: 'idle',
  manifestError: null,
  selectedVersionId: null,
  java: null,
  javaStatus: 'idle',
  javaError: null,
  accounts: null,
  accountDialogOpen: false,
  gameDirectory: null,
  instances: null,
  fabricLoaderVersions: [],
  fabricLoaderStatus: 'idle',
  neoforgeVersions: [],
  neoforgeStatus: 'idle',
  forgeVersions: [],
  forgeStatus: 'idle',
  servers: null,
  launchDialogOpen: false,
  launchTarget: null,
  game: IDLE_GAME,
  appUpdate: null,
  localImportPath: null,
  toasts: [],

  initialize: () => {
    if (get().booted) return Promise.resolve()
    if (initializePromise) return initializePromise

    set({ bootError: null })

    initializePromise = (async () => {
      try {
        const data = await api.bootstrap()
        set({
          settings: data.settings,
          system: data.system,
          booted: true,
          bootError: null
        })

        void get().refreshManifest(false, true)
        void get().scanJava(false, true)
        void get().loadAccounts()
        void get().loadGameDirectory()
        void get().loadInstances()
        void get().loadServers()
        void get().loadCustomBackground()
      } catch (error) {
        set({ bootError: errorMessage(error) })
        initializePromise = null
      }
    })()

    return initializePromise
  },

  navigate: (route) => set({ route }),

  updateSettings: async (patch) => {
    const previous = get().settings
    if (!previous) return false

    set({ settings: { ...previous, ...patch } })

    try {
      const saved = await api.updateSettings(patch)
      set({ settings: saved })

      if (Object.prototype.hasOwnProperty.call(patch, 'gameDirectory')) {
        await get().loadGameDirectory()
      }

      return true
    } catch {
      set({ settings: previous })
      get().pushToast('toast.settingsError', 'error')
      return false
    }
  },

  loadCustomBackground: async () => {
    try {
      set({ customBackground: await api.customBackground() })
    } catch {
      set({ customBackground: null })
    }
  },

  chooseCustomBackground: async () => {
    try {
      const data = await api.chooseCustomBackground()
      if (data) set({ customBackground: data })
      return true
    } catch (error) {
      get().pushToast('toast.backgroundError', 'error', { message: errorMessage(error) })
      return false
    }
  },

  removeCustomBackground: async () => {
    try {
      await api.removeCustomBackground()
      set({ customBackground: null })
      return true
    } catch (error) {
      get().pushToast('toast.backgroundError', 'error', { message: errorMessage(error) })
      return false
    }
  },

  refreshManifest: async (force = false, silent = false) => {
    if (get().manifestStatus === 'loading') return

    set({ manifestStatus: 'loading', manifestError: null })

    try {
      const manifest = await api.manifest(force)
      const selected = get().selectedVersionId

      set({
        manifest,
        manifestStatus: 'ready',
        selectedVersionId:
          selected && manifest.versions.some((version) => version.id === selected)
            ? selected
            : manifest.latest.release
      })

      if (manifest.stale && !silent) {
        get().pushToast('toast.manifestStale', 'warning')
      }
    } catch (error) {
      set({ manifestStatus: 'error', manifestError: errorMessage(error) })
      if (!silent) get().pushToast('toast.manifestError', 'error')
    }
  },

  scanJava: async (force = false, silent = false) => {
    if (get().javaStatus === 'loading') return

    set({ javaStatus: 'loading', javaError: null })

    try {
      const java = await api.scanJava(force)
      set({ java, javaStatus: 'ready' })

      if (!silent) {
        get().pushToast('toast.javaScanDone', 'success', { count: java.runtimes.length })
      }
    } catch (error) {
      set({ javaStatus: 'error', javaError: errorMessage(error) })
      if (!silent) get().pushToast('toast.javaScanError', 'error')
    }
  },

  chooseJava: async () => {
    try {
      const result = await api.chooseJava()

      if (result.canceled) return

      if ('error' in result) {
        get().pushToast('toast.javaInvalid', 'error')
        return
      }

      const saved = await get().updateSettings({ javaPath: result.runtime.path })
      if (!saved) return

      get().pushToast('toast.javaSelected', 'success', { version: result.runtime.version })
      await get().scanJava(true, true)
    } catch {
      get().pushToast('toast.javaScanError', 'error')
    }
  },

  loadAccounts: async () => {
    try {
      const accounts: AccountState = await api.accounts.get()
      set({ accounts })
    } catch {
      set({ accounts: { profiles: [], activeProfileId: null, activeProfile: null } })
    }
  },

  loadGameDirectory: async () => {
    try {
      const gameDirectory = await api.game.directoryInfo()
      const system = get().system
      set({
        gameDirectory,
        ...(system ? { system: { ...system, gameDirectory: gameDirectory.path } } : {})
      })
    } catch {
      set({ gameDirectory: null })
    }
  },

  chooseGameDirectory: async () => {
    try {
      const selection = await api.chooseGameDirectory()
      if (selection.canceled) return
      await get().updateSettings({ gameDirectory: selection.path })
    } catch {
      get().pushToast('toast.settingsError', 'error')
    }
  },

  useOfficialGameDirectory: async () => {
    const info = get().gameDirectory
    if (!info?.officialExists) return
    await get().updateSettings({ gameDirectory: info.officialPath })
  },

  resetGameDirectory: async () => {
    await get().updateSettings({ gameDirectory: null })
  },

  applyInstanceState: (state) => {
    set({ instances: state })
  },

  loadInstances: async () => {
    try {
      const instances = await api.instances.get()
      set({ instances })
    } catch {
      set({ instances: { instances: [], activeInstanceId: null } })
    }
  },

  loadFabricLoaderVersions: async (gameVersion) => {
    set({ fabricLoaderStatus: 'loading' })
    try {
      const fabricLoaderVersions = await api.fabric.loaderVersions(gameVersion)
      set({ fabricLoaderVersions, fabricLoaderStatus: 'ready' })
    } catch {
      set({ fabricLoaderVersions: [], fabricLoaderStatus: 'error' })
    }
  },

  loadNeoForgeVersions: async (gameVersion) => {
    set({ neoforgeStatus: 'loading' })
    try {
      const neoforgeVersions = await api.neoforge.loaderVersions(gameVersion)
      set({ neoforgeVersions, neoforgeStatus: 'ready' })
    } catch {
      set({ neoforgeVersions: [], neoforgeStatus: 'error' })
    }
  },

  loadForgeVersions: async (gameVersion) => {
    set({ forgeStatus: 'loading' })
    try {
      const forgeVersions = await api.forge.loaderVersions(gameVersion)
      set({ forgeVersions, forgeStatus: 'ready' })
    } catch {
      set({ forgeVersions: [], forgeStatus: 'error' })
    }
  },

  createInstance: async (input) => {
    try {
      const instances = await api.instances.create(input)
      set({ instances })
      return true
    } catch {
      get().pushToast('toast.instanceError', 'error')
      return false
    }
  },

  duplicateInstance: async (id) => {
    try {
      const instances = await api.instances.duplicate(id)
      set({ instances })
      get().pushToast('toast.instanceDuplicated', 'success')
      return true
    } catch (error) {
      get().pushToast('toast.instanceErrorDetail', 'error', { message: errorMessage(error) })
      return false
    }
  },

  exportInstance: async (id) => {
    try {
      const result = await api.instances.exportArchive(id)
      if (!result.canceled) {
        get().pushToast('toast.instanceExported', 'success', { path: result.path ?? '' })
      }
      return result
    } catch (error) {
      get().pushToast('toast.instanceExportError', 'error', { message: errorMessage(error) })
      return null
    }
  },

  importInstance: async () => {
    try {
      const result = await api.instances.importArchive()
      if (result.canceled || !result.state) return false
      set({ instances: result.state })
      get().pushToast('toast.instanceImported', 'success')
      return true
    } catch (error) {
      get().pushToast('toast.instanceImportError', 'error', { message: errorMessage(error) })
      return false
    }
  },

  renameInstance: async (input) => {
    try {
      const instances = await api.instances.rename(input)
      set({ instances })
      return true
    } catch {
      get().pushToast('toast.instanceError', 'error')
      return false
    }
  },

  updateInstance: async (input) => {
    try {
      const instances = await api.instances.update(input)
      set({ instances })
      return true
    } catch (error) {
      get().pushToast('toast.instanceErrorDetail', 'error', { message: errorMessage(error) })
      return false
    }
  },

  removeInstance: async (id) => {
    try {
      const instances = await api.instances.remove(id)
      set({ instances })
      return true
    } catch {
      get().pushToast('toast.instanceError', 'error')
      return false
    }
  },

  setActiveInstance: async (id) => {
    try {
      const instances = await api.instances.setActive(id)
      const active = id ? instances.instances.find((instance) => instance.id === id) : null
      set(active ? { instances, selectedVersionId: active.versionId } : { instances })
    } catch {
      get().pushToast('toast.instanceError', 'error')
    }
  },

  chooseLaunchVersion: async (id) => {
    set({ selectedVersionId: id })
    if (get().instances?.activeInstanceId) {
      try {
        const instances = await api.instances.setActive(null)
        set({ instances })
      } catch {
        get().pushToast('toast.instanceError', 'error')
      }
    }
  },

  chooseLaunchInstance: async (instance) => {
    set({ selectedVersionId: instance.versionId })
    if (get().instances?.activeInstanceId !== instance.id) {
      try {
        const instances = await api.instances.setActive(instance.id)
        set({ instances })
      } catch {
        get().pushToast('toast.instanceError', 'error')
      }
    }
  },

  openInstanceDirectory: async (id) => {
    try {
      await api.instances.openDirectory(id)
    } catch {
      get().pushToast('toast.openError', 'error')
    }
  },

  loadServers: async () => {
    try {
      const servers = await api.servers.get()
      set({ servers })
    } catch {
      set({ servers: { servers: [] } })
    }
  },

  saveServer: async (input) => {
    try {
      const servers = await api.servers.save(input)
      set({ servers })
      return true
    } catch {
      get().pushToast('toast.serverError', 'error')
      return false
    }
  },

  removeServer: async (id) => {
    try {
      const servers = await api.servers.remove(id)
      set({ servers })
      return true
    } catch {
      get().pushToast('toast.serverError', 'error')
      return false
    }
  },

  pingServer: async (id) => {
    try {
      return await api.servers.ping(id)
    } catch {
      return null
    }
  },

  launchServer: (server) => {
    const state = get()
    const activeInstance =
      state.instances?.instances.find(
        (instance) => instance.id === state.instances?.activeInstanceId
      ) ?? null
    const versionId = activeInstance?.versionId ?? state.selectedVersionId
    if (!versionId) return

    get().openLaunchDialog({
      versionId,
      instanceId: activeInstance?.id,
      instanceName: activeInstance?.name,
      serverId: server.id,
      serverName: server.name,
      serverAddress:
        server.port === 25565 ? server.host : `${server.host}:${server.port}`
    })
  },

  openLaunchDialog: (target) => set({ launchDialogOpen: true, launchTarget: target }),
  closeLaunchDialog: () => set({ launchDialogOpen: false }),

  launchInstance: (instance) => {
    // Opening the launch dialog from a library card also makes that instance
    // the current launch target, so Home reflects what was just selected.
    void get().chooseLaunchInstance(instance)
    get().openLaunchDialog({
      versionId: instance.versionId,
      instanceId: instance.id,
      instanceName: instance.name
    })
  },

  setAccountDialogOpen: (open) => set({ accountDialogOpen: open }),

  saveOfflineProfile: async (name, profileId) => {
    const input: SaveOfflineProfileInput = profileId ? { name, profileId } : { name }

    try {
      const accounts = await api.accounts.saveOffline(input)
      set({ accounts })
      return true
    } catch {
      get().pushToast('toast.accountSaveError', 'error')
      return false
    }
  },

  setActiveProfile: async (profileId) => {
    try {
      const accounts = await api.accounts.setActive(profileId)
      set({ accounts })
    } catch {
      get().pushToast('toast.accountSaveError', 'error')
    }
  },

  refreshSkin: async (profileId) => {
    try {
      const result = await api.accounts.refreshSkin(profileId)
      set({ accounts: result.accounts })
      get().pushToast(
        result.skinChanged ? 'toast.skinUpdated' : 'toast.skinUpToDate',
        result.skinChanged ? 'success' : 'info'
      )
      return true
    } catch (error) {
      get().pushToast(
        error instanceof ApiError && error.code === 'AUTH_EXPIRED'
          ? 'toast.skinExpired'
          : 'toast.skinError',
        'error',
        { message: errorMessage(error) }
      )
      return false
    }
  },

  startMicrosoftLogin: async () => api.accounts.startMicrosoft(),

  pollMicrosoftLogin: async (deviceCode) => {
    try {
      const result = await api.accounts.pollMicrosoft(deviceCode)
      if (result.status === 'success') set({ accounts: result.accounts })
      return result
    } catch {
      return null
    }
  },

  launchGame: async (versionId, instanceId, serverId) => {
    try {
      set({ launchDialogOpen: true })
      let resolvedInstanceId = instanceId
      if (!resolvedInstanceId) {
        // A plain version launch gets its own isolated quick instance so saves
        // and mods never land in the shared / official .minecraft folder.
        const prepared = await api.instances.ensureQuick(versionId)
        resolvedInstanceId = prepared.instance.id
        set((state) => ({
          instances: prepared.state,
          launchTarget: state.launchTarget
            ? {
                ...state.launchTarget,
                instanceId: prepared.instance.id,
                instanceName: prepared.instance.name
              }
            : state.launchTarget
        }))
      }
      const result = await api.game.launch(versionId, resolvedInstanceId, serverId)

      if (!result.started) {
        get().pushToast('toast.launchError', 'error')
        return false
      }

      return true
    } catch {
      get().pushToast('toast.launchError', 'error')
      return false
    }
  },

  stopGame: async () => {
    try {
      await api.game.stop()
    } catch {
      get().pushToast('toast.launchError', 'error')
    }
  },

  setGameState: (game) => {
    const wasRunning = get().game.phase === 'running'
    set({ game })
    if (game.phase === 'running' && !wasRunning) {
      void get().loadInstances()
      void get().loadServers()
    }
  },

  setAppUpdateState: (state) => {
    const previous = get().appUpdate
    set({ appUpdate: state })
    if (state.status === 'downloaded' && previous?.status !== 'downloaded') {
      get().pushToast('update.downloadedToast', 'success', {
        version: state.latestVersion ?? ''
      })
    }
  },

  checkForUpdates: async () => {
    try {
      const state = await api.updates.check()
      get().setAppUpdateState(state)
      if (state.status === 'not-available') {
        get().pushToast('update.notAvailableToast', 'info')
      } else if (state.status === 'error') {
        get().pushToast('update.checkFailedToast', 'error')
      }
    } catch {
      get().pushToast('update.checkFailedToast', 'error')
    }
  },

  installUpdate: async () => {
    try {
      const state = await api.updates.install()
      set({ appUpdate: state })
    } catch {
      get().pushToast('update.installFailedToast', 'error')
    }
  },

  openLocalImport: (path) => set({ localImportPath: path }),
  closeLocalImport: () => set({ localImportPath: null }),

  openDirectory: async (kind) => {
    try {
      await api.openDirectory(kind)
    } catch {
      get().pushToast('toast.openError', 'error')
    }
  },

  openExternal: async (url) => {
    try {
      await api.openExternal(url)
    } catch {
      get().pushToast('toast.openError', 'error')
    }
  },

  setSelectedVersion: (id) => set({ selectedVersionId: id }),

  pushToast: (messageKey, tone = 'info', params) => {
    const id = ++toastSequence

    set((state) => ({
      toasts: [...state.toasts.slice(-2), { id, messageKey, tone, params }]
    }))

    window.setTimeout(() => get().dismissToast(id), 4600)
  },

  dismissToast: (id) => {
    const toast = get().toasts.find((candidate) => candidate.id === id)
    if (!toast || toast.leaving) return

    // Mark first so the exit animation plays, then remove from the list.
    set((state) => ({
      toasts: state.toasts.map((candidate) =>
        candidate.id === id ? { ...candidate, leaving: true } : candidate
      )
    }))
    window.setTimeout(() => {
      set((state) => ({ toasts: state.toasts.filter((candidate) => candidate.id !== id) }))
    }, 200)
  }
}))
