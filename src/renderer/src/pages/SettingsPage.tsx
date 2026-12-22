import { useEffect, useState } from 'react'
import {
  ChevronDown,
  Coffee,
  ExternalLink,
  FolderOpen,
  FolderSearch,
  Gauge,
  Globe,
  HardDrive,
  Image as ImageIcon,
  ImagePlus,
  Languages,
  Monitor,
  Moon,
  Palette,
  RefreshCw,
  ScrollText,
  Sun,
  Trash2,
  type LucideIcon
} from 'lucide-react'
import type { JavaRuntime } from '@shared/models'
import { RECOMMENDED_JAVA_MAJOR } from '@shared/constants'
import { useI18n } from '../i18n/I18nProvider'
import { useAppStore } from '../store/useAppStore'
import { PageHeader } from '../components/layout/PageHeader'
import { Badge } from '../components/ui/Badge'
import { Button } from '../components/ui/Button'
import { SegmentedControl } from '../components/ui/SegmentedControl'
import { Switch } from '../components/ui/Switch'
import { GlastraMark } from '../components/art/Marks'
import { formatBytes, javaSourceKey, shortenPath } from '../lib/format'
import { cn } from '../lib/cn'

function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min
  return Math.min(max, Math.max(min, Math.round(value)))
}

function ChevronDownSmall(): React.JSX.Element {
  return (
    <ChevronDown
      size={11}
      className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 text-ink-400"
    />
  )
}

function SettingsCard({
  icon: Icon,
  title,
  description,
  actions,
  children,
  className
}: {
  icon: LucideIcon
  title: string
  description?: string
  actions?: React.ReactNode
  children: React.ReactNode
  className?: string
}): React.JSX.Element {
  return (
    <section className={cn('glass-panel rounded-[28px] p-6', className)}>
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-start gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl border border-white/85 bg-white/55 text-blossom-700 shadow-sm">
            <Icon size={17} strokeWidth={1.8} />
          </span>
          <div className="min-w-0">
            <h2 className="text-[16px] font-semibold tracking-[-0.015em] text-ink-900">{title}</h2>
            {description && (
              <p className="mt-1 text-[11.5px] leading-relaxed text-ink-400">{description}</p>
            )}
          </div>
        </div>
        {actions && <div className="flex shrink-0 flex-wrap items-center justify-end gap-2">{actions}</div>}
      </div>
      <div className="mt-5">{children}</div>
    </section>
  )
}

function RuntimeCard({
  runtime,
  recommended
}: {
  runtime: JavaRuntime
  recommended: boolean
}): React.JSX.Element {
  const { t } = useI18n()
  const configured = runtime.source === 'configured'

  return (
    <div
      className={cn(
        'rounded-2xl border p-3.5 transition-colors',
        configured
          ? 'border-blossom-200/85 bg-blossom-50/55'
          : 'border-white/85 bg-white/40'
      )}
    >
      <div className="flex items-start gap-3">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-moss-200/80 bg-moss-100/80 font-pixel text-[17px] text-moss-700">
          {runtime.major}
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <p className="text-[12.5px] font-semibold text-ink-800">Java {runtime.version}</p>
            {recommended && <Badge variant="moss">{t('settings.java.recommended')}</Badge>}
            {configured && <Badge variant="pink">{t('settings.java.configured')}</Badge>}
            {runnerIsLegacy(runtime) && <Badge variant="wood">{t('settings.java.legacy')}</Badge>}
          </div>
          <p className="mt-0.5 text-[10px] text-ink-400">
            {runtime.vendor} · {runtime.arch}
          </p>
        </div>
      </div>

      <div className="mt-2.5 flex items-center gap-2 rounded-lg border border-white/70 bg-white/40 px-2 py-1.5">
        <span className="shrink-0 text-[8.5px] font-medium uppercase tracking-[0.12em] text-ink-400">
          {t('settings.java.path')}
        </span>
        <span
          className="min-w-0 flex-1 truncate font-mono text-[9px] text-ink-500"
          title={runtime.path}
        >
          {shortenPath(runtime.path, 54)}
        </span>
        {!configured && (
          <Badge variant="outline" className="shrink-0 px-1.5 text-[8px]">
            {t(javaSourceKey(runtime.source))}
          </Badge>
        )}
      </div>
    </div>
  )
}

function runnerIsLegacy(runtime: JavaRuntime): boolean {
  return runtime.major < 17
}

