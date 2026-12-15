import { useEffect, useState } from 'react'
import {
  Eraser,
  FolderOpen,
  HardDrive,
  History,
  Package,
  ScrollText
} from 'lucide-react'
import {
  INSTANCE_USAGE_CATEGORIES,
  type CleanupKind,
  type CleanupPreview,
  type GameInstance,
  type InstanceUsageEntry
} from '@shared/models'
import { useI18n } from '../../../i18n/I18nProvider'
import { api } from '../../../lib/api'
import { formatBytes } from '../../../lib/format'
import { Button } from '../../ui/Button'
import { Modal } from '../../ui/Modal'

const CATEGORY_COLORS: Record<(typeof INSTANCE_USAGE_CATEGORIES)[number], string> = {
  mods: 'bg-blossom-500',
  saves: 'bg-moss-500',
  resourcepacks: 'bg-wood-500',
  shaderpacks: 'bg-blossom-700',
  config: 'bg-ink-500',
  logs: 'bg-moss-700',
  other: 'bg-ink-300'
}

const CATEGORY_KEYS: Record<(typeof INSTANCE_USAGE_CATEGORIES)[number], string> = {
  mods: 'storage.category.mods',
  saves: 'storage.category.saves',
  resourcepacks: 'storage.category.resourcepacks',
  shaderpacks: 'storage.category.shaderpacks',
  config: 'storage.category.config',
  logs: 'storage.category.logs',
  other: 'storage.category.other'
}

const CLEANUP_ROWS: Array<{ kind: CleanupKind; icon: typeof Eraser; labelKey: string; hintKey: string }> = [
  { kind: 'logs', icon: ScrollText, labelKey: 'storage.cleanup.logs', hintKey: 'storage.cleanup.logsHint' },
  { kind: 'backups', icon: History, labelKey: 'storage.cleanup.backups', hintKey: 'storage.cleanup.backupsHint' },
  { kind: 'disabled-packs', icon: Package, labelKey: 'storage.cleanup.packs', hintKey: 'storage.cleanup.packsHint' }
]

