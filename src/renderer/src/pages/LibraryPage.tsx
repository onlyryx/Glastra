import { useEffect, useMemo, useState } from 'react'
import {
  Boxes,
  ChevronDown,
  Copy,
  Download,
  FolderOpen,
  ImagePlus,
  Package,
  Pencil,
  Play,
  Plus,
  Trash2,
  Upload,
  X
} from 'lucide-react'
import type { GameInstance, InstanceUsage, ModLoader } from '@shared/models'
import { useI18n } from '../i18n/I18nProvider'
import { api } from '../lib/api'
import { useAppStore } from '../store/useAppStore'
import { PageHeader } from '../components/layout/PageHeader'
import { Badge } from '../components/ui/Badge'
import { Button } from '../components/ui/Button'
import { Modal } from '../components/ui/Modal'
import { SaplingPlot } from '../components/art/Scenes'
import { InstanceContentDialog } from '../components/features/instances/InstanceContentDialog'
import { InstanceStorageDialog } from '../components/features/instances/InstanceStorageDialog'
import { formatBytes, formatDate } from '../lib/format'
import { cn } from '../lib/cn'

export function LibraryPage(): React.JSX.Element {
  const { t, language } = useI18n()
  const instances = useAppStore((state) => state.instances)
  const manifest = useAppStore((state) => state.manifest)
  const selectedVersionId = useAppStore((state) => state.selectedVersionId)
  const createInstance = useAppStore((state) => state.createInstance)
  const fabricLoaderVersions = useAppStore((state) => state.fabricLoaderVersions)
  const fabricLoaderStatus = useAppStore((state) => state.fabricLoaderStatus)
  const loadFabricLoaderVersions = useAppStore((state) => state.loadFabricLoaderVersions)
  const neoforgeVersions = useAppStore((state) => state.neoforgeVersions)
  const neoforgeStatus = useAppStore((state) => state.neoforgeStatus)
  const loadNeoForgeVersions = useAppStore((state) => state.loadNeoForgeVersions)
  const forgeVersions = useAppStore((state) => state.forgeVersions)
  const forgeStatus = useAppStore((state) => state.forgeStatus)
  const loadForgeVersions = useAppStore((state) => state.loadForgeVersions)
  const removeInstance = useAppStore((state) => state.removeInstance)
  const updateInstance = useAppStore((state) => state.updateInstance)
  const duplicateInstance = useAppStore((state) => state.duplicateInstance)
  const exportInstance = useAppStore((state) => state.exportInstance)
  const importInstance = useAppStore((state) => state.importInstance)
  const openInstanceDirectory = useAppStore((state) => state.openInstanceDirectory)
  const launchInstance = useAppStore((state) => state.launchInstance)
  const pushToast = useAppStore((state) => state.pushToast)

  const [createOpen, setCreateOpen] = useState(false)
  const [renameTarget, setRenameTarget] = useState<GameInstance | null>(null)
  const [renameName, setRenameName] = useState('')
  const [renameError, setRenameError] = useState<string | null>(null)
  const [renaming, setRenaming] = useState(false)
  const [editVersionId, setEditVersionId] = useState('')
  const [editLoader, setEditLoader] = useState<ModLoader>('vanilla')
  const [editLoaderVersion, setEditLoaderVersion] = useState('')
  const [name, setName] = useState('')
  const [versionId, setVersionId] = useState('')
  const [loader, setLoader] = useState<ModLoader>('vanilla')
  const [loaderVersion, setLoaderVersion] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<GameInstance | null>(null)
  const [contentTarget, setContentTarget] = useState<GameInstance | null>(null)
  const [usage, setUsage] = useState<InstanceUsage | null>(null)
  const [storageTarget, setStorageTarget] = useState<GameInstance | null>(null)
  const [covers, setCovers] = useState<Record<string, string | null>>({})

  const releases = useMemo(
    () => (manifest?.versions ?? []).filter((version) => version.type === 'release'),
    [manifest]
  )

  const versionOptions = useMemo(() => {
    const selected = manifest?.versions.find((version) => version.id === selectedVersionId)
    if (selected && selected.type !== 'release') return [selected, ...releases]
    return releases
  }, [manifest, releases, selectedVersionId])

  useEffect(() => {
    if (!createOpen) return
    setName('')
    setVersionId(selectedVersionId ?? manifest?.latest.release ?? releases[0]?.id ?? '')
    setLoader('vanilla')
    setLoaderVersion('')
    setError(null)
  }, [createOpen, manifest, releases, selectedVersionId])

  useEffect(() => {
    if (!createOpen || !versionId) return
    if (loader === 'fabric') void loadFabricLoaderVersions(versionId)
    if (loader === 'neoforge') void loadNeoForgeVersions(versionId)
    if (loader === 'forge') void loadForgeVersions(versionId)
  }, [
    createOpen,
    loader,
    loadFabricLoaderVersions,
    loadForgeVersions,
    loadNeoForgeVersions,
    versionId
  ])

  useEffect(() => {
    if (loader !== 'fabric' || fabricLoaderVersions.length === 0) return
    if (fabricLoaderVersions.some((candidate) => candidate.version === loaderVersion)) return
    const preferred =
      fabricLoaderVersions.find((candidate) => candidate.stable) ?? fabricLoaderVersions[0]
    if (preferred) setLoaderVersion(preferred.version)
  }, [fabricLoaderVersions, loader, loaderVersion])

  useEffect(() => {
    if (loader !== 'neoforge' || neoforgeVersions.length === 0) return
    if (neoforgeVersions.includes(loaderVersion)) return
    setLoaderVersion(neoforgeVersions[0]!)
  }, [loader, loaderVersion, neoforgeVersions])

  useEffect(() => {
    if (loader !== 'forge' || forgeVersions.length === 0) return
    if (forgeVersions.includes(loaderVersion)) return
    setLoaderVersion(forgeVersions[0]!)
  }, [forgeVersions, loader, loaderVersion])

  const submitCreate = async (): Promise<void> => {
    const trimmed = name.trim()
    if (!trimmed) {
      setError(t('instance.nameRequired'))
      return
    }
    if (!versionId) return
    if (loader !== 'vanilla' && !loaderVersion) {
      setError(t('instance.loaderRequired'))
      return
    }

    setSaving(true)
    const created = await createInstance({
      name: trimmed,
      versionId,
      loader,
      loaderVersion: loader === 'vanilla' ? null : loaderVersion
    })
    setSaving(false)

    if (!created) {
      setError(t('toast.instanceError'))
      return
    }

    setCreateOpen(false)
  }

  const submitRename = async (): Promise<void> => {
    if (!renameTarget) return
    const trimmed = renameName.trim()
    if (!trimmed) {
      setRenameError(t('instance.nameRequired'))
      return
    }
    if (editLoader !== 'vanilla' && !editLoaderVersion) {
      setRenameError(t('instance.loaderRequired'))
      return
    }
    setRenaming(true)
    const updated = await updateInstance({
      id: renameTarget.id,
      name: trimmed,
      versionId: editVersionId || renameTarget.versionId,
      loader: editLoader,
      loaderVersion: editLoader === 'vanilla' ? null : editLoaderVersion
    })
    setRenaming(false)
    if (!updated) {
      setRenameError(t('toast.instanceError'))
      return
    }
    setRenameTarget(null)
  }

  useEffect(() => {
    if (!renameTarget || !editVersionId) return
    if (editLoader === 'fabric') void loadFabricLoaderVersions(editVersionId)
    if (editLoader === 'neoforge') void loadNeoForgeVersions(editVersionId)
    if (editLoader === 'forge') void loadForgeVersions(editVersionId)
  }, [
    editLoader,
    editVersionId,
    loadFabricLoaderVersions,
    loadForgeVersions,
    loadNeoForgeVersions,
    renameTarget
  ])

  useEffect(() => {
    if (!renameTarget || editLoader === 'vanilla') return
    const options =
      editLoader === 'fabric'
        ? fabricLoaderVersions.map((candidate) => candidate.version)
        : editLoader === 'neoforge'
          ? neoforgeVersions
          : forgeVersions
    if (options.length === 0 || options.includes(editLoaderVersion)) return
    setEditLoaderVersion(options[0]!)
  }, [
    editLoader,
    editLoaderVersion,
    fabricLoaderVersions,
    forgeVersions,
    neoforgeVersions,
    renameTarget
  ])

  const list = instances?.instances ?? []

  useEffect(() => {
    let cancelled = false
    void api.instances
      .usage()
      .then((next) => {
        if (!cancelled) setUsage(next)
      })
      .catch(() => undefined)
    return () => {
      cancelled = true
    }
  }, [instances])

  useEffect(() => {
    let cancelled = false
    const current = instances?.instances ?? []
    void Promise.all(
      current.map(async (instance) => {
        const url = await api.instances.cover(instance.id).catch(() => null)
        return [instance.id, url] as const
      })
    ).then((entries) => {
      if (!cancelled) setCovers(Object.fromEntries(entries))
    })
    return () => {
      cancelled = true
    }
  }, [instances])

  const chooseCover = async (instance: GameInstance): Promise<void> => {
    try {
      const url = await api.instances.chooseCover(instance.id)
      if (url) setCovers((previous) => ({ ...previous, [instance.id]: url }))
    } catch (error) {
      pushToast('toast.coverError', 'error', {
        message: error instanceof Error ? error.message : String(error)
      })
    }
  }

  const removeCover = async (instance: GameInstance): Promise<void> => {
    try {
      await api.instances.removeCover(instance.id)
      setCovers((previous) => ({ ...previous, [instance.id]: null }))
    } catch (error) {
      pushToast('toast.coverError', 'error', {
        message: error instanceof Error ? error.message : String(error)
      })
    }
  }

  return (
    <div>
      <PageHeader
        title={t('library.title')}
        actions={
          <>
            {list.length > 0 && (
              <Badge variant="neutral">{t('instance.count', { count: list.length })}</Badge>
            )}
            {usage !== null && usage.totalBytes > 0 && (
              <Badge variant="neutral">
                {t('library.diskUsage', { size: formatBytes(usage.totalBytes) })}
              </Badge>
            )}
            <Button
              variant="subtle"
              leftIcon={<Upload size={14} />}
              onClick={() => void importInstance()}
            >
              {t('instance.import')}
            </Button>
            <Button
              variant="primary"
              leftIcon={<Plus size={15} />}
              onClick={() => setCreateOpen(true)}
            >
              {t('instance.create')}
            </Button>
          </>
        }
      />

      {list.length === 0 ? (
        <section className="glass-panel grid gap-8 rounded-[32px] p-8 md:grid-cols-[1.02fr_0.98fr] md:items-center">
          <div className="min-w-0">
            <h2 className="font-display text-[32px] font-semibold leading-tight tracking-[-0.035em] text-ink-900">
              {t('instance.emptyTitle')}
            </h2>
            <p className="mt-3 text-[12.5px] text-ink-400">{t('instance.emptyHint')}</p>
            <Button
              variant="primary"
              className="mt-6"
              leftIcon={<Plus size={16} />}
              onClick={() => setCreateOpen(true)}
            >
              {t('instance.create')}
            </Button>
          </div>
          <div className="relative min-h-[260px] overflow-hidden rounded-[26px] border border-white/85 bg-[radial-gradient(120%_110%_at_50%_0%,#fffafb_0%,#fbeaf0_48%,#f5e0e6_100%)] shadow-[inset_0_1px_0_rgba(255,255,255,0.95),0_24px_48px_-32px_rgba(158,61,97,0.35)]">
            <SaplingPlot className="absolute inset-0 h-full w-full" />
          </div>
        </section>
      ) : (
        <div className="stagger-grid grid gap-4 md:grid-cols-2">
          {list.map((instance) => {
            const active = instances?.activeInstanceId === instance.id

            return (
              <div
                key={instance.id}
                className={cn(
                  'glass-panel card-hover group flex flex-col overflow-hidden rounded-[28px]',
                  active && 'ring-2 ring-moss-300/50'
                )}
              >
                {covers[instance.id] && (
                  <div className="relative h-[144px] w-full shrink-0 overflow-hidden">
                    <img
                      src={covers[instance.id]!}
                      alt=""
                      className="h-full w-full object-cover transition-transform duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:scale-[1.03]"
                    />
                    <div className="pointer-events-none absolute inset-0 bg-[linear-gradient(180deg,rgba(35,24,29,0)_35%,rgba(35,24,29,0.58)_100%)]" />
                    <span className="pixel-text absolute bottom-3 left-4 text-[11px] text-white drop-shadow-[0_1px_2px_rgba(0,0,0,0.5)]">
                      {instance.versionId}
                    </span>
                    <div className="absolute right-3 top-3 flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => void chooseCover(instance)}
                        aria-label={`${t('instance.chooseCover')} ${instance.name}`}
                        title={t('instance.chooseCover')}
                        className="flex h-9 w-9 items-center justify-center rounded-xl border border-white/25 bg-ink-900/35 text-white backdrop-blur-md transition-colors hover:bg-ink-900/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70"
                      >
                        <ImagePlus size={15} />
                      </button>
                      <button
                        type="button"
                        onClick={() => void removeCover(instance)}
                        aria-label={`${t('instance.removeCover')} ${instance.name}`}
                        title={t('instance.removeCover')}
                        className="flex h-9 w-9 items-center justify-center rounded-xl border border-white/25 bg-ink-900/35 text-white backdrop-blur-md transition-colors hover:bg-[#b63e52]/85 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70"
                      >
                        <X size={15} />
                      </button>
                    </div>
                  </div>
                )}

                <div className="flex flex-1 flex-col p-5">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex min-w-0 items-start gap-3.5">
                    <span className="instance-icon-tile flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border border-white/85 text-blossom-700 shadow-sm">
                      <Boxes size={20} strokeWidth={1.7} />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[17.5px] font-semibold tracking-[-0.02em] text-ink-900">
                        {instance.name}
                      </p>
                      <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                        {instance.loader !== 'vanilla' ? (
                          <Badge variant="pink">
                            {instance.loader === 'fabric'
                              ? 'Fabric'
                              : instance.loader === 'neoforge'
                                ? 'NeoForge'
                                : 'Forge'}{' '}
                            {instance.loaderVersion ?? ''}
                          </Badge>
                        ) : (
                          <span className="text-[10.5px] font-medium uppercase tracking-[0.1em] text-ink-400">
                            {t('instance.vanilla')}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5">
                    {!covers[instance.id] && (
                      <button
                        type="button"
                        onClick={() => void chooseCover(instance)}
                        aria-label={`${t('instance.setCover')} ${instance.name}`}
                        title={t('instance.setCover')}
                        className="inline-flex h-8 items-center gap-1.5 rounded-full border border-white/85 bg-white/45 px-3 text-[10.5px] font-medium text-ink-500 transition-colors hover:bg-white/85 hover:text-blossom-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blossom-400/60 max-[1180px]:w-8 max-[1180px]:justify-center max-[1180px]:px-0"
                      >
                        <ImagePlus size={13} />
                        <span className="max-[1180px]:hidden">{t('instance.setCover')}</span>
                      </button>
                    )}
                    {active && <Badge variant="moss">{t('instance.active')}</Badge>}
                  </div>
                </div>

                <div className="mt-auto pt-4">
                  <div className="flex items-center justify-between gap-2 text-[11px] text-ink-400">
                    <p>
                      {instance.lastPlayedAt
                        ? t('instance.lastPlayed', {
                            time: formatDate(
                              new Date(instance.lastPlayedAt).toISOString(),
                              language
                            )
                          })
                        : t('instance.neverPlayed')}
                    </p>
                    {usage !== null && (
                      <button
                        type="button"
                        onClick={() => setStorageTarget(instance)}
                        className="shrink-0 rounded-md px-1.5 py-0.5 font-mono transition-colors hover:bg-white/70 hover:text-ink-700"
                        title={t('library.instanceSize')}
                      >
                        {formatBytes(usage.instances[instance.id]?.totalBytes ?? 0)}
                      </button>
                    )}
                  </div>

                  <div className="mt-4 flex items-center gap-2">
                  <Button
                    variant="primary"
                    leftIcon={<Play size={14} fill="currentColor" strokeWidth={1.5} />}
                    onClick={() => launchInstance(instance)}
                  >
                    {t('instance.launch')}
                  </Button>
                  <button
                    type="button"
                    onClick={() => setContentTarget(instance)}
                    aria-label={`${t('instance.content')} ${instance.name}`}
                    title={t('instance.content')}
                    className="flex h-10 w-10 items-center justify-center rounded-xl text-ink-400 transition-colors hover:bg-white/70 hover:text-ink-700"
                  >
                    <Package size={15} />
                  </button>
                  <button
                    type="button"
                    onClick={() => void openInstanceDirectory(instance.id)}
                    aria-label={`${t('instance.open')} ${instance.name}`}
                    title={t('instance.open')}
                    className="flex h-10 w-10 items-center justify-center rounded-xl text-ink-400 transition-colors hover:bg-white/70 hover:text-ink-700"
                  >
                    <FolderOpen size={15} />
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setRenameTarget(instance)
                      setRenameName(instance.name)
                      setEditVersionId(instance.versionId)
                      setEditLoader(instance.loader)
                      setEditLoaderVersion(instance.loaderVersion ?? '')
                      setRenameError(null)
                    }}
                    aria-label={`${t('instance.rename')} ${instance.name}`}
                    title={t('instance.rename')}
                    className="flex h-10 w-10 items-center justify-center rounded-xl text-ink-400 transition-colors hover:bg-white/70 hover:text-ink-700"
                  >
                    <Pencil size={15} />
                  </button>
                  <button
                    type="button"
                    onClick={() => void duplicateInstance(instance.id)}
                    aria-label={`${t('instance.duplicate')} ${instance.name}`}
                    title={t('instance.duplicate')}
                    className="flex h-10 w-10 items-center justify-center rounded-xl text-ink-400 transition-colors hover:bg-white/70 hover:text-ink-700"
                  >
                    <Copy size={15} />
                  </button>
                  <button
                    type="button"
                    onClick={() => void exportInstance(instance.id)}
                    aria-label={`${t('instance.export')} ${instance.name}`}
                    title={t('instance.export')}
                    className="flex h-10 w-10 items-center justify-center rounded-xl text-ink-400 transition-colors hover:bg-white/70 hover:text-ink-700"
                  >
                    <Download size={15} />
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeleteTarget(instance)}
                    aria-label={`${t('instance.delete')} ${instance.name}`}
                    title={t('instance.delete')}
                    className="ml-auto flex h-10 w-10 items-center justify-center rounded-xl text-ink-300 transition-colors danger-hover"
                  >
                    <Trash2 size={15} />
                  </button>
                  </div>
                </div>
                </div>
              </div>
            )
          })}
        </div>
      )}

      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title={t('instance.create')}
        icon={<Plus size={18} />}
        footer={
          <>
            <Button variant="ghost" onClick={() => setCreateOpen(false)}>
              {t('launch.cancel')}
            </Button>
            <Button
              variant="primary"
              loading={saving}
              disabled={!versionId || (loader !== 'vanilla' && !loaderVersion)}
              onClick={() => void submitCreate()}
            >
              {t('instance.createAction')}
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          <div>
            <label htmlFor="instance-name" className="text-[11px] font-medium text-ink-700">
              {t('instance.name')}
            </label>
            <input
              id="instance-name"
              value={name}
              onChange={(event) => {
                setName(event.target.value)
                setError(null)
              }}
              onKeyDown={(event) => {
                if (event.key === 'Enter') void submitCreate()
              }}
              maxLength={32}
              autoComplete="off"
              placeholder={t('instance.namePlaceholder')}
              className="mt-1.5 h-10 w-full rounded-xl border border-white/85 bg-white/65 px-3 text-[13px] text-ink-900 outline-none transition-all placeholder:text-ink-300 focus:border-blossom-300/80 focus:bg-white/90 focus:ring-2 focus:ring-blossom-300/30"
            />
            {error && <p className="mt-1.5 text-[9.5px] danger-text">{error}</p>}
          </div>

          <div>
            <label htmlFor="instance-version" className="text-[11px] font-medium text-ink-700">
              {t('instance.version')}
            </label>
            <div className="relative mt-1.5">
              <select
                id="instance-version"
                value={versionId}
                onChange={(event) => setVersionId(event.target.value)}
                className="h-10 w-full appearance-none rounded-xl border border-white/85 bg-white/65 px-3 pr-9 text-[12px] text-ink-900 outline-none focus:border-blossom-300/80 focus:bg-white/90 focus:ring-2 focus:ring-blossom-300/30"
              >
                {versionOptions.map((version) => (
                  <option key={version.id} value={version.id}>
                    {version.id}
                  </option>
                ))}
              </select>
              <ChevronDown
                size={14}
                className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-ink-400"
              />
            </div>
          </div>

          <div>
            <label htmlFor="instance-loader" className="text-[11px] font-medium text-ink-700">
              {t('instance.loader')}
            </label>
            <div className="relative mt-1.5">
              <select
                id="instance-loader"
                value={loader}
                onChange={(event) => {
                  const next = event.target.value as ModLoader
                  setLoader(next)
                  setLoaderVersion('')
                  setError(null)
                }}
                className="h-10 w-full appearance-none rounded-xl border border-white/85 bg-white/65 px-3 pr-9 text-[12px] text-ink-900 outline-none focus:border-blossom-300/80 focus:bg-white/90 focus:ring-2 focus:ring-blossom-300/30"
              >
                <option value="vanilla">{t('instance.loaderVanilla')}</option>
                <option value="fabric">{t('instance.loaderFabric')}</option>
                <option value="neoforge">{t('instance.loaderNeoForge')}</option>
                <option value="forge">{t('instance.loaderForge')}</option>
              </select>
              <ChevronDown
                size={14}
                className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-ink-400"
              />
            </div>
          </div>

          {loader !== 'vanilla' && (
            <div>
              <label htmlFor="instance-loader-version" className="text-[11px] font-medium text-ink-700">
                {loader === 'fabric'
                  ? t('instance.fabricVersion')
                  : loader === 'neoforge'
                    ? t('instance.neoforgeVersion')
                    : t('instance.forgeVersion')}
              </label>
              <div className="relative mt-1.5">
                <select
                  id="instance-loader-version"
                  value={loaderVersion}
                  onChange={(event) => {
                    setLoaderVersion(event.target.value)
                    setError(null)
                  }}
                  disabled={
                    (loader === 'fabric'
                      ? fabricLoaderStatus === 'loading'
                      : loader === 'neoforge'
                        ? neoforgeStatus === 'loading'
                        : forgeStatus === 'loading') ||
                    (loader === 'fabric'
                      ? fabricLoaderVersions.length === 0
                      : loader === 'neoforge'
                        ? neoforgeVersions.length === 0
                        : forgeVersions.length === 0)
                  }
                  className="h-10 w-full appearance-none rounded-xl border border-white/85 bg-white/65 px-3 pr-9 text-[12px] text-ink-900 outline-none focus:border-blossom-300/80 focus:bg-white/90 focus:ring-2 focus:ring-blossom-300/30 disabled:opacity-60"
                >
                  {loader === 'fabric'
                    ? fabricLoaderVersions.map((candidate) => (
                        <option key={candidate.version} value={candidate.version}>
                          {candidate.version}
                          {candidate.stable ? ' · stable' : ''}
                        </option>
                      ))
                    : (loader === 'neoforge' ? neoforgeVersions : forgeVersions).map(
                        (version) => (
                          <option key={version} value={version}>
                            {version}
                          </option>
                        )
                      )}
                </select>
                <ChevronDown
                  size={14}
                  className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-ink-400"
                />
              </div>
              {(loader === 'fabric'
                ? fabricLoaderStatus
                : loader === 'neoforge'
                  ? neoforgeStatus
                  : forgeStatus) === 'loading' && (
                <p className="mt-1.5 text-[9.5px] text-ink-400">{t('common.loading')}</p>
              )}
              {(loader === 'fabric'
                ? fabricLoaderStatus
                : loader === 'neoforge'
                  ? neoforgeStatus
                  : forgeStatus) === 'error' && (
                <p className="mt-1.5 text-[9.5px] danger-text">
                  {loader === 'fabric'
                    ? t('instance.fabricError')
                    : loader === 'neoforge'
                      ? t('instance.neoforgeError')
                      : t('instance.forgeError')}
                </p>
              )}
            </div>
          )}
        </div>
      </Modal>

      <InstanceContentDialog instance={contentTarget} onClose={() => setContentTarget(null)} />

      <InstanceStorageDialog
        instance={storageTarget}
        usage={storageTarget ? usage?.instances[storageTarget.id] ?? null : null}
        onClose={() => setStorageTarget(null)}
        onCleaned={() => {
          void api.instances
            .usage()
            .then((next) => setUsage(next))
            .catch(() => undefined)
        }}
      />

      <Modal
        open={renameTarget !== null}
        onClose={() => setRenameTarget(null)}
        title={t('instance.editTitle')}
        icon={<Pencil size={18} />}
        footer={
          <>
            <Button variant="ghost" onClick={() => setRenameTarget(null)}>
              {t('launch.cancel')}
            </Button>
            <Button variant="primary" loading={renaming} onClick={() => void submitRename()}>
              {t('instance.editAction')}
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          <div>
            <label htmlFor="instance-rename" className="text-[11px] font-medium text-ink-700">
              {t('instance.name')}
            </label>
            <input
              id="instance-rename"
              value={renameName}
              onChange={(event) => {
                setRenameName(event.target.value)
                setRenameError(null)
              }}
              maxLength={32}
              className="mt-1.5 h-10 w-full rounded-xl border border-white/85 bg-white/65 px-3 text-[12px] text-ink-900 outline-none focus:border-blossom-300/80 focus:bg-white/90 focus:ring-2 focus:ring-blossom-300/30"
            />
          </div>

          <div>
            <label htmlFor="instance-edit-version" className="text-[11px] font-medium text-ink-700">
              {t('instance.version')}
            </label>
            <div className="relative mt-1.5">
              <select
                id="instance-edit-version"
                value={editVersionId}
                onChange={(event) => {
                  setEditVersionId(event.target.value)
                  setEditLoaderVersion('')
                  setRenameError(null)
                }}
                className="h-10 w-full appearance-none rounded-xl border border-white/85 bg-white/65 px-3 pr-9 text-[12px] text-ink-900 outline-none focus:border-blossom-300/80 focus:bg-white/90 focus:ring-2 focus:ring-blossom-300/30"
              >
                {versionOptions.map((version) => (
                  <option key={version.id} value={version.id}>
                    {version.id}
                  </option>
                ))}
                {editVersionId &&
                  !versionOptions.some((version) => version.id === editVersionId) && (
                    <option value={editVersionId}>{editVersionId}</option>
                  )}
              </select>
              <ChevronDown
                size={14}
                className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-ink-400"
              />
            </div>
          </div>

          <div>
            <label htmlFor="instance-edit-loader" className="text-[11px] font-medium text-ink-700">
              {t('instance.loader')}
            </label>
            <div className="relative mt-1.5">
              <select
                id="instance-edit-loader"
                value={editLoader}
                onChange={(event) => {
                  setEditLoader(event.target.value as ModLoader)
                  setEditLoaderVersion('')
                  setRenameError(null)
                }}
                className="h-10 w-full appearance-none rounded-xl border border-white/85 bg-white/65 px-3 pr-9 text-[12px] text-ink-900 outline-none focus:border-blossom-300/80 focus:bg-white/90 focus:ring-2 focus:ring-blossom-300/30"
              >
                <option value="vanilla">{t('instance.loaderVanilla')}</option>
                <option value="fabric">{t('instance.loaderFabric')}</option>
                <option value="neoforge">{t('instance.loaderNeoForge')}</option>
                <option value="forge">{t('instance.loaderForge')}</option>
              </select>
              <ChevronDown
                size={14}
                className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-ink-400"
              />
            </div>
          </div>

          {editLoader !== 'vanilla' && (
            <div>
              <label
                htmlFor="instance-edit-loader-version"
                className="text-[11px] font-medium text-ink-700"
              >
                {editLoader === 'fabric'
                  ? t('instance.fabricVersion')
                  : editLoader === 'neoforge'
                    ? t('instance.neoforgeVersion')
                    : t('instance.forgeVersion')}
              </label>
              <div className="relative mt-1.5">
                <select
                  id="instance-edit-loader-version"
                  value={editLoaderVersion}
                  onChange={(event) => {
                    setEditLoaderVersion(event.target.value)
                    setRenameError(null)
                  }}
                  className="h-10 w-full appearance-none rounded-xl border border-white/85 bg-white/65 px-3 pr-9 text-[12px] text-ink-900 outline-none focus:border-blossom-300/80 focus:bg-white/90 focus:ring-2 focus:ring-blossom-300/30"
                >
                  {(editLoader === 'fabric'
                    ? fabricLoaderVersions.map((candidate) => candidate.version)
                    : editLoader === 'neoforge'
                      ? neoforgeVersions
                      : forgeVersions
                  ).map((version) => (
                    <option key={version} value={version}>
                      {version}
                    </option>
                  ))}
                </select>
                <ChevronDown
                  size={14}
                  className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-ink-400"
                />
              </div>
            </div>
          )}

          <p className="rounded-xl border border-white/80 bg-white/45 px-3 py-2 text-[9.5px] leading-relaxed text-ink-400">
            {t('instance.editHint')}
          </p>

          {renameError && <p className="text-[9.5px] danger-text">{renameError}</p>}
        </div>
      </Modal>

      <Modal
        open={deleteTarget !== null}
        onClose={() => setDeleteTarget(null)}
        title={t('instance.deleteTitle')}
        description={t('instance.deleteDesc')}
        icon={<Trash2 size={18} />}
        width="sm"
        footer={
          <>
            <Button variant="ghost" onClick={() => setDeleteTarget(null)}>
              {t('launch.cancel')}
            </Button>
            <Button
              variant="secondary"
              className="danger-border danger-surface danger-text hover:opacity-90"
              onClick={() => {
                if (deleteTarget) void removeInstance(deleteTarget.id)
                setDeleteTarget(null)
              }}
            >
              {t('instance.delete')}
            </Button>
          </>
        }
      >
        <p className="text-[12px] font-medium text-ink-700">{deleteTarget?.name}</p>
      </Modal>
    </div>
  )
}
