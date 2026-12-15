import { useEffect, useRef, useState } from 'react'
import { Boxes, Download, Loader2, Search, Upload } from 'lucide-react'
import type {
  CurseForgeFile,
  CurseForgeProject,
  CurseForgeProjectDetail,
  CurseForgeProjectType
} from '@shared/models'
import { useI18n } from '../../../i18n/I18nProvider'
import { useAppStore } from '../../../store/useAppStore'
import { api } from '../../../lib/api'
import { formatBytes } from '../../../lib/format'
import { Badge } from '../../ui/Badge'
import { Button } from '../../ui/Button'
import { Modal } from '../../ui/Modal'

function formatCount(value: number): string {
  if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(1)}M`
  if (value >= 1_000) return `${(value / 1_000).toFixed(1)}k`
  return String(value)
}

const RELEASE_TONE: Record<number, 'moss' | 'neutral' | 'pink'> = {
  1: 'moss',
  2: 'neutral',
  3: 'pink'
}

function releaseKey(type: number): 'discover.cfRelease' | 'discover.cfBeta' | 'discover.cfAlpha' {
  if (type === 2) return 'discover.cfBeta'
  if (type === 3) return 'discover.cfAlpha'
  return 'discover.cfRelease'
}

const SEARCH_PLACEHOLDER: Record<CurseForgeProjectType, string> = {
  mod: 'discover.cfSearchPlaceholder',
  resourcepack: 'discover.cfSearchPlaceholderPacks',
  shader: 'discover.cfSearchPlaceholderShaders',
  modpack: 'discover.cfSearchPlaceholderModpacks'
}

/** CurseForge browser (mods, resource packs, shaders and modpacks) over the proxy. */
export function CurseForgePanel({
  projectType,
  instanceId,
  canInstall,
  gameVersion,
  loader,
  onModpackInstall
}: {
  projectType: CurseForgeProjectType
  instanceId: string | null
  canInstall: boolean
  gameVersion?: string | null
  loader?: string | null
  onModpackInstall: (input: { projectId: number; fileId: number }) => Promise<void>
}): React.JSX.Element {
  const { t } = useI18n()
  const pushToast = useAppStore((state) => state.pushToast)
  const [query, setQuery] = useState('')
  const [debounced, setDebounced] = useState('')
  const [projects, setProjects] = useState<CurseForgeProject[]>([])
  const [total, setTotal] = useState(0)
  const [loading, setLoading] = useState(false)
  const [loadingMore, setLoadingMore] = useState(false)
  const [error, setError] = useState(false)
  const sequence = useRef(0)

  const [detail, setDetail] = useState<CurseForgeProjectDetail | null>(null)
  const [detailLoading, setDetailLoading] = useState(false)
  const [detailError, setDetailError] = useState(false)
  const [installingFile, setInstallingFile] = useState<number | null>(null)

  useEffect(() => {
    const timer = window.setTimeout(() => setDebounced(query.trim()), 400)
    return () => window.clearTimeout(timer)
  }, [query])

  useEffect(() => {
    setProjects([])
    setTotal(0)
    setError(false)
    const current = ++sequence.current
    setLoading(true)
    void api.curseforge
      .search({ query: debounced, projectType, index: 0 })
      .then((result) => {
        if (current !== sequence.current) return
        setProjects(result.projects)
        setTotal(result.total)
      })
      .catch(() => {
        if (current !== sequence.current) return
        setError(true)
        setProjects([])
      })
      .finally(() => {
        if (current === sequence.current) setLoading(false)
      })
  }, [debounced, projectType])

  const loadMore = async (): Promise<void> => {
    if (loadingMore || projects.length >= total) return
    setLoadingMore(true)
    try {
      const result = await api.curseforge.search({
        query: debounced,
        projectType,
        index: projects.length
      })
      setProjects((current) => [...current, ...result.projects])
      setTotal(result.total)
    } catch {
      setError(true)
    } finally {
      setLoadingMore(false)
    }
  }

  const openDetail = async (project: CurseForgeProject): Promise<void> => {
    setDetail({
      ...project,
      classId: 0,
      projectType,
      description: '',
      websiteUrl: '',
      files: []
    })
    setDetailLoading(true)
    setDetailError(false)
    try {
      const full = await api.curseforge.project(project.id)
      setDetail(full)
    } catch {
      setDetailError(true)
    } finally {
      setDetailLoading(false)
    }
  }

  const install = async (file: CurseForgeFile): Promise<void> => {
    if (!detail) return
    if (detail.projectType === 'modpack') {
      // The parent owns the progress panel and closing the dialog first keeps it visible.
      setDetail(null)
      await onModpackInstall({ projectId: detail.id, fileId: file.id })
      return
    }
    if (!instanceId || !canInstall) return
    setInstallingFile(file.id)
    try {
      const result = await api.curseforge.install({
        instanceId,
        projectId: detail.id,
        fileId: file.id
      })
      if (result.installed) {
        pushToast('discover.cfInstalled', 'success', { file: result.fileName })
      } else {
        pushToast('discover.cfAlreadyInstalled', 'info', { file: result.fileName })
      }
    } catch (caught) {
      pushToast('discover.cfInstallFailed', 'error', {
        message: caught instanceof Error ? caught.message : ''
      })
    } finally {
      setInstallingFile(null)
    }
  }

  const isModpack = projectType === 'modpack'
  const installBlocked = !isModpack && (!instanceId || !canInstall)

  const loaderLabel =
    loader === 'fabric' ? 'Fabric' : loader === 'neoforge' ? 'NeoForge' : loader === 'forge' ? 'Forge' : null
  const fileScore = (file: CurseForgeFile): number => {
    const games = file.gameVersions.map((value) => value.toLowerCase())
    const gameMatch = gameVersion ? games.includes(gameVersion.toLowerCase()) : false
    const loaderMatch = loaderLabel ? games.includes(loaderLabel.toLowerCase()) : false
    return (gameMatch ? 2 : 0) + (loaderMatch ? 1 : 0)
  }
  const files = [...(detail?.files ?? [])].sort((left, right) => fileScore(right) - fileScore(left))

  return (
    <div className="mt-5">
      <div className="relative">
        <Search
          size={14}
          className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-ink-300"
        />
        <input
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder={t(SEARCH_PLACEHOLDER[projectType] as never)}
          className="h-11 w-full rounded-2xl border border-ink-200/50 bg-white/70 pl-10 pr-4 text-[12.5px] text-ink-900 shadow-[inset_0_1px_2px_rgba(91,52,66,0.06)] outline-none transition-all placeholder:text-ink-300 focus:border-blossom-300/80 focus:bg-white/95 focus:ring-2 focus:ring-blossom-300/30"
        />
        {loading && (
          <Loader2
            size={14}
            className="absolute right-3.5 top-1/2 -translate-y-1/2 animate-spin text-ink-300"
          />
        )}
      </div>

      {installBlocked && (
        <p className="mt-2.5 text-[11px] text-ink-400">
          {t(projectType === 'mod' ? 'discover.cfNeedsInstance' : 'discover.cfNeedsInstanceGeneric')}
        </p>
      )}

      {error ? (
        <div className="mt-5 rounded-2xl border danger-border danger-surface px-5 py-7 text-center text-[12.5px] danger-text">
          {t('discover.cfError')}
        </div>
      ) : loading && projects.length === 0 ? (
        <div className="mt-5 grid gap-4 md:grid-cols-2 xl:grid-cols-3" aria-busy="true">
          {Array.from({ length: 6 }, (_, index) => (
            <div key={index} className="rounded-[24px] border border-white/70 bg-white/35 p-5">
              <div className="flex items-start gap-3">
                <div className="skeleton h-12 w-12 shrink-0 rounded-2xl" />
                <div className="min-w-0 flex-1">
                  <div className="skeleton h-3.5 w-2/3" />
                  <div className="skeleton mt-2 h-2 w-1/3" />
                </div>
              </div>
              <div className="skeleton mt-4 h-2.5 w-full" />
            </div>
          ))}
        </div>
      ) : projects.length === 0 ? (
        <div className="flex min-h-[260px] flex-col items-center justify-center px-6 text-center">
          <p className="text-[13.5px] font-medium text-ink-600">{t('discover.noResults')}</p>
          <p className="mt-1.5 text-[11.5px] text-ink-400">{t('discover.noResultsHint')}</p>
        </div>
      ) : (
        <>
          <div className="stagger-grid mt-5 grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {projects.map((project) => (
              <button
                key={project.id}
                type="button"
                onClick={() => void openDetail(project)}
                className="group flex flex-col rounded-[24px] border border-ink-200/55 bg-white/55 p-5 text-left shadow-[0_14px_34px_-28px_rgba(91,52,66,0.4)] transition-all hover:-translate-y-0.5 hover:border-blossom-200/75 hover:bg-white/85 hover:shadow-soft"
              >
                <div className="flex items-start gap-3">
                  <span className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-2xl border border-white/85 bg-white/60">
                    {project.logoUrl ? (
                      <img src={project.logoUrl} alt="" className="h-full w-full object-cover" />
                    ) : (
                      <Download size={20} className="text-blossom-700" />
                    )}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[14px] font-semibold tracking-[-0.01em] text-ink-900">{project.name}</p>
                    <p className="mt-1 flex items-center gap-1 text-[10.5px] text-ink-400">
                      <Download size={10} />
                      {formatCount(project.downloads)}
                    </p>
                  </div>
                </div>
                <p className="mt-3 line-clamp-2 min-h-[36px] text-[11.5px] leading-relaxed text-ink-500">
                  {project.summary}
                </p>
                {project.categories.length > 0 && (
                  <div className="mt-2.5 flex flex-wrap gap-1">
                    {project.categories.slice(0, 3).map((category) => (
                      <span
                        key={category}
                        className="rounded-full border border-white/80 bg-white/60 px-2 py-0.5 text-[9.5px] text-ink-500"
                      >
                        {category}
                      </span>
                    ))}
                  </div>
                )}
              </button>
            ))}
          </div>

          {projects.length < total && (
            <div className="mt-5 flex justify-center">
              <Button variant="subtle" loading={loadingMore} onClick={() => void loadMore()}>
                {t('discover.loadMore')}
              </Button>
            </div>
          )}
        </>
      )}

      <Modal
        open={detail !== null}
        onClose={() => setDetail(null)}
        title={detail?.name ?? ''}
        description={detail?.authors.join(', ') || undefined}
        icon={isModpack ? <Boxes size={18} /> : <Download size={18} />}
        width="lg"
        footer={
          <>
            <Button variant="secondary" onClick={() => setDetail(null)}>
              {t('launch.close')}
            </Button>
          </>
        }
      >
        {detailLoading ? (
          <div className="flex min-h-[160px] items-center justify-center">
            <Loader2 size={18} className="animate-spin text-ink-300" />
          </div>
        ) : detailError ? (
          <p className="danger-text py-6 text-center text-[11px]">{t('discover.cfError')}</p>
        ) : (
          detail && (
            <div className="space-y-3">
              <div className="flex items-center gap-3.5 rounded-2xl border border-white/80 bg-white/40 p-4">
                <span className="flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-2xl border border-white/85 bg-white/60">
                  {detail.logoUrl ? (
                    <img src={detail.logoUrl} alt="" className="h-full w-full object-cover" />
                  ) : (
                    <Download size={20} className="text-blossom-700" />
                  )}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-[13.5px] font-semibold tracking-[-0.01em] text-ink-800">{detail.name}</p>
                  <p className="mt-1 text-[11px] text-ink-400">
                    {t('discover.cfDownloads', { count: formatCount(detail.downloads) })}
                    {detail.categories.length > 0 ? ` · ${detail.categories.join(' / ')}` : ''}
                  </p>
                </div>
                {installBlocked && (
                  <Badge variant="neutral">{t('discover.cfNeedsInstanceShort')}</Badge>
                )}
              </div>

              {detail.description && (
                <p className="max-h-28 overflow-y-auto rounded-xl border border-white/70 bg-white/35 px-3.5 py-2.5 text-[11.5px] leading-relaxed text-ink-500">
                  {detail.description}
                </p>
              )}

              {isModpack && detail.files.length > 0 && (
                <p className="text-[11px] text-ink-400">{t('discover.cfModpackHint')}</p>
              )}

              {files.length === 0 ? (
                <p className="py-5 text-center text-[12px] text-ink-400">{t('discover.cfNoFiles')}</p>
              ) : (
                <div className="max-h-[300px] space-y-2 overflow-y-auto pr-1">
                  {files.map((file) => (
                    <div
                      key={file.id}
                      className="flex items-center gap-3 rounded-xl border border-white/70 bg-white/40 px-3.5 py-3"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-[11.5px] font-medium text-ink-700">
                          {file.displayName}
                        </p>
                        <p className="mt-0.5 truncate text-[10px] text-ink-400">
                          {file.fileName} · {formatBytes(file.fileLength)}
                          {file.gameVersions.length > 0
                            ? ` · ${file.gameVersions.slice(0, 4).join(', ')}`
                            : ''}
                        </p>
                      </div>
                      <Badge variant={RELEASE_TONE[file.releaseType] ?? 'neutral'}>
                        {t(releaseKey(file.releaseType))}
                      </Badge>
                      <Button
                        variant="subtle"
                        size="sm"
                        className="h-8 shrink-0 px-3 text-[10.5px]"
                        leftIcon={<Upload size={11} />}
                        disabled={installBlocked}
                        loading={installingFile === file.id}
                        onClick={() => void install(file)}
                      >
                        {isModpack ? t('discover.cfInstallModpack') : t('discover.cfInstall')}
                      </Button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )
        )}
      </Modal>
    </div>
  )
}