/** Per-instance storage breakdown and safe cleanup actions. */
export function InstanceStorageDialog({
  instance,
  usage,
  onClose,
  onCleaned
}: {
  instance: GameInstance | null
  usage: InstanceUsageEntry | null
  onClose: () => void
  onCleaned?: () => void
}): React.JSX.Element {
  const { t } = useI18n()
  const [preview, setPreview] = useState<CleanupPreview | null>(null)
  const [confirming, setConfirming] = useState<CleanupKind | null>(null)
  const [busy, setBusy] = useState<CleanupKind | null>(null)
  const [feedback, setFeedback] = useState<string | null>(null)

  const instanceId = instance?.id ?? null

  const loadPreview = async (): Promise<void> => {
    if (!instanceId) return
    try {
      setPreview(await api.instances.cleanupPreview(instanceId))
    } catch {
      setPreview(null)
    }
  }

  useEffect(() => {
    setPreview(null)
    setConfirming(null)
    setFeedback(null)
    void loadPreview()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [instanceId])

  const runCleanup = async (kind: CleanupKind): Promise<void> => {
    if (!instanceId) return
    setBusy(kind)
    try {
      const result = await api.instances.cleanupRun({ id: instanceId, kinds: [kind] })
      setFeedback(
        t('storage.cleanup.done', {
          files: result.removedFiles,
          size: formatBytes(result.freedBytes)
        })
      )
      setConfirming(null)
      await loadPreview()
      onCleaned?.()
    } catch (error) {
      setFeedback(error instanceof Error ? error.message : t('storage.cleanup.failed'))
    } finally {
      setBusy(null)
    }
  }

  const categories = INSTANCE_USAGE_CATEGORIES.map((category) => ({
    category,
    bytes: usage?.categories[category] ?? 0
  }))
    .filter((entry) => entry.bytes > 0)
    .sort((left, right) => right.bytes - left.bytes)

  const total = usage?.totalBytes ?? 0

  return (
    <Modal
      open={instance !== null}
      onClose={onClose}
      title={t('storage.title')}
      description={instance?.name}
      icon={<HardDrive size={18} />}
      width="md"
      footer={
        <>
          <Button
            variant="ghost"
            leftIcon={<FolderOpen size={12} />}
            onClick={() => {
              if (instance) void api.instances.openDirectory(instance.id)
            }}
          >
            {t('storage.openFolder')}
          </Button>
          <Button variant="secondary" onClick={onClose}>
            {t('launch.close')}
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        <div className="rounded-2xl border border-white/80 bg-white/40 px-4 py-3">
          <p className="text-[10.5px] uppercase tracking-[0.12em] text-ink-400">
            {t('storage.total')}
          </p>
          <p className="mt-1 font-display text-[24px] font-semibold tracking-[-0.02em] text-ink-900">
            {formatBytes(total)}
          </p>
        </div>

        {categories.length === 0 ? (
          <p className="py-3 text-center text-[11.5px] text-ink-400">{t('storage.empty')}</p>
        ) : (
          <div className="space-y-2">
            {categories.map(({ category, bytes }) => {
              const share = total > 0 ? (bytes / total) * 100 : 0
              return (
                <div key={category} className="rounded-xl border border-white/70 bg-white/35 px-3 py-2">
                  <div className="flex items-center justify-between gap-2 text-[11.5px]">
                    <span className="flex items-center gap-1.5 font-medium text-ink-700">
                      <span className={`h-2 w-2 rounded-full ${CATEGORY_COLORS[category]}`} />
                      {t(CATEGORY_KEYS[category] as never)}
                    </span>
                    <span className="font-mono text-ink-500">
                      {formatBytes(bytes)} · {share.toFixed(share < 10 ? 1 : 0)}%
                    </span>
                  </div>
                  <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-white/70">
                    <div
                      className={`h-full rounded-full ${CATEGORY_COLORS[category]}`}
                      style={{ width: `${Math.max(2, share)}%` }}
                    />
                  </div>
                </div>
              )
            })}
          </div>
        )}

        <div className="rounded-2xl border border-white/80 bg-white/40 px-3 py-2.5">
          <div className="flex items-center justify-between gap-2">
            <p className="text-[11.5px] font-semibold text-ink-800">{t('storage.cleanupTitle')}</p>
            {preview !== null && preview.totalBytes > 0 && (
              <span className="text-[10.5px] text-ink-400">
                {t('storage.cleanup.reclaimable', { size: formatBytes(preview.totalBytes) })}
              </span>
            )}
          </div>

          <div className="mt-2 space-y-1.5">
            {CLEANUP_ROWS.map(({ kind, icon: Icon, labelKey, hintKey }) => {
              const target = preview?.targets.find((entry) => entry.kind === kind)
              const files = target?.files ?? 0
              const bytes = target?.bytes ?? 0
              const isConfirming = confirming === kind
              const isBusy = busy === kind

              return (
                <div
                  key={kind}
                  className="flex items-center gap-2 rounded-xl border border-white/70 bg-white/40 px-2.5 py-2"
                >
                  <Icon size={13} className="shrink-0 text-ink-400" />
                  <div className="min-w-0 flex-1">
                    <p className="text-[11px] font-medium text-ink-700">{t(labelKey as never)}</p>
                    <p className="truncate text-[10px] text-ink-400">
                      {files > 0
                        ? `${t(hintKey as never)} · ${t('storage.cleanup.files', {
                            count: files,
                            size: formatBytes(bytes)
                          })}`
                        : t('storage.cleanup.none')}
                    </p>
                  </div>
                  {files > 0 &&
                    (isConfirming ? (
                      <div className="flex shrink-0 items-center gap-1">
                        <Button
                          variant="subtle"
                          size="sm"
                          className="h-6 px-2 text-[10px]"
                          onClick={() => setConfirming(null)}
                        >
                          {t('storage.cleanup.cancel')}
                        </Button>
                        <Button
                          variant="primary"
                          size="sm"
                          className="h-6 px-2 text-[10px]"
                          loading={isBusy}
                          onClick={() => void runCleanup(kind)}
                        >
                          {t('storage.cleanup.confirm', { size: formatBytes(bytes) })}
                        </Button>
                      </div>
                    ) : (
                      <Button
                        variant="subtle"
                        size="sm"
                        className="h-6 shrink-0 px-2 text-[10px]"
                        onClick={() => {
                          setFeedback(null)
                          setConfirming(kind)
                        }}
                      >
                        {t('storage.cleanup.action')}
                      </Button>
                    ))}
                </div>
              )
            })}
          </div>

          {feedback && <p className="mt-2 text-[10.5px] text-moss-700">{feedback}</p>}
        </div>
      </div>
    </Modal>
  )
}