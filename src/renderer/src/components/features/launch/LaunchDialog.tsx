import { useState } from 'react'
import {
  AlertTriangle,
  CheckCircle2,
  Coffee,
  ExternalLink,
  Gamepad2,
  Loader2,
  MemoryStick,
  MonitorCog,
  Play,
  Server,
  Square,
  UserRound
} from 'lucide-react'
import { useI18n } from '../../../i18n/I18nProvider'
import type { MessageKey } from '../../../i18n/messages'
import { useAppStore } from '../../../store/useAppStore'
import { Modal } from '../../ui/Modal'
import { Button } from '../../ui/Button'
import { Badge } from '../../ui/Badge'
import { VersionTypeBadge } from '../versions/VersionTypeBadge'

const BUSY_PHASES = new Set(['checking', 'downloading', 'java', 'launching'])

function InfoRow({
  icon: Icon,
  label,
  value,
  badge,
  badgeVariant = 'neutral',
  action
}: {
  icon: typeof Coffee
  label: string
  value: string
  badge?: string
  badgeVariant?: 'pink' | 'moss' | 'wood' | 'neutral' | 'outline'
  action?: React.ReactNode
}): React.JSX.Element {
  return (
    <div className="flex items-center gap-3 border-t border-ink-200/40 py-2.5 first:border-t-0">
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-white/85 bg-white/55 text-ink-500">
        <Icon size={15} />
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-[11px] font-medium uppercase tracking-[0.1em] text-ink-400">{label}</p>
        <p className="mt-0.5 truncate text-[11.5px] font-medium text-ink-700">{value}</p>
      </div>
      {badge && <Badge variant={badgeVariant}>{badge}</Badge>}
      {action}
    </div>
  )
}

function LogPanel({ logs }: { logs: string[] }): React.JSX.Element | null {
  const { t } = useI18n()
  const openDirectory = useAppStore((state) => state.openDirectory)

  if (logs.length === 0) return null

  return (
    <div className="mt-4 overflow-hidden rounded-xl border border-white/80 bg-[#2f292c]/95">
      <div className="flex items-center justify-between border-b border-white/10 px-3 py-2">
        <span className="font-pixel text-[7.5px] tracking-[0.15em] text-white/50">
          {t('launch.logs')}
        </span>
        <button
          type="button"
          onClick={() => void openDirectory('logs')}
          className="flex items-center gap-1 text-[10px] text-white/45 transition-colors hover:text-white/80"
        >
          {t('launch.openLogs')}
          <ExternalLink size={9} />
        </button>
      </div>
      <pre className="scroll-area max-h-[122px] overflow-y-auto whitespace-pre-wrap break-all px-3 py-2 font-mono text-[8.5px] leading-[1.6] text-white/65">
        {logs.slice(-80).join('\n')}
      </pre>
    </div>
  )
}

