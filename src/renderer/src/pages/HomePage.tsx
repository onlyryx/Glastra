import { useEffect, useState, type ReactNode } from 'react'
import {
  ArrowUpRight,
  ChevronRight,
  Coffee,
  FolderOpen,
  Loader2,
  Play,
  RefreshCw,
  Sparkles,
  UserRound,
  type LucideIcon
} from 'lucide-react'
import { RECOMMENDED_JAVA_MAJOR } from '@shared/constants'
import { useI18n } from '../i18n/I18nProvider'
import { api } from '../lib/api'
import { useAppStore } from '../store/useAppStore'
import { PageHeader } from '../components/layout/PageHeader'
import { CherryScene } from '../components/art/Scenes'
import { Button } from '../components/ui/Button'
import { VersionPicker } from '../components/features/versions/VersionPicker'
import { VersionTypeBadge } from '../components/features/versions/VersionTypeBadge'
import { formatDate, formatToday, greetingKey, shortenPath } from '../lib/format'
import { cn } from '../lib/cn'

function StatCard({
  icon: Icon,
  label,
  value,
  sub,
  action,
  tone
}: {
  icon: LucideIcon
  label: string
  value: ReactNode
  sub?: string
  action?: ReactNode
  tone: 'pink' | 'moss' | 'wood'
}): React.JSX.Element {
  const toneClasses = {
    pink: 'border-blossom-200/70 bg-blossom-100/70 text-blossom-700',
    moss: 'border-moss-200/80 bg-moss-100/80 text-moss-700',
    wood: 'border-wood-200/80 bg-wood-200/45 text-wood-700'
  }[tone]

  return (
    <div className="soft-panel flex flex-col rounded-[24px] p-5 transition-shadow duration-200 hover:shadow-soft">
      <div className="flex items-start justify-between gap-3">
        <span
          className={cn(
            'flex h-10 w-10 items-center justify-center rounded-[14px] border shadow-[inset_0_1px_0_rgba(255,255,255,0.7)]',
            toneClasses
          )}
        >
          <Icon size={17} strokeWidth={1.8} />
        </span>
        {action}
      </div>
      <p className="mt-4 text-[11px] font-medium uppercase tracking-[0.14em] text-ink-400">{label}</p>
      <div className="mt-1 min-w-0 text-[21px] font-semibold tracking-[-0.025em] text-ink-900">
        {value}
      </div>
      {sub && <p className="mt-1 truncate text-[11px] text-ink-400">{sub}</p>}
    </div>
  )
}

function StatusRow({
  icon: Icon,
  label,
  value,
  onClick
}: {
  icon: LucideIcon
  label: string
  value: string
  onClick?: () => void
}): React.JSX.Element {
  const content = (
    <>
      <Icon size={15} strokeWidth={1.8} className="shrink-0 text-ink-400" />
      <span className="flex-1 text-left text-[12.5px] text-ink-600">{label}</span>
      <span className="max-w-[60%] truncate text-[12px] text-ink-800">{value}</span>
      {onClick && <ChevronRight size={13} className="shrink-0 text-ink-300" />}
    </>
  )

  if (onClick) {
    return (
      <button
        type="button"
        onClick={onClick}
        className="flex w-full items-center gap-2.5 border-t border-ink-200/40 py-3.5 text-left transition-colors first:border-t-0 hover:text-ink-900"
      >
        {content}
      </button>
    )
  }

  return (
    <div className="flex items-center gap-2.5 border-t border-ink-200/40 py-3.5 first:border-t-0">
      {content}
    </div>
  )
}

