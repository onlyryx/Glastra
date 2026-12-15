import { useEffect, useRef, useState } from 'react'
import {
  Boxes,
  Check,
  ChevronDown,
  Compass,
  Download,
  ExternalLink,
  Image,
  Loader2,
  Package,
  Search,
  Sparkles
} from 'lucide-react'
import type {
  ModpackInstallProgress,
  ModrinthProject,
  ModrinthProjectType,
  ModrinthSearchHit,
  ModrinthVersion
} from '@shared/models'
import type { MessageKey } from '../i18n/messages'
import { formatDate } from '../lib/format'
import { api } from '../lib/api'
import { useI18n } from '../i18n/I18nProvider'
import { useAppStore } from '../store/useAppStore'
import { CurseForgePanel } from '../components/features/discover/CurseForgePanel'
import { PageHeader } from '../components/layout/PageHeader'
import { Badge } from '../components/ui/Badge'
import { Button } from '../components/ui/Button'
import { Modal } from '../components/ui/Modal'
import { cn } from '../lib/cn'

const PAGE_SIZE = 18
const MAX_MODPACK_VERSIONS = 40

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`
}

/** A disabled mod is stored as `name.jar.disabled`; compare the logical name. */
function normalizeModFileName(name: string): string {
  return name.replace(/\.disabled$/i, '')
}

function primaryFileName(version: ModrinthVersion): string | null {
  const file = version.files.find((candidate) => candidate.primary) ?? version.files[0]
  return file?.fileName ?? null
}

const TABS: Array<{ id: ModrinthProjectType; label: MessageKey; icon: typeof Package }> = [
  { id: 'mod', label: 'discover.tabs.mods', icon: Package },
  { id: 'resourcepack', label: 'discover.tabs.resourcePacks', icon: Image },
  { id: 'shader', label: 'discover.tabs.shaderPacks', icon: Sparkles },
  { id: 'modpack', label: 'discover.tabs.modpacks', icon: Boxes }
]

export function DiscoverPage(): React.JSX.Element {
  const { t, language } = useI18n()
  const instances = useAppStore((state) => state.instances)
  const navigate = useAppStore((state) => state.navigate)
  const setActiveInstance = useAppStore((state) => state.setActiveInstance)
  const applyInstanceState = useAppStore((state) => state.applyInstanceState)
  const pushToast = useAppStore((state) => state.pushToast)
  const latestRelease = useAppStore((state) => state.manifest?.latest.release ?? null)

  // Content browsing stays usable after a plain-version launch (no active
  // instance): fall back to the first instance instead of hiding everything.
  const activeInstance =
    instances?.instances.find((instance) => instance.id === instances.activeInstanceId) ??
    instances?.instances[0] ??
    null
  const instanceId = activeInstance?.id ?? null
  const modsReady =
    activeInstance?.loader === 'fabric' ||
    activeInstance?.loader === 'neoforge' ||
    activeInstance?.loader === 'forge'

  const [projectType, setProjectType] = useState<ModrinthProjectType>('mod')
  const [source, setSource] = useState<'modrinth' | 'curseforge'>('modrinth')
  const [query, setQuery] = useState('')
  const [debouncedQuery, setDebouncedQuery] = useState('')
  const [results, setResults] = useState<ModrinthSearchHit[]>([])
  const [total, setTotal] = useState(0)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState(false)
  const [installedIds, setInstalledIds] = useState<Set<string>>(new Set())
  const [installedFileNames, setInstalledFileNames] = useState<Set<string>>(new Set())
  const [installing, setInstalling] = useState<string | null>(null)
  const [modpackProgress, setModpackProgress] = useState<ModpackInstallProgress | null>(null)

  useEffect(() => api.modrinth.onModpackProgress(setModpackProgress), [])

  const [detailOpen, setDetailOpen] = useState(false)
  const [detailProject, setDetailProject] = useState<ModrinthProject | null>(null)
  const [detailVersions, setDetailVersions] = useState<ModrinthVersion[]>([])
  const [detailLoading, setDetailLoading] = useState(false)
  const [detailError, setDetailError] = useState(false)
  const [optionalTargets, setOptionalTargets] = useState<
    Array<{ projectId: string; title: string }>
  >([])

  const searchSequence = useRef(0)

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedQuery(query.trim()), 350)
    return () => window.clearTimeout(timer)
  }, [query])

  useEffect(() => {
    if (!instanceId) {
      setResults([])
      setTotal(0)
      return
    }

    void api.instances
      .content(instanceId)
      .then((content) => {
        setInstalledIds(
          new Set(
            content.mods
              .map((mod) => mod.id)
              .filter((id): id is string => Boolean(id))
          )
        )
        setInstalledFileNames(
          new Set([
            ...content.mods.map((mod) => normalizeModFileName(mod.fileName)),
            ...content.resourcePacks.map((pack) => pack.fileName),
            ...content.shaderPacks.map((pack) => pack.fileName)
          ])
        )
      })
      .catch(() => {
        setInstalledIds(new Set())
        setInstalledFileNames(new Set())
      })

    setDetailOpen(false)
    setDetailProject(null)
    setDetailVersions([])
  }, [instanceId])

  useEffect(() => {
    if (projectType === 'modpack') {
      const sequence = ++searchSequence.current
      setLoading(true)
      setError(false)
      void api.modrinth
        .searchModpacks({ query: debouncedQuery, limit: PAGE_SIZE, offset: 0 })
        .then((result) => {
          if (sequence !== searchSequence.current) return
          setResults(result.hits)
          setTotal(result.totalHits)
        })
        .catch(() => {
          if (sequence !== searchSequence.current) return
          setError(true)
          setResults([])
          setTotal(0)
        })
        .finally(() => {
          if (sequence === searchSequence.current) setLoading(false)
        })
      return
    }

    if (!instanceId) return
    if (projectType === 'mod' && !modsReady) {
      setResults([])
      setTotal(0)
      setLoading(false)
      setError(false)
      return
    }

    const sequence = ++searchSequence.current
    setLoading(true)
    setError(false)

    void api.modrinth
      .search({
        instanceId,
        query: debouncedQuery,
        projectType,
        limit: PAGE_SIZE,
        offset: 0
      })
      .then((result) => {
        if (sequence !== searchSequence.current) return
        setResults(result.hits)
        setTotal(result.totalHits)
      })
      .catch(() => {
        if (sequence !== searchSequence.current) return
        setError(true)
        setResults([])
        setTotal(0)
      })
      .finally(() => {
        if (sequence === searchSequence.current) setLoading(false)
      })
  }, [debouncedQuery, modsReady, instanceId, projectType])

  const loadMore = async (): Promise<void> => {
    if (loading) return
    if (projectType !== 'modpack' && !instanceId) return
    if (projectType === 'mod' && !modsReady) return
    const sequence = ++searchSequence.current
    setLoading(true)
    try {
      const result =
        projectType === 'modpack'
          ? await api.modrinth.searchModpacks({
              query: debouncedQuery,
              limit: PAGE_SIZE,
              offset: results.length
            })
          : await api.modrinth.search({
              instanceId: instanceId!,
              query: debouncedQuery,
              projectType,
              limit: PAGE_SIZE,
              offset: results.length
            })
      if (sequence !== searchSequence.current) return
      setResults((current) => [...current, ...result.hits])
      setTotal(result.totalHits)
    } catch {
      if (sequence === searchSequence.current) setError(true)
    } finally {
      if (sequence === searchSequence.current) setLoading(false)
    }
  }

  const install = async (projectId: string, versionId?: string): Promise<void> => {
    if (projectType === 'modpack') {
      setInstalling(versionId ?? projectId)
      setModpackProgress(null)
      // Hide the detail dialog so the page-level progress panel (and its cancel
      // button) is not covered by the modal overlay.
      setDetailOpen(false)
      try {
        const result = await api.modrinth.installModpack({
          projectId,
          ...(versionId ? { versionId } : {})
        })
        applyInstanceState(result.state)
        pushToast('discover.modpackSuccess', 'success', {
          name: result.name,
          files: result.files
        })
        setDetailOpen(false)
      } catch (error) {
        const cancelled = error instanceof Error && /cancel/i.test(error.message)
        pushToast(cancelled ? 'discover.modpackCancelled' : 'discover.modpackFailed', cancelled ? 'info' : 'error', {
          message: error instanceof Error ? error.message : ''
        })
      } finally {
        setInstalling(null)
        setModpackProgress(null)
      }
      return
    }

    if (!instanceId) return
    setInstalling(versionId ?? projectId)
    try {
      const result = await api.modrinth.install({
        instanceId,
        projectId,
        ...(versionId ? { versionId } : {})
      })
      setInstalledIds(
        new Set(
          result.content.mods
            .map((mod) => mod.id)
            .filter((id): id is string => Boolean(id))
        )
      )
      setInstalledFileNames(
        new Set([
          ...result.content.mods.map((mod) => normalizeModFileName(mod.fileName)),
          ...result.content.resourcePacks.map((pack) => pack.fileName),
          ...result.content.shaderPacks.map((pack) => pack.fileName)
        ])
      )
      if (result.installed.length > 0) {
        // Dependencies that were already present are not an error — show one
        // clear success message instead of mixing "installed" + "skipped".
        pushToast('discover.installSuccess', 'success', { count: result.installed.length })
      } else if (result.alreadyInstalled) {
        pushToast('discover.versionInstalled', 'info')
      } else if (result.skipped.length > 0) {
        pushToast('discover.installSkipped', 'info', { count: result.skipped.length })
      } else {
        pushToast('discover.installFailed', 'error')
      }
      if (result.optional.length > 0) {
        setOptionalTargets(result.optional)
        if (detailOpen) setDetailOpen(false)
      }
    } catch {
      pushToast('discover.installFailed', 'error')
    } finally {
      setInstalling(null)
    }
  }

  const installCurseForgeModpack = async (input: {
    projectId: number
    fileId: number
  }): Promise<void> => {
    setInstalling(`curseforge-${input.projectId}`)
    setModpackProgress(null)
    try {
      const result = await api.curseforge.installModpack(input)
      applyInstanceState(result.state)
      pushToast('discover.modpackSuccess', 'success', {
        name: result.name,
        files: result.files
      })
    } catch (error) {
      const cancelled = error instanceof Error && /cancel/i.test(error.message)
      pushToast(
        cancelled ? 'discover.modpackCancelled' : 'discover.modpackFailed',
        cancelled ? 'info' : 'error',
        { message: error instanceof Error ? error.message : '' }
      )
    } finally {
      setInstalling(null)
      setModpackProgress(null)
    }
  }

  const openDetails = async (hit: ModrinthSearchHit): Promise<void> => {
    if (projectType !== 'modpack' && !instanceId) return
    setDetailOpen(true)
    setDetailProject(null)
    setDetailVersions([])
    setDetailLoading(true)
    setDetailError(false)
    try {
      const [project, versions] = await Promise.all([
        api.modrinth.project(hit.id),
        projectType === 'modpack'
          ? api.modrinth.modpackVersions(hit.id)
          : api.modrinth.versions(instanceId!, hit.id)
      ])
      setDetailProject(project)
      if (project.projectType === 'modpack') {
        // Modrinth returns every pack version; keep the ones that match the
        // newest Minecraft release so the list stays usable.
        const matching = latestRelease
          ? versions.filter((version) => version.gameVersions.includes(latestRelease))
          : []
        setDetailVersions((matching.length > 0 ? matching : versions).slice(0, MAX_MODPACK_VERSIONS))
      } else {
        setDetailVersions(versions)
      }
    } catch {
      setDetailError(true)
    } finally {
      setDetailLoading(false)
    }
  }

  const isInstalled = (hit: ModrinthSearchHit): boolean =>
    projectType === 'mod' && (installedIds.has(hit.slug) || installedIds.has(hit.id))

  /** Only the version whose primary file is actually on disk counts as installed. */
  const isVersionInstalled = (version: ModrinthVersion): boolean => {
    const fileName = primaryFileName(version)
    return Boolean(fileName && installedFileNames.has(normalizeModFileName(fileName)))
  }

  const number = (value: number): string => new Intl.NumberFormat(language).format(value)

  const modTabBlocked = projectType === 'mod' && !modsReady
  const needsInstance = projectType !== 'modpack'
  const noInstancePanel = (
    <section className="glass-panel flex min-h-[360px] flex-col items-center justify-center rounded-[32px] px-8 py-16 text-center">
      <span className="flex h-16 w-16 items-center justify-center rounded-3xl border border-white/90 bg-blossom-100/70 text-blossom-700 shadow-sm">
        <Compass size={28} />
      </span>
      <h2 className="mt-5 font-display text-[30px] font-semibold tracking-[-0.035em] text-ink-900">
        {t('discover.noInstance')}
      </h2>
      <p className="mt-3 max-w-sm text-[12.5px] leading-relaxed text-ink-400">
        {t('discover.noInstanceHint')}
      </p>
      <Button variant="primary" className="mt-6" onClick={() => navigate('library')}>
        {t('discover.createInstance')}
      </Button>
    </section>
  )

  return (
    <div>
      <PageHeader
        title={t('discover.title')}
        actions={
          !activeInstance ? (
            <Button variant="subtle" onClick={() => navigate('library')}>
              {t('discover.createInstance')}
            </Button>
          ) : (
          <div className="flex items-center gap-2.5 rounded-2xl border border-white/80 bg-white/55 p-1.5 pl-4">
            <span className="text-[11px] text-ink-400">{t('discover.instance')}</span>
            <div className="relative">
              <select
                value={activeInstance.id}
                onChange={(event) => void setActiveInstance(event.target.value)}
                className="h-9 appearance-none rounded-xl border border-white/80 bg-white/70 pl-2.5 pr-8 text-[12px] font-medium text-ink-700 outline-none"
              >
                {(instances?.instances ?? []).map((instance) => (
                  <option key={instance.id} value={instance.id}>
                    {instance.name}
                  </option>
                ))}
              </select>
              <ChevronDown
                size={13}
                className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 text-ink-400"
              />
            </div>
            <Badge variant={modsReady ? 'pink' : 'neutral'}>
              {activeInstance.loader === 'fabric'
                ? `Fabric ${activeInstance.loaderVersion ?? ''}`
                : activeInstance.loader === 'neoforge'
                  ? `NeoForge ${activeInstance.loaderVersion ?? ''}`
                  : activeInstance.loader === 'forge'
                    ? `Forge ${activeInstance.loaderVersion ?? ''}`
                    : t('instance.loaderVanilla')}
            </Badge>
          </div>
          )
        }
      />

      <div className="glass-panel rounded-[30px] p-5">
        {projectType === 'modpack' && modpackProgress && (
          <div className="mb-4 rounded-2xl border border-blossom-200/70 bg-blossom-50/70 px-4 py-3.5">
            <div className="flex items-center justify-between gap-3">
              <p className="min-w-0 flex-1 truncate text-[12px] font-medium text-blossom-700">
                {t('discover.modpackProgress', { label: modpackProgress.label })}
              </p>
              <span className="shrink-0 font-pixel text-[10px] text-blossom-700">
                {modpackProgress.total > 0
                  ? `${Math.round((modpackProgress.completed / modpackProgress.total) * 100)}%`
                  : ''}
              </span>
              <Button
                variant="ghost"
                size="sm"
                className="h-7 shrink-0 px-2.5 text-[10px]"
                onClick={() => void api.modrinth.cancelModpack()}
              >
                {t('discover.modpackCancel')}
              </Button>
            </div>
            <div className="mt-2 h-2 overflow-hidden rounded-full bg-white/70">
              <div
                className="h-full rounded-full bg-[linear-gradient(90deg,#f4b6c9,#bf527a)] transition-[width] duration-300 ease-out"
                style={{
                  width: `${
                    modpackProgress.total > 0
                      ? Math.max(
                          4,
                          Math.min(100, (modpackProgress.completed / modpackProgress.total) * 100)
                        )
                      : 4
                  }%`
                }}
              />
            </div>
            <p className="mt-2 text-[10px] text-ink-400">
              {t(`discover.modpackPhase.${modpackProgress.phase}` as MessageKey)}
              {modpackProgress.total > 0
                ? ` · ${modpackProgress.completed}/${modpackProgress.total}`
                : ''}
              {modpackProgress.totalBytes > 0 ? (
                <>
                  {' · '}
                  {formatBytes(modpackProgress.bytes)} / {formatBytes(modpackProgress.totalBytes)}
                </>
              ) : null}
            </p>
            {modpackProgress.currentFile && (
              <p className="mt-0.5 truncate font-mono text-[9.5px] text-ink-300">
                {modpackProgress.currentFile}
              </p>
            )}
          </div>
        )}
        <div className="flex flex-wrap items-center gap-2.5">
          {TABS.map((tab) => {
            const Icon = tab.icon
            const active = projectType === tab.id
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setProjectType(tab.id)}
                className={cn(
                  'inline-flex items-center gap-2 rounded-full border px-4 py-2.5 text-[12px] font-medium transition-colors',
                  active
                    ? 'border-blossom-300/70 bg-blossom-100/75 text-blossom-700'
                    : 'border-white/80 bg-white/40 text-ink-400 hover:bg-white/70 hover:text-ink-600'
                )}
              >
                <Icon size={13} />
                {t(tab.label)}
              </button>
            )
          })}

          <div className="ml-auto flex items-center gap-1 rounded-full border border-white/80 bg-white/50 p-1">
            {(['modrinth', 'curseforge'] as const).map((candidate) => (
              <button
                key={candidate}
                type="button"
                onClick={() => setSource(candidate)}
                className={cn(
                  'rounded-full px-3 py-1.5 text-[10.5px] font-medium transition-colors',
                  source === candidate
                    ? 'bg-blossom-100/90 text-blossom-700'
                    : 'text-ink-400 hover:text-ink-600'
                )}
              >
                {candidate === 'modrinth' ? 'Modrinth' : 'CurseForge'}
              </button>
            ))}
          </div>
        </div>

        {source === 'modrinth' && (
          <div className="relative mt-5">
            <Search
              size={14}
              className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-ink-300"
            />
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder={
                projectType === 'modpack'
                  ? t('discover.modpackSearchPlaceholder')
                  : t('discover.searchPlaceholder')
              }
              className="h-11 w-full rounded-2xl border border-ink-200/50 bg-white/70 pl-10 pr-4 text-[12.5px] text-ink-900 shadow-[inset_0_1px_2px_rgba(91,52,66,0.06)] outline-none transition-all placeholder:text-ink-300 focus:border-blossom-300/80 focus:bg-white/95 focus:ring-2 focus:ring-blossom-300/30"
            />
          </div>
        )}

        {source === 'curseforge' ? (
          <CurseForgePanel
            key={projectType}
            projectType={projectType}
            instanceId={instanceId}
            canInstall={projectType === 'mod' ? modsReady : true}
            gameVersion={activeInstance?.versionId ?? null}
            loader={activeInstance?.loader ?? null}
            onModpackInstall={installCurseForgeModpack}
          />
        ) : needsInstance && !activeInstance ? (
          noInstancePanel
        ) : modTabBlocked ? (
          <div className="mt-5 rounded-2xl border border-white/80 bg-white/40 px-5 py-7 text-center text-[12.5px] text-ink-500">
            {t('discover.fabricRequired')}
          </div>
        ) : error ? (
          <div className="mt-5 rounded-2xl border danger-border danger-surface px-5 py-7 text-center text-[12.5px] danger-text">
            {t('discover.error')}
          </div>
        ) : loading && results.length === 0 ? (
          <div className="mt-5 grid gap-4 md:grid-cols-2 xl:grid-cols-3" aria-busy="true">
            {Array.from({ length: 6 }, (_, index) => (
              <div
                key={index}
                className="rounded-[24px] border border-white/70 bg-white/35 p-5"
                style={{ animation: `fade-up 300ms var(--ease-glass) ${index * 45}ms backwards` }}
              >
                <div className="flex items-start gap-3">
                  <div className="skeleton h-12 w-12 shrink-0 rounded-2xl" />
                  <div className="min-w-0 flex-1">
                    <div className="skeleton h-3.5 w-2/3" />
                    <div className="skeleton mt-2 h-2 w-1/3" />
                  </div>
                </div>
                <div className="skeleton mt-4 h-2.5 w-full" />
                <div className="skeleton mt-2 h-2.5 w-4/5" />
                <div className="mt-4 flex items-center justify-between border-t border-white/60 pt-3">
                  <div className="skeleton h-2.5 w-16" />
                  <div className="skeleton h-7 w-16 rounded-lg" />
                </div>
              </div>
            ))}
          </div>
        ) : results.length === 0 ? (
          <div className="flex min-h-[280px] flex-col items-center justify-center px-6 text-center">
            <Compass size={26} className="text-ink-300" />
            <p className="mt-4 text-[13.5px] font-medium text-ink-600">{t('discover.noResults')}</p>
            <p className="mt-1.5 text-[11.5px] text-ink-400">{t('discover.noResultsHint')}</p>
          </div>
        ) : (
          <>
            <div className="stagger-grid mt-5 grid gap-4 md:grid-cols-2 xl:grid-cols-3">
              {results.map((hit) => (
                <article
                  key={hit.id}
                  className="group flex cursor-pointer flex-col rounded-[24px] border border-ink-200/55 bg-white/55 p-5 shadow-[0_14px_34px_-28px_rgba(91,52,66,0.4)] transition-all hover:-translate-y-0.5 hover:border-blossom-200/75 hover:bg-white/85 hover:shadow-soft"
                  onClick={() => void openDetails(hit)}
                >
                  <div className="flex items-start gap-3">
                    <span className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-2xl border border-white/90 bg-white/65 text-blossom-700">
                      {hit.iconUrl ? (
                        <img src={hit.iconUrl} alt="" className="h-full w-full object-cover" />
                      ) : (
                        <Package size={20} />
                      )}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[14px] font-semibold tracking-[-0.01em] text-ink-900">{hit.title}</p>
                      <p className="mt-1 truncate text-[10.5px] text-ink-400">{hit.author}</p>
                    </div>
                  </div>

                  <p className="mt-3 line-clamp-2 min-h-[36px] text-[11.5px] leading-relaxed text-ink-500">
                    {hit.description}
                  </p>

                  <div className="mt-3 flex items-center gap-2 text-[10.5px] text-ink-400">
                    <Download size={11} />
                    {number(hit.downloads)}
                    {hit.categories.slice(0, 2).map((category) => (
                      <span key={category} className="rounded-full bg-white/60 px-2 py-0.5">
                        {category}
                      </span>
                    ))}
                  </div>

                  <div className="mt-4 flex items-center justify-between border-t border-white/70 pt-3.5">
                    <button
                      type="button"
                      onClick={(event) => {
                        event.stopPropagation()
                        void openDetails(hit)
                      }}
                      className="text-[10.5px] text-ink-400 transition-colors hover:text-ink-700"
                    >
                      {t('discover.projectDetails')}
                    </button>
                    {isInstalled(hit) ? (
                      <Button
                        variant="subtle"
                        size="sm"
                        disabled
                        leftIcon={<Check size={12} />}
                        className="h-8 px-3 text-[10.5px]"
                      >
                        {t('discover.installed')}
                      </Button>
                    ) : (
                      <Button
                        variant="primary"
                        size="sm"
                        className="h-8 px-3 text-[10.5px]"
                        loading={installing === hit.id}
                        leftIcon={<Download size={12} />}
                        onClick={(event) => {
                          event.stopPropagation()
                          if (projectType === 'modpack') void openDetails(hit)
                          else void install(hit.id)
                        }}
                      >
                        {projectType === 'modpack'
                          ? t('discover.modpackInstall')
                          : t('discover.install')}
                      </Button>
                    )}
                  </div>
                </article>
              ))}
            </div>

            {results.length < total && (
              <div className="mt-5 flex justify-center">
                <Button variant="subtle" loading={loading} onClick={() => void loadMore()}>
                  {t('discover.loadMore')}
                </Button>
              </div>
            )}
          </>
        )}
      </div>

      <Modal
        open={detailOpen}
        onClose={() => setDetailOpen(false)}
        title={detailProject?.title ?? t('discover.projectDetails')}
        description={detailProject?.description}
        icon={<Package size={18} />}
        width="lg"
        footer={
          <Button variant="secondary" onClick={() => setDetailOpen(false)}>
            {t('discover.close')}
          </Button>
        }
      >
        {detailLoading ? (
          <div className="flex min-h-[180px] items-center justify-center text-ink-300">
            <Loader2 size={20} className="animate-spin" />
          </div>
        ) : detailError || !detailProject ? (
          <p className="rounded-xl border danger-border danger-surface px-4 py-5 text-center text-[11px] danger-text">
            {t('discover.error')}
          </p>
        ) : (
          <div>
            <div className="flex items-center gap-2 text-[11px] text-ink-400">
              <span>
                {t('discover.stats', {
                  downloads: number(detailProject.downloads),
                  follows: number(detailProject.follows)
                })}
              </span>
              {detailProject.sourceUrl && (
                <a
                  href={detailProject.sourceUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 text-blossom-700 hover:underline"
                >
                  {t('discover.source')}
                  <ExternalLink size={10} />
                </a>
              )}
            </div>

            {detailProject.projectType === 'modpack' && (
              <p className="mt-2.5 rounded-xl border border-blossom-200/70 bg-blossom-50/60 px-3.5 py-2.5 text-[10.5px] leading-relaxed text-blossom-700">
                {t('discover.modpackHint')}
                {latestRelease && detailVersions.some((version) => version.gameVersions.includes(latestRelease))
                  ? ` ${t('discover.modpackVersionFilter', { version: latestRelease })}`
                  : ''}
              </p>
            )}

            <div className="scroll-area mt-4 max-h-[44vh] overflow-y-auto rounded-2xl border border-white/80 bg-white/35">
              {detailVersions.length === 0 ? (
                <p className="px-4 py-9 text-center text-[12px] text-ink-400">
                  {t('discover.noVersions')}
                </p>
              ) : (
                detailVersions.map((version) => {
                  const installedVersion =
                    detailProject.projectType !== 'modpack' && isVersionInstalled(version)
                  const canSwitchVersion =
                    detailProject.projectType === 'mod' &&
                    !installedVersion &&
                    detailVersions.some((candidate) => isVersionInstalled(candidate))

                  return (
                    <div
                      key={version.id}
                      className="flex items-center gap-3.5 border-b border-ink-200/35 px-4 py-3.5 last:border-b-0"
                    >
                      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-white/85 bg-white/55 text-blossom-700">
                        <Package size={15} />
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-[12.5px] font-semibold text-ink-800">
                          {version.name || version.versionNumber}
                        </p>
                        <p className="mt-0.5 text-[10px] text-ink-400">
                          {version.versionNumber}
                          {version.gameVersions.length > 0
                            ? ` · ${version.gameVersions.slice(0, 3).join(', ')}`
                            : ''}
                          {version.dependencies.length > 0
                            ? ` · ${t('discover.dependencies', { count: version.dependencies.length })}`
                            : ''}
                        </p>
                      </div>
                      <span className="hidden shrink-0 text-[10px] text-ink-300 sm:block">
                        {formatDate(version.datePublished, language)}
                      </span>
                      {projectType === 'mod' && !modsReady ? null : (
                        <Button
                          variant="subtle"
                          size="sm"
                          className="h-8 shrink-0 px-3 text-[10.5px]"
                          disabled={installedVersion}
                          loading={installing === version.id}
                          onClick={() => void install(detailProject.id, version.id)}
                        >
                          {detailProject.projectType === 'modpack'
                            ? t('discover.modpackInstall')
                            : installedVersion
                              ? t('discover.installed')
                              : canSwitchVersion
                                ? t('discover.switchVersion')
                                : t('discover.install')}
                        </Button>
                      )}
                    </div>
                  )
                })
              )}
            </div>
          </div>
        )}
      </Modal>

      <Modal
        open={optionalTargets.length > 0}
        onClose={() => setOptionalTargets([])}
        title={t('discover.optionalDependencies', { count: optionalTargets.length })}
        icon={<Package size={18} />}
        width="sm"
        footer={
          <Button variant="secondary" onClick={() => setOptionalTargets([])}>
            {t('discover.close')}
          </Button>
        }
      >
        <p className="text-[10px] leading-relaxed text-ink-400">
          {t('discover.optionalHint')}
        </p>
        <div className="mt-3 divide-y divide-ink-200/35 rounded-xl border border-white/80 bg-white/35">
          {optionalTargets.map((target) => (
            <div key={target.projectId} className="flex items-center gap-3 px-3 py-2.5">
              <span className="flex h-8 w-8 items-center justify-center rounded-lg border border-white/85 bg-white/55 text-blossom-700">
                <Package size={12} />
              </span>
              <p className="min-w-0 flex-1 truncate text-[11px] font-medium text-ink-700">
                {target.title}
              </p>
              <Button
                variant="subtle"
                size="sm"
                className="h-7 px-2 text-[9.5px]"
                loading={installing === target.projectId}
                onClick={() => {
                  setOptionalTargets((current) =>
                    current.filter((entry) => entry.projectId !== target.projectId)
                  )
                  void install(target.projectId)
                }}
              >
                {t('discover.install')}
              </Button>
            </div>
          ))}
        </div>
      </Modal>
    </div>
  )
}
