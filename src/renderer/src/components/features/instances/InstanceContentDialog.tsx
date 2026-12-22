import { useEffect, useState } from 'react'
import {
  Archive,
  ArrowUpCircle,
  Boxes,
  FolderOpen,
  Image,
  Loader2,
  Package,
  RefreshCw,
  RotateCcw,
  Save,
  Sparkles,
  Trash2
} from 'lucide-react'
import type {
  GameInstance,
  InstanceContent,
  InstanceContentFolder,
  ModpackInstallProgress,
  ModpackStatus,
  ModrinthUpdateEntry,
  SaveState
} from '@shared/models'
import { useI18n } from '../../../i18n/I18nProvider'
import type { MessageKey } from '../../../i18n/messages'
import { useAppStore } from '../../../store/useAppStore'
import { api } from '../../../lib/api'
import { cn } from '../../../lib/cn'
import { Badge } from '../../ui/Badge'
import { Button } from '../../ui/Button'
import { Modal } from '../../ui/Modal'
import { Switch } from '../../ui/Switch'

type ContentTab = 'mods' | 'resourcepacks' | 'shaderpacks' | 'saves'

function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`
}

export function InstanceContentDialog({
  instance,
  onClose
}: {
  instance: GameInstance | null
  onClose: () => void
}): React.JSX.Element {
  const { t } = useI18n()
  const pushToast = useAppStore((state) => state.pushToast)
  const [content, setContent] = useState<InstanceContent | null>(null)
  const [loading, setLoading] = useState(false)
  const [tab, setTab] = useState<ContentTab>('mods')
  const [busyFile, setBusyFile] = useState<string | null>(null)
  const [busyPack, setBusyPack] = useState<string | null>(null)
  const [pendingDelete, setPendingDelete] = useState<string | null>(null)
  const [updates, setUpdates] = useState<ModrinthUpdateEntry[] | null>(null)
  const [checkingUpdates, setCheckingUpdates] = useState(false)
  const [updatingIds, setUpdatingIds] = useState<Set<string>>(new Set())
  const [saves, setSaves] = useState<SaveState | null>(null)
  const [busySave, setBusySave] = useState<string | null>(null)
  const [modpack, setModpack] = useState<ModpackStatus | null>(null)
  const [updatingPack, setUpdatingPack] = useState(false)
  const [packProgress, setPackProgress] = useState<ModpackInstallProgress | null>(null)

  useEffect(() => api.modrinth.onModpackProgress(setPackProgress), [])

  const instanceId = instance?.id ?? null

  const load = async (): Promise<void> => {
    if (!instanceId) return
    setLoading(true)
    try {
      setContent(await api.instances.content(instanceId))
    } catch {
      pushToast('toast.instanceError', 'error')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    if (!instanceId) return
    setTab('mods')
    setPendingDelete(null)
    setContent(null)
    setUpdates(null)
    setSaves(null)
    setModpack(null)
    void load()
    void loadSaves()
    void loadModpack()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [instanceId])

  const toggleMod = async (fileName: string, enabled: boolean): Promise<void> => {
    if (!instanceId) return
    setBusyFile(fileName)
    try {
      setContent(await api.instances.setModEnabled(instanceId, fileName, enabled))
    } catch {
      pushToast('toast.instanceError', 'error')
    } finally {
      setBusyFile(null)
    }
  }

  const deleteMod = async (fileName: string): Promise<void> => {
    if (!instanceId) return
    setBusyFile(fileName)
    try {
      setContent(await api.instances.deleteMod(instanceId, fileName))
      setPendingDelete(null)
    } catch {
      pushToast('toast.instanceError', 'error')
    } finally {
      setBusyFile(null)
    }
  }

  const setPackEnabled = async (fileName: string, enabled: boolean): Promise<void> => {
    if (!instanceId) return
    setBusyPack(fileName)
    try {
      setContent(await api.instances.setResourcePackEnabled(instanceId, fileName, enabled))
    } catch {
      pushToast('toast.instanceError', 'error')
    } finally {
      setBusyPack(null)
    }
  }

  const setShader = async (fileName: string | null, source: string): Promise<void> => {
    if (!instanceId) return
    setBusyPack(source)
    try {
      setContent(await api.instances.setShaderPack(instanceId, fileName))
    } catch {
      pushToast('toast.instanceError', 'error')
    } finally {
      setBusyPack(null)
    }
  }

  const checkUpdates = async (): Promise<void> => {
    if (!instanceId || tab === 'saves') return
    setCheckingUpdates(true)
    try {
      const result = await api.modrinth.checkUpdates(instanceId, [tab])
      setUpdates(result.updates)
      if (result.updates.length === 0) {
        pushToast('instance.updatesNone', 'success', { checked: result.checked })
      } else {
        pushToast('instance.updatesFound', 'info', { count: result.updates.length })
      }
    } catch (error) {
      pushToast('instance.updatesError', 'error', {
        message: error instanceof Error ? error.message : ''
      })
      setUpdates(null)
    } finally {
      setCheckingUpdates(false)
    }
  }

  const applyUpdates = async (projectIds: string[]): Promise<void> => {
    if (!instanceId || projectIds.length === 0) return
    setUpdatingIds(new Set(projectIds))
    try {
      setContent(await api.modrinth.applyUpdates(instanceId, projectIds))
      setUpdates((current) =>
        current ? current.filter((entry) => !projectIds.includes(entry.projectId)) : current
      )
      pushToast('instance.updatesApplied', 'success', { count: projectIds.length })
    } catch (error) {
      pushToast('instance.updatesError', 'error', {
        message: error instanceof Error ? error.message : ''
      })
    } finally {
      setUpdatingIds(new Set())
    }
  }

  const loadSaves = async (): Promise<void> => {
    if (!instanceId) return
    try {
      setSaves(await api.instances.saves(instanceId))
    } catch {
      pushToast('toast.instanceError', 'error')
    }
  }

  const backupSave = async (saveName: string): Promise<void> => {
    if (!instanceId) return
    setBusySave(saveName)
    try {
      setSaves(await api.instances.backupSave(instanceId, saveName))
      pushToast('instance.saveBackedUp', 'success', { name: saveName })
    } catch (error) {
      pushToast('instance.saveError', 'error', {
        message: error instanceof Error ? error.message : ''
      })
    } finally {
      setBusySave(null)
    }
  }

  const restoreSave = async (fileName?: string): Promise<void> => {
    if (!instanceId) return
    setBusySave(fileName ?? 'restore')
    try {
      setSaves(await api.instances.restoreSave(instanceId, fileName))
      pushToast('instance.saveRestored', 'success')
    } catch (error) {
      pushToast('instance.saveError', 'error', {
        message: error instanceof Error ? error.message : ''
      })
    } finally {
      setBusySave(null)
    }
  }

  const removeBackup = async (fileName: string): Promise<void> => {
    if (!instanceId) return
    setBusySave(fileName)
    try {
      setSaves(await api.instances.removeSaveBackup(instanceId, fileName))
    } catch {
      pushToast('toast.instanceError', 'error')
    } finally {
      setBusySave(null)
    }
  }

  const openBackups = async (): Promise<void> => {
    if (!instanceId) return
    try {
      await api.instances.openSaveBackups(instanceId)
    } catch {
      pushToast('toast.openError', 'error')
    }
  }

  const loadModpack = async (): Promise<void> => {
    if (!instanceId) return
    try {
      setModpack(await api.modrinth.modpackStatus(instanceId))
    } catch {
      setModpack(null)
    }
  }

  const updateModpack = async (): Promise<void> => {
    if (!instanceId) return
    setUpdatingPack(true)
    setPackProgress(null)
    try {
      const result = await api.modrinth.updateModpack(instanceId)
      if (result.updated) {
        pushToast('instance.modpackUpdated', 'success', {
          version: result.versionNumber ?? '',
          added: result.added,
          replaced: result.replaced,
          removed: result.removed
        })
        if (result.preserved > 0) {
          pushToast('instance.modpackPreserved', 'info', { count: result.preserved })
        }
      } else {
        pushToast('instance.modpackUpToDate', 'success')
      }
      await Promise.all([load(), loadModpack()])
    } catch (error) {
      const message = error instanceof Error ? error.message : ''
      if (/cancel/i.test(message)) {
        pushToast('discover.modpackCancelled', 'info')
        await Promise.all([load(), loadModpack()])
      } else {
        pushToast('instance.modpackError', 'error', { message })
      }
    } finally {
      setUpdatingPack(false)
      setPackProgress(null)
    }
  }

  const openFolder = async (folder: InstanceContentFolder): Promise<void> => {
    if (!instanceId) return
    try {
      await api.instances.openContentFolder(instanceId, folder)
    } catch {
      pushToast('toast.openError', 'error')
    }
  }

  const mods = content?.mods ?? []
  const resourcePacks = content?.resourcePacks ?? []
  const shaderPacks = content?.shaderPacks ?? []
  const saveEntries = saves?.saves ?? []
  const backupEntries = saves?.backups ?? []
  const canCheckUpdates = instance !== null
  const visibleUpdates =
    updates === null
      ? null
      : updates.filter((entry) => tab !== 'saves' && entry.folder === tab)
  const activeCount =
    tab === 'mods'
      ? mods.length
      : tab === 'resourcepacks'
        ? resourcePacks.length
        : tab === 'shaderpacks'
          ? shaderPacks.length
          : saveEntries.length
  const tabItems: Array<{ id: ContentTab; label: string; icon: typeof Boxes; count: number }> = [
    { id: 'mods', label: t('instance.tabs.mods'), icon: Boxes, count: mods.length },
    {
      id: 'resourcepacks',
      label: t('instance.tabs.resourcePacks'),
      icon: Image,
      count: resourcePacks.length
    },
    {
      id: 'shaderpacks',
      label: t('instance.tabs.shaderPacks'),
      icon: Sparkles,
      count: shaderPacks.length
    },
    {
      id: 'saves',
      label: t('instance.tabs.saves'),
      icon: Save,
      count: saveEntries.length
    }
  ]

  return (
    <Modal
      open={instance !== null}
      onClose={onClose}
      title={instance?.name ?? ''}
      description={
        instance
          ? `${instance.versionId}${instance.loader === 'fabric' ? ` · Fabric ${instance.loaderVersion ?? ''}` : ''}`
          : undefined
      }
      icon={<Package size={18} />}
      width="lg"
      footer={
        <>
          <Button
            variant="ghost"
            leftIcon={<RefreshCw size={12} className={cn(loading && 'animate-spin')} />}
            onClick={() => void load()}
            disabled={loading}
          >
            {t('servers.refresh')}
          </Button>
          <Button variant="secondary" onClick={onClose}>
            {t('launch.close')}
          </Button>
        </>
      }
    >
      <div className="flex items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {tabItems.map((item) => {
            const Icon = item.icon
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setTab(item.id)
                  setPendingDelete(null)
                  setUpdates(null)
                }}
                className={cn(
                  'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1.5 text-[11px] font-medium transition-colors',
                  tab === item.id
                    ? 'border-blossom-300/70 bg-blossom-100/75 text-blossom-700'
                    : 'border-white/80 bg-white/40 text-ink-400 hover:bg-white/70 hover:text-ink-600'
                )}
              >
                <Icon size={11} />
                {item.label}
                <span className="text-[10px] opacity-70">{item.count}</span>
              </button>
            )
          })}
        </div>
        <div className="flex shrink-0 items-center gap-2">
          {canCheckUpdates && tab !== 'saves' && (
            <Button
              variant="subtle"
              size="sm"
              className="h-7 px-2 text-[10.5px]"
              loading={checkingUpdates}
              leftIcon={<ArrowUpCircle size={11} />}
              onClick={() => void checkUpdates()}
            >
              {t('instance.checkUpdates')}
            </Button>
          )}
          {tab === 'saves' ? (
            <button
              type="button"
              onClick={() => void openBackups()}
              className="inline-flex shrink-0 items-center gap-1 text-[10.5px] text-ink-400 transition-colors hover:text-ink-700"
            >
              <Archive size={11} />
              {t('instance.openBackups')}
            </button>
          ) : (
            <button
              type="button"
              onClick={() => void openFolder(tab)}
              className="inline-flex shrink-0 items-center gap-1 text-[10.5px] text-ink-400 transition-colors hover:text-ink-700"
            >
              <FolderOpen size={11} />
              {t('instance.openFolder')}
            </button>
          )}
        </div>
      </div>

      {tab === 'mods' && modpack?.tracked && (
        <div className="mt-3 rounded-xl border border-blossom-200/70 bg-blossom-50/60 px-3 py-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <p className="truncate text-[11.5px] font-semibold text-ink-800">
                {t('instance.modpackTracked', {
                  name: modpack.projectTitle ?? '',
                  version: modpack.currentVersionNumber ?? ''
                })}
              </p>
              <p className="mt-0.5 text-[10px] text-ink-400">
                {modpack.updateAvailable
                  ? modpack.latestGameVersion
                    ? t('instance.modpackUpdateAvailable', {
                        version: modpack.latestVersionNumber ?? '',
                        game: modpack.latestGameVersion
                      })
                    : t('instance.modpackUpdateAvailableNoGame', {
                        version: modpack.latestVersionNumber ?? ''
                      })
                  : modpack.checkFailed
                    ? t('instance.modpackCheckFailed')
                    : modpack.source === 'local'
                      ? t('instance.modpackLocalHint')
                      : t('instance.modpackUpToDateHint')}
              </p>
            </div>
            <Button
              variant="subtle"
              size="sm"
              className="h-7 shrink-0 px-2 text-[10.5px]"
              loading={updatingPack}
              disabled={!modpack.updateAvailable}
              leftIcon={<ArrowUpCircle size={11} />}
              onClick={() => void updateModpack()}
            >
              {t('instance.modpackUpdate')}
            </Button>
          </div>

          {updatingPack && (
            <div className="mt-2">
              <div className="h-1.5 overflow-hidden rounded-full bg-white/70">
                <div
                  className="h-full rounded-full bg-[linear-gradient(90deg,#f4b6c9,#bf527a)] transition-[width] duration-300"
                  style={{
                    width: `${
                      packProgress && packProgress.total > 0
                        ? Math.max(
                            4,
                            Math.min(100, (packProgress.completed / packProgress.total) * 100)
                          )
                        : 6
                    }%`
                  }}
                />
              </div>
              <p className="mt-1 truncate text-[10px] text-ink-400">
                {packProgress
                  ? `${t(`discover.modpackPhase.${packProgress.phase}` as MessageKey)} · ${packProgress.completed}/${packProgress.total}`
                  : t('instance.modpackUpdating')}
                {packProgress?.currentFile ? ` · ${packProgress.currentFile}` : ''}
              </p>
              <Button
                variant="ghost"
                size="sm"
                className="mt-1 h-6 px-2 text-[10px]"
                onClick={() => void api.modrinth.cancelModpack()}
              >
                {t('discover.modpackCancel')}
              </Button>
            </div>
          )}

          {modpack.updateAvailable && modpack.gameVersionChanges && (
            <p className="mt-1.5 text-[10px] text-[#a63d4e]">
              {t('instance.modpackGameVersionWarning', {
                game: modpack.latestGameVersion ?? ''
              })}
            </p>
          )}
          <p className="mt-1.5 text-[10px] leading-relaxed text-ink-400">
            {t('instance.modpackUpdateHint')}
          </p>
        </div>
      )}

      {tab === 'mods' && instance?.loader === 'vanilla' && (
        <p className="mt-3 rounded-xl border border-white/80 bg-white/40 px-3 py-2 text-[10.5px] text-ink-400">
          {t('instance.vanillaModHint')}
        </p>
      )}

      {tab !== 'saves' && visibleUpdates !== null && visibleUpdates.length > 0 && (
        <div className="mt-3 rounded-xl border border-blossom-200/70 bg-blossom-50/60 p-2.5">
          <div className="flex items-center justify-between gap-2">
            <p className="text-[11px] font-semibold text-blossom-700">
              {t('instance.updatesTitle', { count: visibleUpdates.length })}
            </p>
            <Button
              variant="subtle"
              size="sm"
              className="h-7 px-2 text-[10.5px]"
              loading={updatingIds.size === visibleUpdates.length && visibleUpdates.length > 0}
              disabled={updatingIds.size > 0}
              onClick={() => void applyUpdates(visibleUpdates.map((entry) => entry.projectId))}
            >
              {t('instance.updateAll')}
            </Button>
          </div>
          <div className="mt-2 space-y-1">
            {visibleUpdates.map((entry) => (
              <div
                key={`${entry.folder}:${entry.projectId}`}
                className="flex items-center gap-2 rounded-lg border border-white/80 bg-white/55 px-2 py-1.5"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex min-w-0 items-center gap-1.5">
                    <p className="truncate text-[11.5px] font-medium text-ink-800">{entry.title}</p>
                    <Badge variant="neutral">
                      {t(
                        `instance.tabs.${
                          entry.folder === 'resourcepacks'
                            ? 'resourcePacks'
                            : entry.folder === 'shaderpacks'
                              ? 'shaderPacks'
                              : entry.folder
                        }` as MessageKey
                      )}
                    </Badge>
                  </div>
                  <p className="truncate text-[10px] text-ink-400">
                    {entry.currentVersionNumber ?? entry.currentFileName} →{' '}
                    {entry.latestVersionNumber}
                  </p>
                </div>
                <Button
                  variant="subtle"
                  size="sm"
                  className="h-6 shrink-0 px-2 text-[10px]"
                  loading={updatingIds.has(entry.projectId)}
                  disabled={updatingIds.size > 0}
                  onClick={() => void applyUpdates([entry.projectId])}
                >
                  {t('instance.update')}
                </Button>
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="scroll-area mt-3 max-h-[47vh] overflow-y-auto rounded-2xl border border-white/80 bg-white/35">
        {loading ? (
          <div className="flex min-h-[180px] items-center justify-center text-ink-300">
            <Loader2 size={18} className="animate-spin" />
          </div>
        ) : activeCount === 0 ? (
          <div className="flex min-h-[180px] flex-col items-center justify-center px-6 text-center">
            <span className="flex h-11 w-11 items-center justify-center rounded-2xl border border-white/85 bg-white/55 text-ink-300">
              {tab === 'mods' ? (
                <Boxes size={18} />
              ) : tab === 'resourcepacks' ? (
                <Image size={18} />
              ) : tab === 'shaderpacks' ? (
                <Sparkles size={18} />
              ) : (
                <Save size={18} />
              )}
            </span>
            <p className="mt-3 text-[11px] font-medium text-ink-500">
              {tab === 'mods'
                ? t('instance.modsEmpty')
                : tab === 'resourcepacks'
                  ? t('instance.resourcePacksEmpty')
                  : tab === 'shaderpacks'
                    ? t('instance.shaderPacksEmpty')
                    : t('instance.savesEmpty')}
            </p>
            {tab === 'saves' ? (
              <Button
                variant="subtle"
                size="sm"
                className="mt-3"
                loading={busySave === 'restore'}
                leftIcon={<RotateCcw size={12} />}
                onClick={() => void restoreSave()}
              >
                {t('instance.restoreSave')}
              </Button>
            ) : (
              <Button
                variant="subtle"
                size="sm"
                className="mt-3"
                leftIcon={<FolderOpen size={12} />}
                onClick={() => void openFolder(tab)}
              >
                {t('instance.openFolder')}
              </Button>
            )}
          </div>
        ) : tab === 'saves' ? (
          <div>
            <div className="divide-y divide-ink-200/35">
              {saveEntries.map((save) => (
                <div key={save.name} className="flex items-center gap-3 px-3.5 py-3">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-white/85 bg-white/55 text-blossom-700">
                    <Save size={15} />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[11.5px] font-semibold text-ink-800">{save.name}</p>
                    <p className="mt-0.5 text-[10px] text-ink-400">
                      {formatSize(save.size)} · {new Date(save.lastModified).toLocaleString()}
                    </p>
                  </div>
                  <Button
                    variant="subtle"
                    size="sm"
                    className="h-7 shrink-0 px-2 text-[10.5px]"
                    loading={busySave === save.name}
                    leftIcon={<Archive size={11} />}
                    onClick={() => void backupSave(save.name)}
                  >
                    {t('instance.backupSave')}
                  </Button>
                </div>
              ))}
            </div>

            <div className="border-t border-ink-200/40 bg-white/35 px-3.5 py-2.5">
              <div className="flex items-center justify-between gap-2">
                <p className="text-[10.5px] font-medium uppercase tracking-[0.12em] text-ink-400">
                  {t('instance.backupsTitle', { count: backupEntries.length })}
                </p>
                <Button
                  variant="ghost"
                  size="sm"
                  className="h-6 px-2 text-[10px]"
                  loading={busySave === 'restore'}
                  leftIcon={<RotateCcw size={10} />}
                  onClick={() => void restoreSave()}
                >
                  {t('instance.restoreSave')}
                </Button>
              </div>
              {backupEntries.length === 0 ? (
                <p className="mt-1.5 text-[10.5px] text-ink-400">{t('instance.backupsEmpty')}</p>
              ) : (
                <div className="mt-1.5 space-y-1">
                  {backupEntries.map((backup) => (
                    <div
                      key={backup.fileName}
                      className="flex items-center gap-2 rounded-lg border border-white/75 bg-white/50 px-2 py-1.5"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-[10.5px] text-ink-700">
                          {backup.auto && (
                            <span className="mr-1.5 rounded bg-moss-100 px-1.5 py-0.5 text-[9px] font-semibold text-moss-700">
                              {t('instance.autoBackupBadge')}
                            </span>
                          )}
                          {backup.fileName}
                        </p>
                        <p className="text-[10px] text-ink-400">
                          {formatSize(backup.size)} ·{' '}
                          {new Date(backup.createdAt).toLocaleString()}
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <Button
                          variant="subtle"
                          size="sm"
                          className="h-6 shrink-0 px-2 text-[10px]"
                          loading={busySave === backup.fileName}
                          onClick={() => void restoreSave(backup.fileName)}
                        >
                          {t('instance.restore')}
                        </Button>
                        <button
                          type="button"
                          disabled={busySave === backup.fileName}
                          onClick={() => void removeBackup(backup.fileName)}
                          aria-label={t('instance.deleteBackup')}
                          className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-ink-300 transition-colors danger-hover disabled:opacity-40"
                        >
                          <Trash2 size={11} />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        ) : tab === 'mods' ? (
          <div className="divide-y divide-ink-200/35">
            {mods.map((mod) => (
              <div
                key={mod.fileName}
                className={cn(
                  'flex items-center gap-3 px-3.5 py-3 transition-opacity',
                  !mod.enabled && 'opacity-50'
                )}
              >
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-white/85 bg-white/55 text-blossom-700">
                  <Boxes size={15} />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex min-w-0 items-center gap-2">
                    <p className="truncate text-[11.5px] font-semibold text-ink-800">{mod.name}</p>
                    {mod.version && <Badge variant="neutral">{mod.version}</Badge>}
                  </div>
                  <p className="mt-0.5 truncate text-[10px] text-ink-400">
                    {[mod.id, mod.authors.join(', '), formatSize(mod.size)]
                      .filter(Boolean)
                      .join(' · ')}
                  </p>
                  {mod.description && (
                    <p className="mt-1 line-clamp-1 text-[10.5px] text-ink-400">{mod.description}</p>
                  )}
                </div>
                <Switch
                  checked={mod.enabled}
                  label={`${mod.enabled ? t('instance.disableMod') : t('instance.enableMod')} ${mod.name}`}
                  onChange={(enabled) => void toggleMod(mod.fileName, enabled)}
                />
                <button
                  type="button"
                  disabled={busyFile === mod.fileName}
                  onClick={() => setPendingDelete(mod.fileName)}
                  aria-label={`${t('instance.deleteMod')} ${mod.name}`}
                  title={t('instance.deleteMod')}
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-ink-300 transition-colors danger-hover disabled:opacity-40"
                >
                  <Trash2 size={13} />
                </button>
              </div>
            ))}
          </div>
        ) : (
          <div className="divide-y divide-ink-200/35">
            {(tab === 'resourcepacks' ? resourcePacks : shaderPacks).map((pack) => (
              <div key={pack.fileName} className="flex items-center gap-3 px-3.5 py-3">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-white/85 bg-white/55 text-blossom-700">
                  {tab === 'resourcepacks' ? <Image size={15} /> : <Sparkles size={15} />}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex min-w-0 items-center gap-2">
                    <p className="truncate text-[11.5px] font-semibold text-ink-800">{pack.name}</p>
                    {pack.format !== null && (
                      <Badge variant="neutral">
                        {t('instance.packFormat', { format: pack.format })}
                      </Badge>
                    )}
                  </div>
                  <p className="mt-0.5 truncate text-[10px] text-ink-400">{pack.fileName}</p>
                  {pack.description && (
                    <p className="mt-1 line-clamp-1 text-[10.5px] text-ink-400">
                      {pack.description}
                    </p>
                  )}
                </div>
                {pack.size > 0 && (
                  <span className="shrink-0 text-[10px] text-ink-300">{formatSize(pack.size)}</span>
                )}
                <Switch
                  checked={pack.enabled}
                  label={
                    tab === 'shaderpacks'
                      ? `${pack.enabled ? t('instance.disableShader') : t('instance.useShader')} ${pack.name}`
                      : `${pack.enabled ? t('instance.disableResourcePack') : t('instance.enableResourcePack')} ${pack.name}`
                  }
                  onChange={(enabled) => {
                    if (tab === 'shaderpacks') {
                      void setShader(enabled ? pack.fileName : null, pack.fileName)
                    } else {
                      void setPackEnabled(pack.fileName, enabled)
                    }
                  }}
                />
                {busyPack === pack.fileName && <Loader2 size={12} className="animate-spin text-ink-300" />}
              </div>
            ))}
          </div>
        )}
      </div>

      {pendingDelete && (
        <div className="mt-3 flex items-center gap-3 rounded-xl border danger-border danger-surface/70 px-3 py-2.5">
          <p className="min-w-0 flex-1 truncate text-[11px] danger-text">
            {t('instance.deleteModConfirm', { name: pendingDelete })}
          </p>
          <Button variant="ghost" size="sm" onClick={() => setPendingDelete(null)}>
            {t('launch.cancel')}
          </Button>
          <Button
            variant="secondary"
            size="sm"
            className="danger-border bg-white/60 danger-text hover:bg-white"
            loading={busyFile === pendingDelete}
            onClick={() => void deleteMod(pendingDelete)}
          >
            {t('instance.deleteMod')}
          </Button>
        </div>
      )}
    </Modal>
  )
}