export function LaunchDialog(): React.JSX.Element {
  const { t } = useI18n()
  const open = useAppStore((state) => state.launchDialogOpen)
  const onClose = useAppStore((state) => state.closeLaunchDialog)
  const launchTarget = useAppStore((state) => state.launchTarget)
  const game = useAppStore((state) => state.game)
  const accounts = useAppStore((state) => state.accounts)
  const java = useAppStore((state) => state.java)
  const javaStatus = useAppStore((state) => state.javaStatus)
  const manifest = useAppStore((state) => state.manifest)
  const settings = useAppStore((state) => state.settings)
  const instances = useAppStore((state) => state.instances)
  const selectedVersionId = useAppStore((state) => state.selectedVersionId)
  const launchGame = useAppStore((state) => state.launchGame)
  const stopGame = useAppStore((state) => state.stopGame)
  const setAccountDialogOpen = useAppStore((state) => state.setAccountDialogOpen)

  const [starting, setStarting] = useState(false)
  const versionId = launchTarget?.versionId ?? selectedVersionId
  const version =
    manifest?.versions.find((candidate) => candidate.id === versionId) ??
    (launchTarget ? null : manifest?.versions[0]) ??
    null
  const profile = accounts?.activeProfile ?? null
  // Plain-version launches reuse an existing per-version quick instance. It may
  // have its own launch overrides, so resolve it for the effective-value rows
  // even before the launch target carries an explicit instanceId.
  const targetInstance = launchTarget?.instanceId
    ? (instances?.instances.find((instance) => instance.id === launchTarget.instanceId) ?? null)
    : (instances?.instances.find(
        (instance) =>
          instance.quick === true &&
          instance.versionId === versionId &&
          instance.loader === 'vanilla' &&
          instance.loaderVersion === null
      ) ?? null)
  const instanceRuntime = targetInstance?.launch?.javaPath
    ? (java?.runtimes.find((candidate) => candidate.path === targetInstance.launch?.javaPath) ?? null)
    : null
  const runtime = instanceRuntime ?? java?.runtimes[0] ?? null
  const effectiveMemoryMb = targetInstance?.launch?.memoryMb ?? settings?.memoryMb ?? null
  const effectiveWidth =
    targetInstance?.launch?.windowWidth ?? settings?.windowWidth ?? 1280
  const effectiveHeight =
    targetInstance?.launch?.windowHeight ?? settings?.windowHeight ?? 800
  const busy = BUSY_PHASES.has(game.phase)
  const running = game.phase === 'running'
  const errored = game.phase === 'error'
  const exited = game.phase === 'exited'

  const start = async (): Promise<void> => {
    if (!version || !profile) return
    setStarting(true)
    await launchGame(version.id, launchTarget?.instanceId, launchTarget?.serverId)
    setStarting(false)
  }

  const footer = busy ? (
    <>
      <Button variant="ghost" onClick={onClose}>
        {t('launch.close')}
      </Button>
      <Button
        variant="subtle"
        leftIcon={<Square size={13} />}
        onClick={() => void stopGame()}
      >
        {t('launch.stop')}
      </Button>
    </>
  ) : running ? (
    <>
      <Button variant="ghost" onClick={onClose}>
        {t('launch.close')}
      </Button>
      <Button variant="secondary" leftIcon={<Square size={13} />} onClick={() => void stopGame()}>
        {t('launch.stop')}
      </Button>
    </>
  ) : (
    <>
      <Button variant="ghost" onClick={onClose}>
        {t('launch.cancel')}
      </Button>
      <Button
        variant="primary"
        disabled={!profile || !version}
        loading={starting}
        leftIcon={<Play size={14} fill="currentColor" strokeWidth={1.6} />}
        onClick={() => void start()}
      >
        {errored || exited ? t('launch.retry') : t('launch.start')}
      </Button>
    </>
  )

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={
        running
          ? t('launch.running')
          : errored
            ? t('launch.error')
            : exited
              ? t('launch.exited')
              : busy
                ? t('launch.progress', { percent: game.percent })
                : t('launch.title')
      }
      description={
        running
          ? t('launch.runningHint')
          : exited
            ? t('launch.exitedHint', { code: game.exitCode ?? '—' })
            : busy
              ? game.detail || t('launch.preparing')
              : (launchTarget?.serverName ?? launchTarget?.instanceName)
      }
      icon={
        running ? (
          <Gamepad2 size={18} />
        ) : errored ? (
          <AlertTriangle size={18} />
        ) : exited ? (
          <CheckCircle2 size={18} />
        ) : (
          <Play size={18} />
        )
      }
      width="lg"
      footer={footer}
    >
      {busy ? (
        <div>
          <div className="flex items-center gap-3 rounded-2xl border border-white/80 bg-white/45 p-3.5">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-blossom-200/70 bg-blossom-100/70 text-blossom-700">
              <Loader2 size={18} className="animate-spin" />
            </span>
            <div className="min-w-0 flex-1">
              <div className="flex items-center justify-between gap-3">
                <p className="text-[12px] font-semibold text-ink-800">
                  {game.phase === 'downloading'
                    ? t('launch.downloading')
                    : game.phase === 'java'
                      ? t('launch.javaStage')
                      : game.phase === 'launching'
                        ? t('launch.starting')
                        : t('launch.preparing')}
                </p>
                <span className="font-pixel text-[10px] text-blossom-700">{game.percent}%</span>
              </div>
              <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-blossom-200/50">
                <div
                  className="h-full rounded-full bg-[linear-gradient(90deg,#f4b6c9,#bf527a)] transition-[width] duration-500 ease-out"
                  style={{ width: `${Math.max(3, Math.min(100, game.percent))}%` }}
                />
              </div>
              {game.detail && (
                <p className="mt-1.5 truncate text-[10.5px] text-ink-400">{game.detail}</p>
              )}
            </div>
          </div>

          <LogPanel logs={game.logs} />
        </div>
      ) : running ? (
        <div>
          <div className="flex items-center gap-3 rounded-2xl border border-moss-200/80 bg-moss-100/55 p-4">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border border-moss-200/80 bg-white/60 text-moss-700">
              <Gamepad2 size={20} />
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-[13px] font-semibold text-ink-800">{t('launch.running')}</p>
              <p className="mt-0.5 text-[11.5px] text-ink-500">
                {game.versionId ?? version?.id} · {profile?.name ?? '—'}
              </p>
            </div>
            <Badge variant="moss">{t('launch.ready')}</Badge>
          </div>
          <LogPanel logs={game.logs} />
        </div>
      ) : (
        <div>
          {errored && (
            <div className="mb-3 rounded-xl border danger-border danger-surface px-3.5 py-3">
              <p className="text-[11.5px] font-medium danger-text">
                {game.error ?? t('launch.error')}
              </p>
              {game.diagnosis && (
                <div className="mt-2 rounded-lg border border-white/60 bg-white/55 px-2.5 py-2">
                  <p className="text-[11.5px] font-semibold text-ink-800">
                    {t(`diagnosis.${game.diagnosis.code}.title` as MessageKey)}
                  </p>
                  <p className="mt-0.5 text-[10.5px] leading-relaxed text-ink-500">
                    {t(`diagnosis.${game.diagnosis.code}.hint` as MessageKey)}
                  </p>
                  {game.diagnosis.detail && (
                    <p className="mt-1 truncate font-mono text-[10px] text-ink-400">
                      {game.diagnosis.detail}
                    </p>
                  )}
                </div>
              )}
            </div>
          )}

          <div className="rounded-2xl border border-white/80 bg-white/45 px-4">
            <InfoRow
              icon={Gamepad2}
              label={t('launch.version')}
              value={version?.id ?? t('common.loading')}
              action={
                version ? (
                  <div className="flex items-center gap-1.5">
                    <VersionTypeBadge type={version.type} />
                    {launchTarget?.instanceName && (
                      <Badge variant="moss">{launchTarget.instanceName}</Badge>
                    )}
                  </div>
                ) : undefined
              }
            />
            <InfoRow
              icon={MemoryStick}
              label={t('instance.memory')}
              value={
                effectiveMemoryMb
                  ? `${Math.round((effectiveMemoryMb / 1024) * 10) / 10} GB`
                  : t('launch.autoMemory')
              }
              badge={targetInstance?.launch?.memoryMb ? t('instance.launchOverride') : undefined}
            />
            <InfoRow
              icon={MonitorCog}
              label={t('instance.resolution')}
              value={`${effectiveWidth} × ${effectiveHeight}`}
              badge={
                targetInstance?.launch?.windowWidth ? t('instance.launchOverride') : undefined
              }
            />
            <InfoRow
              icon={UserRound}
              label={t('launch.account')}
              value={
                profile
                  ? profile.name
                  : accounts === null
                    ? t('account.loading')
                    : t('launch.accountMissing')
              }
              badge={
                profile
                  ? profile.type === 'microsoft'
                    ? t('account.microsoftBadge')
                    : t('account.offlineBadge')
                  : undefined
              }
              badgeVariant={profile?.type === 'microsoft' ? 'moss' : 'pink'}
              action={
                !profile ? (
                  <Button
                    variant="subtle"
                    size="sm"
                    className="h-7 px-2 text-[11px]"
                    onClick={() => setAccountDialogOpen(true)}
                  >
                    {t('launch.createProfile')}
                  </Button>
                ) : undefined
              }
            />
            {launchTarget?.serverName && (
              <InfoRow
                icon={Server}
                label={t('launch.server')}
                value={launchTarget.serverName}
                badge={launchTarget.serverAddress}
                badgeVariant="moss"
              />
            )}
            <InfoRow
              icon={Coffee}
              label={t('launch.java')}
              value={
                runtime
                  ? runtime.version
                  : javaStatus === 'loading'
                    ? t('common.loading')
                    : t('launch.autoJava')
              }
              badge={runtime ? t('launch.ready') : undefined}
              badgeVariant="moss"
            />
          </div>

          {!launchTarget?.instanceId && version && (
            <p className="mt-3 rounded-xl border border-blossom-200/70 bg-blossom-50/60 px-3.5 py-2.5 text-[10.5px] leading-relaxed text-blossom-700">
              {t('launch.quickInstanceHint')}
            </p>
          )}

          {(errored || exited) && <LogPanel logs={game.logs} />}
        </div>
      )}
    </Modal>
  )
}