function platformLabel(platform: string | undefined): string {
  switch (platform) {
    case 'win32':
      return 'Windows'
    case 'darwin':
      return 'macOS'
    case 'linux':
      return 'Linux'
    default:
      return platform ?? '—'
  }
}

export function SettingsPage(): React.JSX.Element {
  const { t } = useI18n()
  const settings = useAppStore((state) => state.settings)
  const system = useAppStore((state) => state.system)
  const java = useAppStore((state) => state.java)
  const javaStatus = useAppStore((state) => state.javaStatus)
  const gameDirectory = useAppStore((state) => state.gameDirectory)
  const updateSettings = useAppStore((state) => state.updateSettings)
  const customBackground = useAppStore((state) => state.customBackground)
  const chooseCustomBackground = useAppStore((state) => state.chooseCustomBackground)
  const removeCustomBackground = useAppStore((state) => state.removeCustomBackground)
  const scanJava = useAppStore((state) => state.scanJava)
  const chooseJava = useAppStore((state) => state.chooseJava)
  const chooseGameDirectory = useAppStore((state) => state.chooseGameDirectory)
  const useOfficialGameDirectory = useAppStore((state) => state.useOfficialGameDirectory)
  const resetGameDirectory = useAppStore((state) => state.resetGameDirectory)
  const openDirectory = useAppStore((state) => state.openDirectory)
  const appUpdate = useAppStore((state) => state.appUpdate)
  const checkForUpdates = useAppStore((state) => state.checkForUpdates)
  const installUpdate = useAppStore((state) => state.installUpdate)
  const openExternal = useAppStore((state) => state.openExternal)
  const gamePhase = useAppStore((state) => state.game.phase)
  const [resolutionMode, setResolutionMode] = useState('default')
  const [widthInput, setWidthInput] = useState('1280')
  const [heightInput, setHeightInput] = useState('800')
  const [proxyInput, setProxyInput] = useState(settings?.curseForgeProxyUrl ?? '')

  useEffect(() => {
    setProxyInput(settings?.curseForgeProxyUrl ?? '')
  }, [settings?.curseForgeProxyUrl])

  useEffect(() => {
    if (!settings) return
    if (settings.windowWidth === null || settings.windowHeight === null) {
      setResolutionMode('default')
      return
    }
    const preset = `${settings.windowWidth}x${settings.windowHeight}`
    setResolutionMode(
      preset === '1600x900' || preset === '1920x1080' || preset === '2560x1440'
        ? preset
        : 'custom'
    )
    setWidthInput(String(settings.windowWidth))
    setHeightInput(String(settings.windowHeight))
  }, [settings?.windowWidth, settings?.windowHeight])

  const commitResolution = (): void => {
    const width = clamp(Number(widthInput), 640, 7680)
    const height = clamp(Number(heightInput), 480, 4320)
    setWidthInput(String(width))
    setHeightInput(String(height))
    void updateSettings({ windowWidth: width, windowHeight: height })
  }

  if (!settings || !system) return <div />

  const configuredUnavailable = java?.warnings.includes('configured-runtime-unavailable') ?? false
  const scanning = javaStatus === 'loading'
  const highestMajor = Math.max(0, ...(java?.runtimes.map((runtime) => runtime.major) ?? []))

  const directories = [
    {
      kind: 'logs' as const,
      icon: ScrollText,
      label: t('settings.paths.logs'),
      path: system.logsDirectory
    },
    {
      kind: 'data' as const,
      icon: HardDrive,
      label: t('settings.paths.data'),
      path: system.userDataPath
    }
  ]

  const currentGamePath = gameDirectory?.path ?? system.gameDirectory
  const installedCount = gameDirectory?.installedVersionIds.length ?? 0
  const directoryBadge = gameDirectory?.isOfficial
    ? t('settings.gameDirectory.official')
    : gameDirectory?.isDefault
      ? t('settings.gameDirectory.default')
      : t('settings.gameDirectory.custom')

  const updateStatus = appUpdate?.status ?? 'idle'
  const updateVersion = appUpdate?.latestVersion ?? null
  const updatePercent = appUpdate?.percent ?? 0
  const gameBusy =
    gamePhase === 'checking' ||
    gamePhase === 'downloading' ||
    gamePhase === 'java' ||
    gamePhase === 'launching' ||
    gamePhase === 'running'
  const releaseUrl = updateVersion
    ? `https://github.com/onlyryx/Glastra/releases/tag/v${updateVersion}`
    : 'https://github.com/onlyryx/Glastra/releases'
  const canCheckUpdate =
    updateStatus !== 'checking' &&
    updateStatus !== 'available' &&
    updateStatus !== 'downloading' &&
    updateStatus !== 'downloaded' &&
    updateStatus !== 'installing' &&
    updateStatus !== 'disabled'
  let updateTitle = t('settings.update.idleTitle')
  let updateDetail = t('settings.update.idleDetail')
  if (updateStatus === 'disabled') {
    updateTitle = t('settings.update.disabledTitle')
    updateDetail = t('settings.update.disabledDetail')
  } else if (updateStatus === 'checking') {
    updateTitle = t('settings.update.checking')
    updateDetail = t('settings.update.checkingDetail')
  } else if (updateStatus === 'available') {
    updateTitle = t('settings.update.availableTitle', { version: updateVersion ?? '' })
    updateDetail = t('settings.update.availableDetail')
  } else if (updateStatus === 'downloading') {
    updateTitle = t('settings.update.downloadingTitle', { version: updateVersion ?? '' })
    const speedText = appUpdate?.bytesPerSecond
      ? ` · ${formatBytes(appUpdate.bytesPerSecond)}/s`
      : ''
    updateDetail =
      (appUpdate?.total ?? 0) > 0
        ? t('settings.update.downloadingDetail', {
            percent: Math.round(updatePercent),
            transferred: formatBytes(appUpdate?.transferred ?? 0),
            total: formatBytes(appUpdate?.total ?? 0),
            speed: speedText
          })
        : t('settings.update.availableDetail')
  } else if (updateStatus === 'downloaded') {
    updateTitle = t('settings.update.readyTitle', { version: updateVersion ?? '' })
    updateDetail = t('settings.update.readyDetail')
  } else if (updateStatus === 'not-available') {
    updateTitle = t('settings.update.upToDateTitle')
    updateDetail = t('settings.update.upToDateDetail', { version: system.appVersion })
  } else if (updateStatus === 'installing') {
    updateTitle = t('settings.update.installingTitle', { version: updateVersion ?? '' })
    updateDetail = t('settings.update.installingDetail')
  } else if (updateStatus === 'error') {
    updateTitle = t('settings.update.failedTitle')
    const rawError = appUpdate?.error ?? ''
    if (/latest\.yml|404/i.test(rawError)) {
      updateDetail = t('settings.update.errorFeed')
    } else if (/signature|ERR_UPDATER_INVALID_SIGNATURE/i.test(rawError)) {
      updateDetail = t('settings.update.errorSignature')
    } else if (/ENOTFOUND|ETIMEDOUT|ECONN|getaddrinfo|network/i.test(rawError)) {
      updateDetail = t('settings.update.errorNetwork')
    } else {
      updateDetail = rawError
        ? `${t('settings.update.failedDetail')} ${rawError}`
        : t('settings.update.failedDetail')
    }
  }

  return (
    <div>
      <PageHeader title={t('settings.title')} />

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
        <SettingsCard
          icon={Palette}
          title={t('settings.appearance.title')}
          className="h-full"
        >
          <div className="setting-row border-t-0 pt-0">
            <div className="flex items-center gap-2 text-[13px] font-medium text-ink-700">
              <Languages size={14} className="text-ink-400" />
              {t('settings.language')}
            </div>
            <SegmentedControl
              options={[
                { value: 'zh-CN', label: t('settings.language.zh') },
                { value: 'en-US', label: t('settings.language.en') }
              ]}
              value={settings.language}
              onChange={(value) => void updateSettings({ language: value })}
              label={t('settings.language')}
            />
          </div>

          <div className="setting-row">
            <div>
              <div className="flex items-center gap-2 text-[13px] font-medium text-ink-700">
                <Monitor size={14} className="text-ink-400" />
                {t('settings.motion')}
              </div>
            </div>
            <Switch
              checked={!settings.reduceMotion}
              onChange={(checked) => void updateSettings({ reduceMotion: !checked })}
              label={t('settings.motion')}
            />
          </div>

          <div className="mt-5">
            <p className="text-[11px] font-medium text-ink-600">{t('settings.theme')}</p>
            <div className="mt-2 grid gap-2.5 sm:grid-cols-2">
              <button
                type="button"
                onClick={() => void updateSettings({ theme: 'light' })}
                aria-pressed={settings.theme === 'light'}
                className={cn(
                  'rounded-2xl border p-3 text-left transition-all duration-200',
                  settings.theme === 'light'
                    ? 'border-blossom-300/80 bg-white/60 ring-1 ring-blossom-300/50'
                    : 'border-white/70 bg-white/30 hover:bg-white/50'
                )}
              >
                <div className="flex h-10 items-end gap-1 rounded-lg border border-white/80 bg-[linear-gradient(135deg,#fdfbf9_0%,#fdeaf0_55%,#fad6e1_100%)] p-1.5">
                  <span className="h-5 w-8 rounded-md border border-white/90 bg-white/70" />
                  <span className="h-3.5 w-4 rounded-md bg-blossom-400/80" />
                  <span className="ml-auto flex h-5 w-5 items-center justify-center rounded-full bg-white/80 text-blossom-700">
                    <Sun size={11} />
                  </span>
                </div>
                <div className="mt-2 flex items-center justify-between gap-2">
                  <p className="text-[11px] font-semibold text-ink-800">{t('settings.theme.light')}</p>
                  {settings.theme === 'light' && (
                    <Badge variant="pink">{t('settings.active')}</Badge>
                  )}
                </div>
              </button>

              <button
                type="button"
                onClick={() => void updateSettings({ theme: 'dark' })}
                aria-pressed={settings.theme === 'dark'}
                className={cn(
                  'rounded-2xl border p-3 text-left transition-all duration-200',
                  settings.theme === 'dark'
                    ? 'border-blossom-300/80 bg-white/55 ring-1 ring-blossom-300/50'
                    : 'border-white/70 bg-white/30 hover:bg-white/45'
                )}
              >
                <div className="flex h-10 items-end gap-1 rounded-lg border border-white/20 bg-[linear-gradient(135deg,#141013_0%,#241b21_55%,#3a2730_100%)] p-1.5">
                  <span className="h-4 w-8 rounded-md border border-white/15 bg-white/15" />
                  <span className="h-3 w-4 rounded-md bg-blossom-400/60" />
                  <span className="ml-auto flex h-5 w-5 items-center justify-center rounded-full bg-white/15 text-blossom-200">
                    <Moon size={11} />
                  </span>
                </div>
                <div className="mt-2 flex items-center justify-between gap-2">
                  <p className="text-[11px] font-semibold text-ink-700">{t('settings.theme.dark')}</p>
                  {settings.theme === 'dark' && (
                    <Badge variant="pink">{t('settings.active')}</Badge>
                  )}
                </div>
              </button>
            </div>
          </div>

          <div className="mt-5">
            <p className="text-[11px] font-medium text-ink-600">{t('settings.background.title')}</p>
            <div className="mt-2 rounded-2xl border border-white/80 bg-white/35 p-3.5">
              <div className="flex items-center gap-3.5">
                <div className="settings-bg-preview relative flex h-[72px] w-[132px] shrink-0 items-center justify-center overflow-hidden rounded-xl border border-white/85">
                  {customBackground ? (
                    <img src={customBackground} alt="" className="h-full w-full object-cover" />
                  ) : (
                    <ImageIcon size={22} className="text-blossom-400" />
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-[12.5px] font-semibold text-ink-800">
                    {customBackground
                      ? t('settings.background.set')
                      : t('settings.background.empty')}
                  </p>
                  <p className="mt-1 text-[11px] leading-relaxed text-ink-400">
                    {t('settings.background.hint')}
                  </p>
                </div>
              </div>
              <div className="mt-3 flex flex-wrap items-center justify-end gap-2">
                <Button
                  variant="secondary"
                  size="sm"
                  leftIcon={<ImagePlus size={13} />}
                  onClick={() => void chooseCustomBackground()}
                >
                  {t(
                    customBackground
                      ? 'settings.background.change'
                      : 'settings.background.choose'
                  )}
                </Button>
                {customBackground && (
                  <Button
                    variant="ghost"
                    size="sm"
                    leftIcon={<Trash2 size={13} />}
                    aria-label={t('settings.background.removeLabel')}
                    onClick={() => void removeCustomBackground()}
                  >
                    {t('settings.background.remove')}
                  </Button>
                )}
              </div>
            </div>
          </div>
        </SettingsCard>

        <SettingsCard
          icon={Gauge}
          title={t('settings.launch.title')}
          description={t('settings.launch.hint')}
          className="h-full"
        >
          <div className="setting-row border-t-0 pt-0">
            <div className="flex items-center gap-2 text-[13px] font-medium text-ink-700">
              <HardDrive size={14} className="text-ink-400" />
              {t('settings.launch.source')}
            </div>
            <SegmentedControl
              options={[
                { value: 'auto', label: t('settings.launch.sourceAuto') },
                { value: 'mirror', label: t('settings.launch.sourceMirror') },
                { value: 'official', label: t('settings.launch.sourceOfficial') }
              ]}
              value={settings.downloadSource}
              onChange={(value) => void updateSettings({ downloadSource: value })}
              label={t('settings.launch.source')}
            />
          </div>

          <div className="setting-row">
            <div>
              <div className="flex items-center gap-2 text-[13px] font-medium text-ink-700">
                <Globe size={14} className="text-ink-400" />
                {t('settings.curseforge.proxy')}
              </div>
              <p className="mt-0.5 max-w-[260px] text-[10.5px] leading-relaxed text-ink-400">
                {t('settings.curseforge.proxyHint')}
              </p>
            </div>
            <input
              value={proxyInput}
              onChange={(event) => setProxyInput(event.target.value)}
              onBlur={() => {
                const value = proxyInput.trim()
                if (value === settings.curseForgeProxyUrl) return
                try {
                  const url = new URL(value)
                  if (url.protocol !== 'https:' && url.protocol !== 'http:') throw new Error()
                  void updateSettings({ curseForgeProxyUrl: value })
                } catch {
                  setProxyInput(settings.curseForgeProxyUrl)
                }
              }}
              aria-label={t('settings.curseforge.proxy')}
              className="h-9 w-[220px] rounded-lg border border-white/85 bg-white/65 px-2.5 font-mono text-[10px] text-ink-800 outline-none transition-all focus:border-blossom-300/80 focus:bg-white/90 focus:ring-2 focus:ring-blossom-300/30"
            />
          </div>

          <div className="setting-row">
            <div>
              <div className="flex items-center gap-2 text-[13px] font-medium text-ink-700">
                <RefreshCw size={14} className="text-ink-400" />
                {t('settings.modpackChannel.title')}
              </div>
              <p className="mt-0.5 max-w-[270px] text-[10.5px] leading-relaxed text-ink-400">
                {t('settings.modpackChannel.hint')}
              </p>
            </div>
            <SegmentedControl
              options={[
                { value: 'release', label: t('settings.modpackChannel.release') },
                { value: 'beta', label: t('settings.modpackChannel.beta') }
              ]}
              value={settings.modpackUpdateChannel}
              onChange={(value) =>
                void updateSettings({ modpackUpdateChannel: value as 'release' | 'beta' })
              }
              label={t('settings.modpackChannel.title')}
            />
          </div>

          <div className="setting-row">
            <div className="flex items-center gap-2 text-[13px] font-medium text-ink-700">
              <Gauge size={14} className="text-ink-400" />
              {t('settings.launch.memory')}
            </div>
            <div className="relative">
              <select
                value={settings.memoryMb === null ? 'auto' : String(settings.memoryMb)}
                onChange={(event) =>
                  void updateSettings({
                    memoryMb: event.target.value === 'auto' ? null : Number(event.target.value)
                  })
                }
                aria-label={t('settings.launch.memory')}
                className="h-8 appearance-none rounded-lg border border-white/85 bg-white/70 pl-2 pr-7 text-[11px] font-medium text-ink-700 outline-none focus:border-blossom-300/80 focus:ring-2 focus:ring-blossom-300/30"
              >
                <option value="auto">{t('settings.launch.memoryAuto')}</option>
                {[1024, 2048, 4096, 8192, 16384].map((mb) => (
                  <option key={mb} value={String(mb)}>
                    {mb >= 1024 ? `${mb / 1024} GB` : `${mb} MB`}
                  </option>
                ))}
              </select>
              <ChevronDownSmall />
            </div>
          </div>

          <div className="setting-row">
            <div className="flex items-center gap-2 text-[13px] font-medium text-ink-700">
              <Monitor size={14} className="text-ink-400" />
              {t('settings.launch.resolution')}
            </div>
            <div className="flex items-center gap-2">
              {resolutionMode === 'custom' && (
                <>
                  <input
                    type="number"
                    min={640}
                    max={7680}
                    value={widthInput}
                    onChange={(event) => setWidthInput(event.target.value)}
                    onBlur={commitResolution}
                    aria-label={t('settings.launch.width')}
                    className="h-8 w-20 rounded-lg border border-white/85 bg-white/70 px-2 text-[11px] text-ink-800 outline-none focus:border-blossom-300/80 focus:ring-2 focus:ring-blossom-300/30"
                  />
                  <span className="text-[10px] text-ink-300">×</span>
                  <input
                    type="number"
                    min={480}
                    max={4320}
                    value={heightInput}
                    onChange={(event) => setHeightInput(event.target.value)}
                    onBlur={commitResolution}
                    aria-label={t('settings.launch.height')}
                    className="h-8 w-20 rounded-lg border border-white/85 bg-white/70 px-2 text-[11px] text-ink-800 outline-none focus:border-blossom-300/80 focus:ring-2 focus:ring-blossom-300/30"
                  />
                </>
              )}
              <div className="relative">
                <select
                  value={resolutionMode}
                  onChange={(event) => {
                    const mode = event.target.value
                    setResolutionMode(mode)
                    if (mode !== 'custom') {
                      const [width, height] =
                        mode === 'default'
                          ? [null, null]
                          : mode.split('x').map((part) => Number(part))
                      void updateSettings({ windowWidth: width, windowHeight: height })
                    }
                  }}
                  aria-label={t('settings.launch.resolution')}
                  className="h-8 appearance-none rounded-lg border border-white/85 bg-white/70 pl-2 pr-7 text-[11px] font-medium text-ink-700 outline-none focus:border-blossom-300/80 focus:ring-2 focus:ring-blossom-300/30"
                >
                  <option value="default">{t('settings.launch.resolutionDefault')}</option>
                  <option value="1600x900">1600 × 900</option>
                  <option value="1920x1080">1920 × 1080</option>
                  <option value="2560x1440">2560 × 1440</option>
                  <option value="custom">{t('settings.launch.resolutionCustom')}</option>
                </select>
                <ChevronDownSmall />
              </div>
            </div>
          </div>
        </SettingsCard>

        <SettingsCard
          icon={Monitor}
          title={t('settings.about.title')}
          className="h-full xl:col-span-2"
        >
          <div className="flex flex-wrap items-center gap-x-6 gap-y-4">
            <div className="flex items-center gap-3 rounded-2xl border border-white/80 bg-white/40 px-4 py-3">
              <GlastraMark size={38} />
              <p className="text-[15px] font-semibold tracking-[-0.01em] text-ink-900">Glastra</p>
              <Badge variant="pink">v{system.appVersion}</Badge>
            </div>

            <dl className="flex flex-wrap items-center gap-x-8 gap-y-2 text-[11px]">
              <div>
                <dt className="text-[10px] uppercase tracking-[0.12em] text-ink-400">
                  {t('settings.about.version')}
                </dt>
                <dd className="mt-0.5 font-medium text-ink-700">{system.appVersion}</dd>
              </div>
              <div>
                <dt className="text-[10px] uppercase tracking-[0.12em] text-ink-400">
                  {t('settings.about.platform')}
                </dt>
                <dd className="mt-0.5 font-medium text-ink-700">
                  {platformLabel(system.platform)} · {system.arch}
                </dd>
              </div>
            </dl>

            <p className="text-[10.5px] leading-relaxed text-ink-400 xl:ml-auto xl:max-w-[260px]">
              {t('settings.about.legal')}
            </p>
          </div>
        </SettingsCard>
      </div>

      <SettingsCard
        icon={RefreshCw}
        title={t('settings.update.title')}
        className="mt-5"
        actions={
          updateStatus === 'downloaded' ? (
            <Badge variant="pink">{t('settings.update.badgeReady')}</Badge>
          ) : undefined
        }
      >
        <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <p
                className="text-[12.5px] font-semibold text-ink-800"
                data-update-status={updateStatus}
              >
                {updateTitle}
              </p>
              <span className="text-[10px] text-ink-300">v{system.appVersion}</span>
            </div>
            <p className="mt-1 text-[11px] leading-relaxed text-ink-500" data-update-detail>
              {updateDetail}
            </p>
            {updateStatus === 'downloading' && (
              <div className="mt-2.5 h-1.5 max-w-[460px] overflow-hidden rounded-full bg-white/70">
                <div
                  className="h-full rounded-full bg-blossom-500 transition-[width] duration-300"
                  style={{ width: `${Math.min(100, Math.max(0, updatePercent))}%` }}
                />
              </div>
            )}
            {updateStatus === 'downloaded' && gameBusy && (
              <p className="mt-1.5 text-[10.5px] text-wood-700">
                {t('settings.update.gameBusyHint')}
              </p>
            )}
          </div>
          <div className="flex shrink-0 flex-wrap items-center gap-2">
            {updateVersion && updateStatus !== 'disabled' && (
              <Button
                variant="ghost"
                size="sm"
                rightIcon={<ExternalLink size={11} />}
                onClick={() => void openExternal(releaseUrl)}
              >
                {t('settings.update.viewRelease')}
              </Button>
            )}
            {updateStatus === 'downloaded' || updateStatus === 'installing' ? (
              <Button
                variant="primary"
                size="sm"
                data-update-action="install"
                loading={updateStatus === 'installing'}
                disabled={gameBusy || updateStatus === 'installing'}
                leftIcon={<RefreshCw size={12} />}
                onClick={() => void installUpdate()}
              >
                {updateStatus === 'installing'
                  ? t('settings.update.installing')
                  : t('settings.update.restart')}
              </Button>
            ) : (
              <Button
                variant="secondary"
                size="sm"
                data-update-action="check"
                loading={updateStatus === 'checking'}
                disabled={!canCheckUpdate}
                leftIcon={<RefreshCw size={12} />}
                onClick={() => void checkForUpdates()}
              >
                {updateStatus === 'error'
                  ? t('settings.update.retry')
                  : updateStatus === 'checking'
                    ? t('settings.update.checking')
                    : t('settings.update.check')}
              </Button>
            )}
          </div>
        </div>
        <p className="mt-3 text-[10px] leading-relaxed text-ink-400">
          {t('settings.update.note')}
        </p>
      </SettingsCard>

      <SettingsCard
        icon={FolderOpen}
        title={t('settings.gameDirectory.title')}
        className="mt-5"
        actions={
          <>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => void chooseGameDirectory()}
            >
              {t('settings.gameDirectory.choose')}
            </Button>
            <Button
              variant="ghost"
              size="sm"
              rightIcon={<ExternalLink size={11} />}
              onClick={() => void openDirectory('game')}
            >
              {t('settings.gameDirectory.open')}
            </Button>
          </>
        }
      >
        <div className="rounded-2xl border border-white/80 bg-white/40 p-3.5">
          <div className="flex flex-wrap items-center gap-2">
            <Badge
              variant={
                gameDirectory?.isOfficial
                  ? 'moss'
                  : gameDirectory?.isDefault
                    ? 'neutral'
                    : 'wood'
              }
            >
              {directoryBadge}
            </Badge>
            <span className="text-[9.5px] text-ink-400">
              {installedCount > 0
                ? t('settings.gameDirectory.versions', { count: installedCount })
                : t('settings.gameDirectory.noVersions')}
            </span>
            <div className="ml-auto flex flex-wrap items-center gap-1.5">
              {gameDirectory?.officialExists && !gameDirectory.isOfficial && (
                <Button
                  variant="subtle"
                  size="sm"
                  className="h-7 px-2 text-[10px]"
                  onClick={() => void useOfficialGameDirectory()}
                >
                  {t('settings.gameDirectory.useOfficial')}
                </Button>
              )}
              {gameDirectory && !gameDirectory.isDefault && (
                <Button
                  variant="ghost"
                  size="sm"
                  className="h-7 px-2 text-[10px]"
                  onClick={() => void resetGameDirectory()}
                >
                  {t('settings.gameDirectory.reset')}
                </Button>
              )}
            </div>
          </div>
          <p className="mt-2 break-all font-mono text-[10px] leading-relaxed text-ink-500" title={currentGamePath}>
            {currentGamePath}
          </p>
        </div>
      </SettingsCard>

      <SettingsCard
        icon={Coffee}
        title={t('settings.java.title')}
        className="mt-5"
        actions={
          <>
            {java && java.runtimes.length > 0 && (
              <Badge variant="neutral">{t('settings.java.count', { count: java.runtimes.length })}</Badge>
            )}
            <Button
              variant="secondary"
              size="sm"
              loading={scanning}
              leftIcon={<RefreshCw size={12} />}
              onClick={() => void scanJava(true)}
              aria-label={t('a11y.scanJava')}
            >
              {scanning ? t('settings.java.scanning') : t('settings.java.scan')}
            </Button>
            <Button
              variant="subtle"
              size="sm"
              disabled={scanning}
              leftIcon={<FolderSearch size={12} />}
              onClick={() => void chooseJava()}
            >
              {t('settings.java.choose')}
            </Button>
          </>
        }
      >
        {configuredUnavailable && (
          <div className="mb-3 flex items-center gap-2 rounded-xl border border-wood-200/70 bg-wood-200/40 px-3 py-2 text-[10.5px] text-wood-700">
            <Coffee size={13} />
            {t('settings.java.configuredUnavailable')}
          </div>
        )}

        {javaStatus === 'error' && (
          <div className="mb-3 flex flex-wrap items-center gap-2 rounded-xl border border-wood-200/70 bg-wood-200/40 px-3 py-2 text-[10.5px] text-wood-700">
            {t('settings.java.scanFailed')}
            <button
              type="button"
              onClick={() => void scanJava(true)}
              className="font-medium underline underline-offset-2 hover:text-wood-800"
            >
              {t('versions.retry')}
            </button>
          </div>
        )}

        {scanning && !java ? (
          <div className="grid gap-2.5 md:grid-cols-2">
            {Array.from({ length: 2 }).map((_, index) => (
              <div key={index} className="rounded-2xl border border-white/80 bg-white/35 p-3.5">
                <div className="flex items-center gap-3">
                  <div className="skeleton h-10 w-10 rounded-xl" />
                  <div className="flex-1 space-y-1.5">
                    <div className="skeleton h-3 w-24" />
                    <div className="skeleton h-2.5 w-32" />
                  </div>
                </div>
                <div className="skeleton mt-3 h-6 w-full rounded-lg" />
              </div>
            ))}
          </div>
        ) : java && java.runtimes.length > 0 ? (
          <div className="grid gap-2.5 lg:grid-cols-2">
            {java.runtimes.map((runtime) => (
              <RuntimeCard
                key={runtime.path}
                runtime={runtime}
                recommended={runtime.major >= RECOMMENDED_JAVA_MAJOR && runtime.major === highestMajor}
              />
            ))}
          </div>
        ) : (
          <div className="flex flex-col items-center justify-center gap-2 rounded-2xl border border-dashed border-blossom-200/80 bg-white/30 px-6 py-8 text-center">
            <span className="flex h-11 w-11 items-center justify-center rounded-2xl border border-blossom-200/70 bg-blossom-100/70 text-blossom-700">
              <Coffee size={20} />
            </span>
            <p className="text-[12.5px] font-semibold text-ink-800">{t('settings.java.empty')}</p>
            <div className="mt-1.5 flex flex-wrap justify-center gap-2">
              <Button
                variant="primary"
                size="sm"
                loading={scanning}
                leftIcon={<RefreshCw size={12} />}
                onClick={() => void scanJava(true)}
              >
                {t('settings.java.scan')}
              </Button>
              <Button
                variant="secondary"
                size="sm"
                leftIcon={<FolderSearch size={12} />}
                onClick={() => void chooseJava()}
              >
                {t('settings.java.choose')}
              </Button>
            </div>
          </div>
        )}

      </SettingsCard>

      <SettingsCard
        icon={FolderOpen}
        title={t('settings.paths.title')}
        className="mt-5"
      >
        <div>
          {directories.map((directory) => {
            const Icon = directory.icon

            return (
              <div
                key={directory.kind}
                className="flex items-center gap-3 border-t border-ink-200/40 py-2.5 first:border-t-0 first:pt-0"
              >
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-white/80 bg-white/50 text-ink-500">
                  <Icon size={14} />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-[10px] font-medium text-ink-500">{directory.label}</p>
                  <p
                    className="truncate font-mono text-[10px] text-ink-400"
                    title={directory.path}
                  >
                    {directory.path}
                  </p>
                </div>
                <Button
                  variant="ghost"
                  size="sm"
                  className="h-7 shrink-0 px-2 text-[10px] text-ink-500"
                  rightIcon={<ExternalLink size={11} />}
                  onClick={() => void openDirectory(directory.kind)}
                  aria-label={`${t('a11y.openDirectory')}: ${directory.label}`}
                >
                  {t('settings.paths.open')}
                </Button>
              </div>
            )
          })}
        </div>
      </SettingsCard>
    </div>
  )
}
