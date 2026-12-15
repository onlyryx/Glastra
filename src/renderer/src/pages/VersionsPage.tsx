import { useDeferredValue, useEffect, useMemo, useState } from 'react'
import {
  AlertTriangle,
  ChevronDown,
  Clock3,
  CloudOff,
  Play,
  RefreshCw,
  Search
} from 'lucide-react'
import type { VersionEntry } from '@shared/models'
import { useI18n } from '../i18n/I18nProvider'
import { useAppStore } from '../store/useAppStore'
import { PageHeader } from '../components/layout/PageHeader'
import { Badge } from '../components/ui/Badge'
import { Button } from '../components/ui/Button'
import { SegmentedControl } from '../components/ui/SegmentedControl'
import { VersionTypeBadge } from '../components/features/versions/VersionTypeBadge'
import { BlossomMark } from '../components/art/Marks'
import { formatDate, formatDateTime } from '../lib/format'
import { cn } from '../lib/cn'

type VersionFilter = 'release' | 'snapshot' | 'all'

const PAGE_SIZE = 40

function filterVersions(
  versions: VersionEntry[],
  filter: VersionFilter,
  query: string
): VersionEntry[] {
  const needle = query.trim().toLowerCase()

  return versions.filter((version) => {
    if (filter !== 'all' && version.type !== filter) return false
    if (needle && !version.id.toLowerCase().includes(needle)) return false
    return true
  })
}

