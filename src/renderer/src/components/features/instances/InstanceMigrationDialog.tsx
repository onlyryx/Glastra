import { useEffect, useState } from 'react'
import { FolderInput } from 'lucide-react'
import type { MigrationResult, MigrationSelection, MigrationSourceSummary } from '@shared/models'
import { useI18n } from '../../../i18n/I18nProvider'
import { useAppStore } from '../../../store/useAppStore'
import { api } from '../../../lib/api'
import { formatBytes } from '../../../lib/format'
import { Badge } from '../../ui/Badge'
import { Button } from '../../ui/Button'
import { Modal } from '../../ui/Modal'
import { cn } from '../../../lib/cn'

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

const INITIAL_SELECTION: MigrationSelection = {
  saves: true,
  mods: true,
  resourcePacks: true,
  shaderPacks: true,
  options: true
}

/**
 * Copies worlds / mods / packs / options out of an existing game folder
 * (for example the official `.minecraft`) into an isolated Glastra instance.
 * The source directory is never modified and existing destination files win.
 */
export function InstanceMigrationDialog({
  open,
  onClose,
  onComplete
}: {
  open: boolean
  onClose: () => void
  onComplete: () => void
}): React.JSX.Element {
  const { t } = useI18n()
  const instances = useAppStore((state) => state.instances)
  const pushToast = useAppStore((state) => state.pushToast)

  const [summary, setSummary] = useState<MigrationSourceSummary | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [targetId, setTargetId] = useState('')
  const [selection, setSelection] = useState<MigrationSelection>(INITIAL_SELECTION)
  const [migrating, setMigrating] = useState(false)
  const [result, setResult] = useState<MigrationResult | null>(null)

  useEffect(() => {
    if (!open) return
    setSummary(null)
    setError(null)
    setLoading(false)
    setMigrating(false)
    setResult(null)
    setSelection(INITIAL_SELECTION)
    const list = instances?.instances ?? []
    setTargetId(instances?.activeInstanceId ?? list[0]?.id ?? '')
  }, [open, instances])

  const choose = async (): Promise<void> => {
    setLoading(true)
    setError(null)
    setResult(null)
    try {
      const path = await api.migration.chooseSource()
      if (!path) return
      const next = await api.migration.inspect(path)
      setSummary(next)
      setSelection(INITIAL_SELECTION)
    } catch (cause) {
      setError(errorText(cause))
      setSummary(null)
    } finally {
      setLoading(false)
    }
  }

  const toggle = (key: keyof MigrationSelection): void =>
    setSelection((current) => ({ ...current, [key]: !current[key] }))

  const apply = async (): Promise<void> => {
    if (!summary || !targetId || migrating) return
    setMigrating(true)
    setError(null)
    try {
      const next = await api.migration.apply({ instanceId: targetId, path: summary.path, selection })
      setResult(next)
      onComplete()
      pushToast('toast.migrationSuccess', 'success', {
        saves: next.savesCopied,
        mods: next.modsCopied
      })
    } catch (cause) {
      setError(errorText(cause))
    } finally {
      setMigrating(false)
    }
  }

  const target = (instances?.instances ?? []).find((instance) => instance.id === targetId) ?? null

  const rows: Array<{
    key: keyof MigrationSelection
    label: string
    count: number
    size: number
    available: boolean
  }> = summary
    ? [
        {
          key: 'saves',
          label: t('migration.saves'),
          count: summary.saves.length,
          size: summary.saves.reduce((sum, save) => sum + save.size, 0),
          available: summary.saves.length > 0
        },
        {
          key: 'mods',
          label: t('migration.mods'),
          count: summary.mods.count,
          size: summary.mods.size,
          available: summary.mods.count > 0
        },
        {
          key: 'resourcePacks',
          label: t('migration.resourcePacks'),
          count: summary.resourcePacks.count,
          size: summary.resourcePacks.size,
          available: summary.resourcePacks.count > 0
        },
        {
          key: 'shaderPacks',
          label: t('migration.shaderPacks'),
          count: summary.shaderPacks.count,
          size: summary.shaderPacks.size,
          available: summary.shaderPacks.count > 0
        },
        {
          key: 'options',
          label: t('migration.options'),
          count: summary.optionsTxt ? 1 : 0,
          size: 0,
          available: summary.optionsTxt
        }
      ]
    : []

  const canApply =
    Boolean(summary && targetId) &&
    rows.some((row) => row.available && selection[row.key]) &&
    !migrating

  return (
    <Modal
      open={open}
      onClose={() => {
        if (migrating) return
        onClose()
      }}
      title={t('migration.title')}
      description={t('migration.desc')}
      icon={<FolderInput size={18} />}
      width="lg"
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={migrating}>
            {result ? t('localImport.done') : t('launch.cancel')}
          </Button>
          {!result && summary && (
            <Button
              variant="primary"
              data-migration-action="apply"
              loading={migrating}
              disabled={!canApply}
              onClick={() => void apply()}
            >
              {t('migration.apply')}
            </Button>
          )}
        </>
      }
    >
      {!summary && (
        <div className="rounded-2xl border border-white/80 bg-white/45 px-4 py-5 text-center">
          <p className="text-[12px] leading-relaxed text-ink-500">{t('migration.chooseHint')}</p>
          <Button
            variant="secondary"
            className="mt-4"
            loading={loading}
            leftIcon={<FolderInput size={14} />}
            onClick={() => void choose()}
          >
            {t('migration.choose')}
          </Button>
          {error && (
            <p className="mt-3 rounded-xl border danger-border danger-surface px-3 py-2 text-[10.5px] danger-text">
              {error}
            </p>
          )}
        </div>
      )}

      {summary && (
        <div>
          <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-white/80 bg-white/45 px-3.5 py-3">
            <div className="min-w-0 flex-1">
              <p className="text-[10px] uppercase tracking-[0.1em] text-ink-400">
                {t('migration.source')}
              </p>
              <p className="mt-0.5 truncate text-[11.5px] font-medium text-ink-800" title={summary.path}>
                {summary.path}
              </p>
            </div>
            {summary.isOfficial && <Badge variant="pink">{t('migration.official')}</Badge>}
            <Button variant="ghost" size="sm" onClick={() => void choose()} disabled={migrating}>
              {t('migration.reselect')}
            </Button>
          </div>

          <div className="mt-3 overflow-hidden rounded-2xl border border-white/80 bg-white/35">
            {rows.map((row) => (
              <label
                key={row.key}
                className={cn(
                  'flex cursor-pointer items-center gap-3 border-b border-ink-200/35 px-3.5 py-2.5 last:border-b-0',
                  (!row.available || migrating) && 'cursor-default opacity-50'
                )}
              >
                <input
                  type="checkbox"
                  checked={row.available && selection[row.key]}
                  disabled={!row.available || migrating}
                  onChange={() => toggle(row.key)}
                  className="h-4 w-4 accent-[#b8436b]"
                />
                <span className="min-w-0 flex-1 text-[12px] font-medium text-ink-800">
                  {row.label}
                </span>
                <span className="shrink-0 text-[10.5px] text-ink-400">
                  {row.key === 'options'
                    ? row.available
                      ? 'options.txt'
                      : t('migration.notFound')
                    : `${row.count} · ${formatBytes(row.size)}`}
                </span>
              </label>
            ))}
          </div>

          {summary.saves.length > 0 && (
            <p className="mt-2 truncate px-1 text-[10px] text-ink-400">
              {t('migration.saveNames', {
                names: summary.saves
                  .slice(0, 5)
                  .map((save) => save.name)
                  .join('、')
              })}
            </p>
          )}

          {summary.totalBytes > 0 && (
            <p className="mt-1 px-1 text-[10px] text-ink-400">
              {t('migration.total', { size: formatBytes(summary.totalBytes) })}
            </p>
          )}

          <div className="mt-4">
            <label htmlFor="migration-target" className="text-[11px] font-medium text-ink-700">
              {t('migration.target')}
            </label>
            <div className="relative mt-1.5">
              <select
                id="migration-target"
                value={targetId}
                disabled={migrating || (instances?.instances.length ?? 0) === 0}
                onChange={(event) => setTargetId(event.target.value)}
                className="h-10 w-full appearance-none rounded-xl border border-white/85 bg-white/65 px-3 pr-9 text-[12px] text-ink-900 outline-none focus:border-blossom-300/80 focus:bg-white/90 focus:ring-2 focus:ring-blossom-300/30 disabled:opacity-50"
              >
                {(instances?.instances ?? []).map((instance) => (
                  <option key={instance.id} value={instance.id}>
                    {instance.name} · {instance.versionId}
                  </option>
                ))}
              </select>
            </div>
            {!target && (
              <p className="mt-2 text-[10.5px] text-ink-400">{t('migration.noTarget')}</p>
            )}
          </div>

          <p className="mt-3 rounded-xl border border-blossom-200/70 bg-blossom-50/60 px-3.5 py-2.5 text-[10.5px] leading-relaxed text-blossom-700">
            {t('migration.safetyHint')}
          </p>

          {result && (
            <div className="mt-3 rounded-2xl border border-moss-200/80 bg-moss-100/55 px-4 py-3 text-[11px] leading-relaxed text-moss-800">
              <p className="font-semibold">{t('migration.resultTitle')}</p>
              <p className="mt-1">
                {t('migration.resultDetail', {
                  saves: result.savesCopied,
                  savesSkipped: result.savesSkipped,
                  mods: result.modsCopied,
                  modsSkipped: result.modsSkipped,
                  packs: result.resourcePacksCopied + result.shaderPacksCopied,
                  size: formatBytes(result.copiedBytes)
                })}
              </p>
            </div>
          )}

          {error && (
            <p className="mt-3 rounded-xl border danger-border danger-surface px-3 py-2 text-[10.5px] leading-relaxed danger-text">
              {error}
            </p>
          )}
        </div>
      )}
    </Modal>
  )
}
