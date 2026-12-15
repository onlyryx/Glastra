import { useEffect, useMemo, useState } from 'react'
import {
  Copy,
  Pencil,
  Plus,
  RefreshCw,
  Server,
  Signal,
  Trash2,
  Users
} from 'lucide-react'
import type { ServerEntry, ServerStatus } from '@shared/models'
import { useI18n } from '../i18n/I18nProvider'
import { useAppStore } from '../store/useAppStore'
import { api } from '../lib/api'
import { PageHeader } from '../components/layout/PageHeader'
import { Badge } from '../components/ui/Badge'
import { Button } from '../components/ui/Button'
import { Modal } from '../components/ui/Modal'
import { formatDate } from '../lib/format'
import { cn } from '../lib/cn'

type PingState = ServerStatus | 'loading'

const HISTORY_LIMIT = 24

function offlineStatus(error: string | null): ServerStatus {
  return {
    online: false,
    latencyMs: null,
    version: null,
    protocol: null,
    playersOnline: null,
    playersMax: null,
    playersSample: [],
    motd: null,
    favicon: null,
    pingedAt: Date.now(),
    error
  }
}

function addressOf(server: ServerEntry): string {
  return server.port === 25565 ? server.host : `${server.host}:${server.port}`
}

/** Compact latency sparkline; renders nothing until there are two samples. */
function LatencySparkline({
  samples,
  width = 74,
  height = 20
}: {
  samples: number[]
  width?: number
  height?: number
}): React.JSX.Element | null {
  if (samples.length < 2) return null
  const max = Math.max(...samples, 1)
  const step = width / (samples.length - 1)
  const points = samples
    .map((sample, index) => {
      const x = index * step
      const y = height - (Math.min(sample, max) / max) * (height - 3) - 1.5
      return `${x.toFixed(1)},${y.toFixed(1)}`
    })
    .join(' ')

  return (
    <svg width={width} height={height} aria-hidden="true" className="shrink-0">
      <polyline
        points={points}
        fill="none"
        stroke="currentColor"
        strokeWidth={1.4}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}

export function ServersPage(): React.JSX.Element {
  const { t, language } = useI18n()
  const servers = useAppStore((state) => state.servers)
  const instances = useAppStore((state) => state.instances)
  const selectedVersionId = useAppStore((state) => state.selectedVersionId)
  const saveServer = useAppStore((state) => state.saveServer)
  const removeServer = useAppStore((state) => state.removeServer)
  const pingServer = useAppStore((state) => state.pingServer)
  const launchServer = useAppStore((state) => state.launchServer)

  const [statuses, setStatuses] = useState<Record<string, PingState>>({})
  const [history, setHistory] = useState<Record<string, number[]>>({})
  const [detailTarget, setDetailTarget] = useState<ServerEntry | null>(null)
  const [copiedId, setCopiedId] = useState<string | null>(null)
  const [refreshing, setRefreshing] = useState(false)
  const [editorOpen, setEditorOpen] = useState(false)
  const [editing, setEditing] = useState<ServerEntry | null>(null)
  const [name, setName] = useState('')
  const [address, setAddress] = useState('')
  const [saving, setSaving] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<ServerEntry | null>(null)

  const list = servers?.servers ?? []
  const activeInstance = useMemo(
    () =>
      instances?.instances.find((instance) => instance.id === instances.activeInstanceId) ?? null,
    [instances]
  )

  const refreshAll = async (targets: ServerEntry[]): Promise<void> => {
    if (targets.length === 0) return
    setRefreshing(true)
    setStatuses((current) => {
      const next = { ...current }
      for (const server of targets) next[server.id] = 'loading'
      return next
    })

    await Promise.all(
      targets.map(async (server) => {
        const status = await pingServer(server.id)
        const resolved = status ?? offlineStatus('Ping failed')
        setStatuses((current) => ({ ...current, [server.id]: resolved }))
        if (resolved.online && resolved.latencyMs !== null) {
          setHistory((current) => ({
            ...current,
            [server.id]: [...(current[server.id] ?? []), resolved.latencyMs!].slice(-HISTORY_LIMIT)
          }))
        }
      })
    )
    setRefreshing(false)
  }

  const copyAddress = async (server: ServerEntry): Promise<void> => {
    await api.clipboard.writeText(addressOf(server))
    setCopiedId(server.id)
    window.setTimeout(() => setCopiedId(null), 1600)
  }

  useEffect(() => {
    if (list.length > 0) void refreshAll(list)
    // Ping once when the persisted list changes; refresh button handles manual updates.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [servers])

  // Seed the sparkline from persisted latency samples so it survives restarts.
  useEffect(() => {
    let cancelled = false
    void api.servers
      .metrics()
      .then((metrics) => {
        if (cancelled) return
        setHistory((current) => {
          const next = { ...current }
          for (const [id, samples] of Object.entries(metrics)) {
            if ((next[id]?.length ?? 0) > 0) continue
            next[id] = samples.slice(-HISTORY_LIMIT)
          }
          return next
        })
      })
      .catch(() => undefined)
    return () => {
      cancelled = true
    }
  }, [])

  const openCreate = (): void => {
    setEditing(null)
    setName('')
    setAddress('')
    setFormError(null)
    setEditorOpen(true)
  }

  const openEdit = (server: ServerEntry): void => {
    setEditing(server)
    setName(server.name)
    setAddress(addressOf(server))
    setFormError(null)
    setEditorOpen(true)
  }

  const submit = async (): Promise<void> => {
    if (!name.trim()) {
      setFormError(t('servers.nameRequired'))
      return
    }
    if (!address.trim()) {
      setFormError(t('servers.addressRequired'))
      return
    }

    setSaving(true)
    const saved = await saveServer({
      ...(editing ? { id: editing.id } : {}),
      name: name.trim(),
      address: address.trim()
    })
    setSaving(false)

    if (!saved) {
      setFormError(t('toast.serverError'))
      return
    }

    setEditorOpen(false)
  }

  const canJoin = Boolean(activeInstance ?? selectedVersionId)

  return (
    <div>
      <PageHeader
        title={t('servers.title')}
        actions={
          <>
            {list.length > 0 && (
              <Badge variant="neutral">{t('servers.count', { count: list.length })}</Badge>
            )}
            <Button
              variant="secondary"
              leftIcon={<RefreshCw size={14} className={cn(refreshing && 'animate-spin')} />}
              disabled={list.length === 0 || refreshing}
              onClick={() => void refreshAll(list)}
            >
              {t('servers.refresh')}
            </Button>
            <Button variant="primary" leftIcon={<Plus size={15} />} onClick={openCreate}>
              {t('servers.add')}
            </Button>
          </>
        }
      />

      {list.length === 0 ? (
        <section className="glass-panel flex min-h-[360px] flex-col items-center justify-center rounded-[32px] px-8 py-16 text-center">
          <span className="flex h-16 w-16 items-center justify-center rounded-3xl border border-white/90 bg-blossom-100/70 text-blossom-700 shadow-sm">
            <Server size={28} />
          </span>
          <h2 className="mt-5 font-display text-[30px] font-semibold tracking-[-0.035em] text-ink-900">
            {t('servers.empty')}
          </h2>
          <p className="mt-3 max-w-sm text-[12.5px] leading-relaxed text-ink-400">
            {t('servers.emptyHint')}
          </p>
          <Button variant="primary" className="mt-6" leftIcon={<Plus size={16} />} onClick={openCreate}>
            {t('servers.add')}
          </Button>
        </section>
      ) : (
        <div className="grid gap-4 xl:grid-cols-2">
          {list.map((server) => {
            const status = statuses[server.id]
            const statusValue = status !== undefined && status !== 'loading' ? status : null
            const loading = statusValue === null

            return (
              <div key={server.id} className="glass-panel card-hover flex flex-col rounded-[26px] p-5">
                <div className="flex items-start gap-3.5">
                  <span className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-2xl border border-white/85 bg-white/60">
                    {statusValue?.favicon ? (
                      <img
                        src={statusValue.favicon}
                        alt=""
                        className="h-full w-full object-cover [image-rendering:pixelated]"
                      />
                    ) : (
                      <Server size={20} className="text-blossom-700" />
                    )}
                  </span>

                  <button
                    type="button"
                    onClick={() => setDetailTarget(server)}
                    className="min-w-0 flex-1 text-left"
                    aria-label={`${t('servers.details')} ${server.name}`}
                  >
                    <div className="flex items-center gap-2">
                      <p className="truncate text-[16.5px] font-semibold tracking-[-0.02em] text-ink-900">
                        {server.name}
                      </p>
                      <span
                        className={cn(
                          'h-1.5 w-1.5 shrink-0 rounded-full',
                          loading
                            ? 'animate-pulse bg-ink-300'
                            : statusValue?.online
                              ? 'bg-moss-500'
                              : 'bg-[#c97484]'
                        )}
                      />
                    </div>
                    <p className="mt-1 truncate font-mono text-[10.5px] text-ink-400">
                      {addressOf(server)}
                    </p>
                  </button>

                  <div className="flex shrink-0 items-center gap-1">
                    <button
                      type="button"
                      onClick={() => openEdit(server)}
                      aria-label={`${t('servers.edit')} ${server.name}`}
                      title={t('servers.edit')}
                      className="flex h-9 w-9 items-center justify-center rounded-xl text-ink-300 transition-colors hover:bg-white/70 hover:text-ink-600"
                    >
                      <Pencil size={14} />
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleteTarget(server)}
                      aria-label={`${t('servers.delete')} ${server.name}`}
                      title={t('servers.delete')}
                      className="flex h-9 w-9 items-center justify-center rounded-xl text-ink-300 transition-colors danger-hover"
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                </div>

                <div className="mt-4 min-h-[52px]">
                  {loading ? (
                    <p className="text-[11px] text-ink-300">{t('servers.checking')}</p>
                  ) : statusValue?.online ? (
                    <>
                      {statusValue.motd && (
                        <p className="line-clamp-2 text-[11.5px] leading-relaxed text-ink-500">
                          {statusValue.motd}
                        </p>
                      )}
                      <div className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[10.5px] text-ink-400">
                        <span className="inline-flex items-center gap-1">
                          <Users size={11} />
                          {t('servers.players', {
                            online: statusValue.playersOnline ?? 0,
                            max: statusValue.playersMax ?? 0
                          })}
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <Signal size={11} />
                          {t('servers.latency', { ms: statusValue.latencyMs ?? 0 })}
                        </span>
                        {statusValue.version && <span>{statusValue.version}</span>}
                        <LatencySparkline
                          samples={history[server.id] ?? []}
                          width={72}
                          height={18}
                        />
                      </div>
                    </>
                  ) : (
                    <p
                      className="text-[11px] danger-text"
                      title={statusValue?.error ?? undefined}
                    >
                      {t('servers.offline')}
                    </p>
                  )}
                </div>

                <div className="mt-4 flex items-center justify-between gap-2 border-t border-ink-200/40 pt-4">
                  <span className="text-[10px] text-ink-300">
                    {server.lastPlayedAt
                      ? t('servers.lastPlayed', {
                          time: formatDate(
                            new Date(server.lastPlayedAt).toISOString(),
                            language
                          )
                        })
                      : t('servers.neverPlayed')}
                  </span>
                  <Button
                    variant="primary"
                    leftIcon={<Signal size={14} />}
                    disabled={!canJoin}
                    onClick={() => launchServer(server)}
                  >
                    {t('servers.join')}
                  </Button>
                </div>
              </div>
            )
          })}
        </div>
      )}

      <Modal
        open={detailTarget !== null}
        onClose={() => setDetailTarget(null)}
        title={detailTarget?.name ?? t('servers.details')}
        description={detailTarget ? addressOf(detailTarget) : undefined}
        icon={<Server size={18} />}
        width="md"
        footer={
          <>
            <Button
              variant="ghost"
              leftIcon={<Copy size={12} />}
              onClick={() => {
                if (detailTarget) void copyAddress(detailTarget)
              }}
            >
              {copiedId === detailTarget?.id ? t('servers.copied') : t('servers.copyAddress')}
            </Button>
            <Button variant="secondary" onClick={() => setDetailTarget(null)}>
              {t('launch.close')}
            </Button>
            <Button
              variant="primary"
              leftIcon={<Signal size={12} />}
              disabled={!canJoin || !detailTarget}
              onClick={() => {
                if (detailTarget) launchServer(detailTarget)
                setDetailTarget(null)
              }}
            >
              {t('servers.join')}
            </Button>
          </>
        }
      >
        {detailTarget &&
          (() => {
            const state = statuses[detailTarget.id]
            const status = state !== undefined && state !== 'loading' ? state : null
            const loading = status === null
            const samples = history[detailTarget.id] ?? []

            return (
              <div className="space-y-2.5">
                <div className="flex items-center gap-3 rounded-2xl border border-white/80 bg-white/40 p-3.5">
                  <span className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-white/85 bg-white/60">
                    {status?.favicon ? (
                      <img
                        src={status.favicon}
                        alt=""
                        className="h-full w-full object-cover [image-rendering:pixelated]"
                      />
                    ) : (
                      <Server size={20} className="text-blossom-700" />
                    )}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="flex items-center gap-1.5 text-[13px] font-semibold text-ink-800">
                      <span
                        className={cn(
                          'h-1.5 w-1.5 rounded-full',
                          loading
                            ? 'animate-pulse bg-ink-300'
                            : status?.online
                              ? 'bg-moss-500'
                              : 'bg-[#c97484]'
                        )}
                      />
                      {loading
                        ? t('servers.checking')
                        : status?.online
                          ? t('servers.online')
                          : t('servers.offline')}
                    </p>
                    <p className="mt-0.5 text-[10.5px] text-ink-400">
                      {loading
                        ? t('servers.checking')
                        : status?.online
                          ? t('servers.latency', { ms: status.latencyMs ?? 0 })
                          : (status?.error ?? t('servers.offline'))}
                      {status?.online && status.pingedAt
                        ? ` · ${formatDate(new Date(status.pingedAt).toISOString(), language)}`
                        : ''}
                    </p>
                    {samples.length > 1 && (
                      <div className="mt-1 flex items-center gap-1.5 text-moss-600">
                        <LatencySparkline samples={samples} width={120} height={22} />
                        <span className="text-[10px] text-ink-400">
                          {Math.min(...samples)}–{Math.max(...samples)} ms
                        </span>
                      </div>
                    )}
                  </div>
                </div>

                <div className="rounded-2xl border border-white/80 bg-white/40 px-4">
                  <div className="setting-row border-t-0 py-3">
                    <span className="text-ink-400">{t('servers.version')}</span>
                    <span className="font-medium text-ink-700">
                      {status?.version ?? '—'}
                      {status?.protocol !== null && status?.protocol !== undefined
                        ? ` · ${t('servers.protocol', { protocol: status.protocol })}`
                        : ''}
                    </span>
                  </div>
                  <div className="setting-row py-3">
                    <span className="text-ink-400">{t('servers.playersLabel')}</span>
                    <span className="font-medium text-ink-700">
                      {status?.playersOnline ?? 0} / {status?.playersMax ?? 0}
                    </span>
                  </div>
                  <div className="setting-row py-3">
                    <span className="text-ink-400">{t('servers.address')}</span>
                    <span className="font-mono text-[10.5px] font-medium text-ink-700">
                      {addressOf(detailTarget)}
                    </span>
                  </div>
                </div>

                {status?.motd && (
                  <div className="rounded-2xl border border-white/80 bg-white/40 p-3.5">
                    <p className="text-[10.5px] uppercase tracking-[0.12em] text-ink-400">
                      {t('servers.motd')}
                    </p>
                    <p className="mt-1.5 whitespace-pre-line text-[12px] leading-relaxed text-ink-600">
                      {status.motd}
                    </p>
                  </div>
                )}

                {status && status.playersSample.length > 0 && (
                  <div className="rounded-2xl border border-white/80 bg-white/40 p-3.5">
                    <p className="text-[10.5px] uppercase tracking-[0.12em] text-ink-400">
                      {t('servers.onlinePlayers', { count: status.playersSample.length })}
                    </p>
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {status.playersSample.map((player) => (
                        <span
                          key={`${player.name}:${player.id ?? ''}`}
                          className="rounded-full border border-white/80 bg-white/60 px-2.5 py-0.5 text-[10.5px] text-ink-600"
                        >
                          {player.name}
                        </span>
                      ))}
                    </div>
                    <p className="mt-2 text-[10px] text-ink-300">{t('servers.sampleHint')}</p>
                  </div>
                )}

                {status && !status.online && status.error && (
                  <p className="danger-surface danger-border danger-text rounded-xl border px-3.5 py-2.5 text-[11px]">
                    {status.error}
                  </p>
                )}
              </div>
            )
          })()}
      </Modal>

      <Modal
        open={editorOpen}
        onClose={() => setEditorOpen(false)}
        title={editing ? t('servers.edit') : t('servers.add')}
        icon={<Server size={18} />}
        footer={
          <>
            <Button variant="ghost" onClick={() => setEditorOpen(false)}>
              {t('launch.cancel')}
            </Button>
            <Button variant="primary" loading={saving} onClick={() => void submit()}>
              {t('servers.save')}
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          <div>
            <label htmlFor="server-name" className="text-[11px] font-medium text-ink-700">
              {t('servers.name')}
            </label>
            <input
              id="server-name"
              value={name}
              onChange={(event) => {
                setName(event.target.value)
                setFormError(null)
              }}
              onKeyDown={(event) => {
                if (event.key === 'Enter') void submit()
              }}
              maxLength={32}
              autoComplete="off"
              className="mt-1.5 h-10 w-full rounded-xl border border-white/85 bg-white/65 px-3 text-[13px] text-ink-900 outline-none transition-all placeholder:text-ink-300 focus:border-blossom-300/80 focus:bg-white/90 focus:ring-2 focus:ring-blossom-300/30"
            />
          </div>
          <div>
            <label htmlFor="server-address" className="text-[11px] font-medium text-ink-700">
              {t('servers.address')}
            </label>
            <input
              id="server-address"
              value={address}
              onChange={(event) => {
                setAddress(event.target.value)
                setFormError(null)
              }}
              onKeyDown={(event) => {
                if (event.key === 'Enter') void submit()
              }}
              maxLength={255}
              autoComplete="off"
              placeholder={t('servers.addressPlaceholder')}
              className="mt-1.5 h-10 w-full rounded-xl border border-white/85 bg-white/65 px-3 font-mono text-[12px] text-ink-900 outline-none transition-all placeholder:text-ink-300 focus:border-blossom-300/80 focus:bg-white/90 focus:ring-2 focus:ring-blossom-300/30"
            />
            {formError && <p className="mt-1.5 text-[9.5px] danger-text">{formError}</p>}
          </div>
        </div>
      </Modal>

      <Modal
        open={deleteTarget !== null}
        onClose={() => setDeleteTarget(null)}
        title={t('servers.deleteTitle')}
        description={t('servers.deleteDesc')}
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
                if (deleteTarget) void removeServer(deleteTarget.id)
                setDeleteTarget(null)
              }}
            >
              {t('servers.delete')}
            </Button>
          </>
        }
      >
        <p className="text-[12px] font-medium text-ink-700">{deleteTarget?.name}</p>
      </Modal>
    </div>
  )
}