export function HomePage(): React.JSX.Element {
  const { t, language } = useI18n()

  const manifest = useAppStore((state) => state.manifest)
  const manifestStatus = useAppStore((state) => state.manifestStatus)
  const selectedVersionId = useAppStore((state) => state.selectedVersionId)
  const setSelectedVersion = useAppStore((state) => state.setSelectedVersion)
  const java = useAppStore((state) => state.java)
  const javaStatus = useAppStore((state) => state.javaStatus)
  const system = useAppStore((state) => state.system)
  const accounts = useAppStore((state) => state.accounts)
  const gameDirectory = useAppStore((state) => state.gameDirectory)
  const instances = useAppStore((state) => state.instances)
  const game = useAppStore((state) => state.game)
  const navigate = useAppStore((state) => state.navigate)
  const openDirectory = useAppStore((state) => state.openDirectory)
  const refreshManifest = useAppStore((state) => state.refreshManifest)
  const openLaunchDialog = useAppStore((state) => state.openLaunchDialog)
  const setAccountDialogOpen = useAppStore((state) => state.setAccountDialogOpen)

  const latestVersion =
    manifest?.versions.find((version) => version.id === manifest.latest.release) ?? manifest?.versions[0]
  const javaRuntime = java?.runtimes[0]
  const activeProfile = accounts?.activeProfile ?? null
  const activeInstance =
    instances?.instances.find((instance) => instance.id === instances.activeInstanceId) ?? null
  const gameRunning = game.phase === 'running'
  const [activeCover, setActiveCover] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    if (!activeInstance) {
      setActiveCover(null)
      return
    }
    void api.instances
      .cover(activeInstance.id)
      .then((url) => {
        if (!cancelled) setActiveCover(url)
      })
      .catch(() => {
        if (!cancelled) setActiveCover(null)
      })
    return () => {
      cancelled = true
    }
  }, [activeInstance?.id])

  return (
    <div>
      <PageHeader
        title={t(greetingKey())}
        actions={
          <div className="flex items-center gap-2 rounded-full border border-white/70 bg-white/45 px-4 py-2 text-[11.5px] text-ink-500 backdrop-blur-sm">
            <span className="status-dot h-1.5 w-1.5 rounded-full bg-moss-500" />
            {formatToday(language)}
          </div>
        }
      />

      <section className="glass-panel hero-grid hero-panel relative overflow-hidden rounded-[32px] p-7 xl:p-10">
        <span
          className="pointer-events-none absolute -left-24 -top-28 h-80 w-80 rounded-full bg-blossom-200/50 blur-3xl"
          aria-hidden="true"
        />
        <span
          className="pointer-events-none absolute -bottom-32 right-1/3 h-72 w-72 rounded-full bg-moss-200/40 blur-3xl"
          aria-hidden="true"
        />
        <div className="relative z-10 flex min-w-0 flex-col justify-center">
          <p className="font-pixel text-[9px] tracking-[0.2em] text-blossom-700">
            MINECRAFT: JAVA EDITION
          </p>
          <h2 className="hero-title mt-4">{t('home.hero.title')}</h2>

          <div className="mt-9 flex flex-wrap items-end gap-4">
            {activeInstance ? (
              <div className="relative">
                <p className="mb-2 pl-1 text-[11px] font-medium tracking-[0.14em] text-ink-400">
                  {t('instance.title')}
                </p>
                <button
                  type="button"
                  onClick={() => navigate('library')}
                  className="flex h-16 w-[260px] items-center justify-between gap-3 rounded-[20px] border border-white/90 bg-white/70 px-4 text-left shadow-sm transition-all duration-200 hover:bg-white/95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blossom-400/60"
                >
                  <span className="flex min-w-0 flex-col gap-1">
                    <span className="truncate text-[14px] font-semibold text-ink-900">
                      {activeInstance.name}
                    </span>
                    <span className="pixel-text text-[10.5px] text-ink-400">
                      {activeInstance.versionId}
                      {activeInstance.loader === 'fabric'
                        ? ' · Fabric'
                        : activeInstance.loader === 'neoforge'
                          ? ' · NeoForge'
                          : activeInstance.loader === 'forge'
                            ? ' · Forge'
                            : ''}
                    </span>
                  </span>
                  <ChevronRight size={17} className="shrink-0 text-ink-400" />
                </button>
              </div>
            ) : (
              <VersionPicker
                manifest={manifest}
                selectedId={selectedVersionId}
                installedIds={gameDirectory?.installedVersionIds}
                onChange={setSelectedVersion}
                onViewAll={() => navigate('versions')}
              />
            )}
            <Button
              variant="primary"
              size="lg"
              className="h-16 rounded-[20px] px-9 text-[14.5px]"
              leftIcon={<Play size={17} fill="currentColor" strokeWidth={1.5} />}
              disabled={!activeInstance && !selectedVersionId}
              onClick={() => {
                if (activeInstance) {
                  openLaunchDialog({
                    versionId: activeInstance.versionId,
                    instanceId: activeInstance.id,
                    instanceName: activeInstance.name
                  })
                } else if (selectedVersionId) {
                  openLaunchDialog({ versionId: selectedVersionId })
                }
              }}
            >
              {gameRunning ? t('launch.running') : t('home.hero.launch')}
            </Button>
          </div>
        </div>

        <div className="hero-art-frame relative z-10 min-h-[320px] overflow-hidden rounded-[26px] border border-white/90 bg-[radial-gradient(125%_120%_at_18%_0%,#fff9fb_0%,#fdebf1_46%,#f6dde5_100%)] shadow-[inset_0_1px_0_rgba(255,255,255,0.95),0_28px_56px_-34px_rgba(158,61,97,0.42)]">
          {activeCover ? (
            <>
              <img
                src={activeCover}
                alt=""
                className="absolute inset-0 h-full w-full object-cover"
              />
              <span
                className="pointer-events-none absolute inset-0 bg-[linear-gradient(180deg,rgba(35,24,29,0)_55%,rgba(35,24,29,0.4)_100%)]"
                aria-hidden="true"
              />
              <span className="pixel-text absolute bottom-4 left-5 text-[10.5px] text-white/90 drop-shadow-[0_1px_2px_rgba(0,0,0,0.55)]">
                {activeInstance?.name}
              </span>
            </>
          ) : (
            <>
              <span
                className="pointer-events-none absolute -right-10 -top-12 h-52 w-52 rounded-full bg-white/50 blur-3xl"
                aria-hidden="true"
              />
              <CherryScene className="absolute inset-0 h-full w-full" />
            </>
          )}
        </div>
      </section>

      <div className="mt-5 grid gap-4 md:grid-cols-3">
        <StatCard
          icon={Sparkles}
          tone="pink"
          label={t('home.stats.latest')}
          value={<span className="pixel-text text-[21px]">{latestVersion?.id ?? '—'}</span>}
          sub={latestVersion ? formatDate(latestVersion.releaseTime, language) : undefined}
          action={
            <button
              type="button"
              onClick={() => navigate('versions')}
              className="flex h-9 w-9 items-center justify-center rounded-xl text-ink-300 transition-colors hover:bg-white/70 hover:text-ink-700"
              aria-label={t('home.hero.allVersions')}
              title={t('home.hero.allVersions')}
            >
              <ArrowUpRight size={15} />
            </button>
          }
        />

        <StatCard
          icon={Coffee}
          tone="moss"
          label={t('home.stats.java')}
          value={
            javaStatus === 'loading' && !java ? (
              <span className="flex items-center gap-2 text-[13px] font-medium text-ink-400">
                <Loader2 size={13} className="animate-spin" />
                …
              </span>
            ) : javaRuntime ? (
              javaRuntime.version
            ) : (
              <span className="text-[14px] font-medium text-ink-500">
                {t('home.status.auto')}
              </span>
            )
          }
          sub={javaRuntime ? undefined : t('home.stats.javaRecommended', { major: RECOMMENDED_JAVA_MAJOR })}
          action={
            <button
              type="button"
              onClick={() => navigate('settings')}
              className="flex h-9 w-9 items-center justify-center rounded-xl text-ink-300 transition-colors hover:bg-white/70 hover:text-ink-700"
              aria-label={t('nav.settings')}
              title={t('nav.settings')}
            >
              <ArrowUpRight size={15} />
            </button>
          }
        />

        <StatCard
          icon={FolderOpen}
          tone="wood"
          label={t('home.stats.game')}
          value={
            <span
              className="text-[12.5px] font-medium text-ink-800"
              title={gameDirectory?.path ?? system?.gameDirectory}
            >
              {gameDirectory?.path
                ? shortenPath(gameDirectory.path, 31)
                : system
                  ? shortenPath(system.gameDirectory, 31)
                  : '—'}
            </span>
          }
          action={
            <button
              type="button"
              onClick={() => void openDirectory('game')}
              className="flex h-9 w-9 items-center justify-center rounded-xl text-ink-300 transition-colors hover:bg-white/70 hover:text-ink-700"
              aria-label={t('home.stats.open')}
              title={t('home.stats.open')}
            >
              <ArrowUpRight size={15} />
            </button>
          }
        />
      </div>

      <div className="mt-5 grid gap-5 xl:grid-cols-[minmax(0,1.3fr)_minmax(0,0.9fr)]">
        <section className="glass-panel flex flex-col rounded-[28px] p-6">
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-[16px] font-semibold tracking-[-0.015em] text-ink-900">
              {t('home.feed.title')}
            </h2>
            <Button
              variant="ghost"
              size="sm"
              className="h-8 px-2.5 text-[11px] text-ink-500"
              rightIcon={<ChevronRight size={14} />}
              onClick={() => navigate('versions')}
            >
              {t('home.feed.viewAll')}
            </Button>
          </div>

          <div className="mt-1">
            {manifestStatus === 'loading' && !manifest ? (
              <div className="space-y-2 py-1">
                {Array.from({ length: 3 }).map((_, index) => (
                  <div key={index} className="flex items-center gap-3 py-2">
                    <div className="skeleton h-3 w-24" />
                    <div className="skeleton h-4 w-14 rounded-full" />
                    <div className="skeleton ml-auto h-3 w-16" />
                  </div>
                ))}
              </div>
            ) : manifestStatus === 'error' && !manifest ? (
              <div className="flex flex-col items-center justify-center gap-2 py-8 text-center">
                <p className="text-[12px] font-medium text-ink-700">{t('versions.error')}</p>
                <Button
                  variant="secondary"
                  size="sm"
                  className="mt-1"
                  leftIcon={<RefreshCw size={12} />}
                  onClick={() => void refreshManifest(true)}
                >
                  {t('versions.retry')}
                </Button>
              </div>
            ) : (
              <div>
                {(manifest?.versions.slice(0, 3) ?? []).map((version) => (
                  <button
                    key={version.id}
                    type="button"
                    onClick={() => {
                      setSelectedVersion(version.id)
                      navigate('versions')
                    }}
                    className="group flex w-full items-center gap-2.5 border-t border-ink-200/35 py-3.5 text-left transition-colors first:border-t-0 hover:bg-white/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blossom-400/60"
                  >
                    <span className="pixel-text min-w-0 flex-1 truncate text-[12px] text-ink-800 transition-colors group-hover:text-blossom-700">
                      {version.id}
                    </span>
                    <VersionTypeBadge type={version.type} />
                    <span className="w-[88px] shrink-0 text-right text-[10.5px] text-ink-400">
                      {formatDate(version.releaseTime, language)}
                    </span>
                    <ChevronRight
                      size={14}
                      className="shrink-0 text-ink-300 transition-transform group-hover:translate-x-0.5 group-hover:text-ink-500"
                    />
                  </button>
                ))}
              </div>
            )}
          </div>
        </section>

        <section className="glass-panel flex flex-col rounded-[28px] p-6">
          <h2 className="text-[16px] font-semibold tracking-[-0.015em] text-ink-900">
            {t('home.readiness.title')}
          </h2>

          <div className="mt-1">
            <StatusRow
              icon={Coffee}
              label={t('home.readiness.java')}
              value={javaRuntime ? javaRuntime.version : t('home.status.auto')}
              onClick={() => navigate('settings')}
            />
            <StatusRow
              icon={UserRound}
              label={t('home.readiness.account')}
              value={activeProfile?.name ?? t('home.status.notSignedIn')}
              onClick={() => setAccountDialogOpen(true)}
            />
            <StatusRow
              icon={FolderOpen}
              label={t('home.readiness.files')}
              value={t('home.readiness.autoDownload')}
            />
          </div>
        </section>
      </div>

    </div>
  )
}