export function VersionsPage(): React.JSX.Element {
  const { t, language } = useI18n()
  const manifest = useAppStore((state) => state.manifest)
  const manifestStatus = useAppStore((state) => state.manifestStatus)
  const selectedVersionId = useAppStore((state) => state.selectedVersionId)
  const chooseLaunchVersion = useAppStore((state) => state.chooseLaunchVersion)
  const gameDirectory = useAppStore((state) => state.gameDirectory)
  const refreshManifest = useAppStore((state) => state.refreshManifest)
  const navigate = useAppStore((state) => state.navigate)
  const pushToast = useAppStore((state) => state.pushToast)

  const [filter, setFilter] = useState<VersionFilter>('release')
  const [query, setQuery] = useState('')
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE)
  const deferredQuery = useDeferredValue(query)

  const filtered = useMemo(
    () => filterVersions(manifest?.versions ?? [], filter, deferredQuery),
    [manifest, filter, deferredQuery]
  )
  const installedIds = useMemo(
    () => new Set(gameDirectory?.installedVersionIds ?? []),
    [gameDirectory]
  )

  const visible = filtered.slice(0, visibleCount)
  const loading = manifestStatus === 'loading' && !manifest
  const failed = manifestStatus === 'error' && !manifest

  useEffect(() => {
    setVisibleCount(PAGE_SIZE)
  }, [filter, deferredQuery])

  const selectVersion = async (versionId: string): Promise<void> => {
    // A version selected here is meant to be launched from Home. Clear any
    // active instance so Home shows (and launches) this game version instead.
    await chooseLaunchVersion(versionId)
    pushToast('toast.versionSelected', 'success', { version: versionId })
    navigate('home')
  }

  const filterOptions: Array<{ value: VersionFilter; label: string }> = [
    { value: 'release', label: t('versions.tabs.release') },
    { value: 'snapshot', label: t('versions.tabs.snapshot') },
    { value: 'all', label: t('versions.tabs.all') }
  ]

  return (
    <div>
      <PageHeader
        title={t('versions.title')}
        actions={
          <>
            {manifest && (
              <span className="hidden items-center gap-1.5 rounded-full border border-white/70 bg-white/45 px-3.5 py-2 text-[11px] text-ink-400 backdrop-blur-sm lg:flex">
                <Clock3 size={12} />
                {t('versions.updated', {
                  time: formatDateTime(manifest.fetchedAt, language)
                })}
              </span>
            )}
            {manifest?.stale && <Badge variant="wood">{t('versions.cached')}</Badge>}
            <Button
              variant="secondary"
              loading={manifestStatus === 'loading'}
              leftIcon={<RefreshCw size={14} />}
              onClick={() => void refreshManifest(true)}
              aria-label={t('a11y.refreshManifest')}
            >
              {t('versions.refresh')}
            </Button>
          </>
        }
      />

      <div className="glass-panel flex flex-wrap items-center gap-3 rounded-[26px] p-3 pl-4">
        <SegmentedControl
          options={filterOptions}
          value={filter}
          onChange={setFilter}
          label={t('versions.title')}
        />

        <div className="relative ml-auto w-full max-w-[320px] flex-1">
          <Search
            size={15}
            className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-ink-300"
          />
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={t('versions.search')}
            aria-label={t('a11y.searchVersions')}
            className="h-11 w-full rounded-2xl border border-white/80 bg-white/55 pl-9 pr-4 text-[12.5px] text-ink-800 shadow-[inset_0_1px_2px_rgba(91,52,66,0.05)] outline-none transition-all placeholder:text-ink-300 focus:border-blossom-300/80 focus:bg-white/85 focus:ring-2 focus:ring-blossom-300/30"
          />
        </div>

        <span className="px-1 text-[11.5px] tabular-nums text-ink-400">
          {t('versions.count', { count: filtered.length })}
        </span>
      </div>

      <div className="glass-panel mt-5 overflow-hidden rounded-[26px]">
        {manifest?.stale && !loading && (
          <div className="flex items-center gap-2 border-b border-wood-200/60 bg-wood-200/30 px-5 py-2.5 text-[10.5px] text-wood-700">
            <CloudOff size={13} />
            {t('versions.stale')}
          </div>
        )}

        {loading ? (
          <div>
            <div className="hidden grid-cols-[minmax(0,1.5fr)_120px_150px_56px] gap-4 border-b border-ink-200/40 px-6 py-4 text-[10px] font-medium uppercase tracking-[0.12em] text-ink-400 md:grid">
              <span>{t('versions.table.version')}</span>
              <span>{t('versions.table.type')}</span>
              <span>{t('versions.table.released')}</span>
              <span />
            </div>
            <div className="divide-y divide-ink-200/30">
              {Array.from({ length: 9 }).map((_, index) => (
                <div
                  key={index}
                  className="grid grid-cols-[minmax(0,1fr)_90px] items-center gap-4 px-6 py-4 md:grid-cols-[minmax(0,1.5fr)_120px_150px_56px]"
                >
                  <div className="skeleton h-3.5 w-32" />
                  <div className="skeleton h-4 w-14 rounded-full" />
                  <div className="skeleton hidden h-3 w-20 md:block" />
                  <div className="skeleton hidden h-6 w-6 justify-self-center rounded-md md:block" />
                </div>
              ))}
            </div>
          </div>
        ) : failed ? (
          <div className="flex min-h-[340px] flex-col items-center justify-center gap-2 px-6 py-14 text-center">
            <span className="mb-1 flex h-12 w-12 items-center justify-center rounded-2xl border border-wood-200/70 bg-wood-200/40 text-wood-700">
              <AlertTriangle size={21} />
            </span>
            <h2 className="text-[14px] font-semibold text-ink-800">{t('versions.error')}</h2>
            <p className="max-w-sm text-[11px] leading-relaxed text-ink-400">
              {t('versions.errorHint')}
            </p>
            <Button
              variant="primary"
              size="sm"
              className="mt-2"
              leftIcon={<RefreshCw size={12} />}
              onClick={() => void refreshManifest(true)}
            >
              {t('versions.retry')}
            </Button>
          </div>
        ) : filtered.length === 0 ? (
          <div className="flex min-h-[340px] flex-col items-center justify-center gap-2 px-6 py-14 text-center">
            <span className="mb-1 flex h-12 w-12 items-center justify-center rounded-2xl border border-white/80 bg-white/50 text-ink-300">
              <Search size={20} />
            </span>
            <h2 className="text-[14px] font-semibold text-ink-800">{t('versions.empty')}</h2>
            <p className="text-[11px] text-ink-400">{t('versions.emptyHint')}</p>
          </div>
        ) : (
          <table className="w-full border-collapse">
            <caption className="sr-only">{t('versions.title')}</caption>
            <thead>
              <tr className="border-b border-ink-200/40 text-[9px] font-medium uppercase tracking-[0.12em] text-ink-400">
                <th className="px-5 py-3 text-left font-medium">{t('versions.table.version')}</th>
                <th className="w-[120px] px-2 py-3 text-left font-medium">
                  {t('versions.table.type')}
                </th>
                <th className="hidden w-[150px] px-2 py-3 text-left font-medium md:table-cell">
                  {t('versions.table.released')}
                </th>
                <th className="w-[56px] px-3 py-3 text-center font-medium">
                  <span className="sr-only">{t('versions.table.action')}</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {visible.map((version) => {
                const isLatest = version.id === manifest?.latest.release
                const isSelected = version.id === selectedVersionId

                return (
                  <tr
                    key={version.id}
                    className={cn(
                      'group border-b border-ink-200/25 transition-colors last:border-b-0 hover:bg-white/35',
                      isLatest && 'bg-blossom-50/35',
                      isSelected && 'bg-moss-100/40'
                    )}
                  >
                    <td className="px-6 py-3.5">
                      <div className="flex min-w-0 items-center gap-2">
                        {isLatest && <BlossomMark size={9} />}
                        <span className="pixel-text truncate text-[12px] text-ink-800">
                          {version.id}
                        </span>
                        {isLatest && (
                          <Badge variant="pink" className="hidden px-1.5 py-0 text-[8px] sm:inline-flex">
                            {t('versions.latest')}
                          </Badge>
                        )}
                        {installedIds.has(version.id) && (
                          <Badge variant="moss" className="hidden px-1.5 py-0 text-[8px] sm:inline-flex">
                            {t('versions.installed')}
                          </Badge>
                        )}
                      </div>
                    </td>
                    <td className="px-2 py-3.5">
                      <VersionTypeBadge type={version.type} />
                    </td>
                    <td className="hidden whitespace-nowrap px-2 py-3.5 text-[11px] text-ink-400 md:table-cell">
                      {formatDate(version.releaseTime, language)}
                    </td>
                    <td className="px-3 py-3.5 text-center">
                      <button
                        type="button"
                        onClick={() => void selectVersion(version.id)}
                        aria-label={`${t('versions.action.select')} ${version.id}`}
                        title={t('versions.action.select')}
                        className="inline-flex h-9 w-9 items-center justify-center rounded-xl text-ink-300 transition-colors hover:bg-white/80 hover:text-blossom-700"
                      >
                        <Play size={14} fill="currentColor" strokeWidth={1.4} />
                      </button>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        )}

        {!loading && !failed && filtered.length > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-ink-200/40 bg-white/20 px-6 py-4">
            <span className="text-[11px] tabular-nums text-ink-400">
              {t('versions.shown', {
                shown: visible.length,
                total: filtered.length
              })}
            </span>
            {visible.length < filtered.length && (
              <Button
                variant="secondary"
                size="sm"
                rightIcon={<ChevronDown size={13} />}
                onClick={() => setVisibleCount((count) => count + PAGE_SIZE)}
              >
                {t('versions.loadMore')}
              </Button>
            )}
          </div>
        )}
      </div>

    </div>
  )
}
