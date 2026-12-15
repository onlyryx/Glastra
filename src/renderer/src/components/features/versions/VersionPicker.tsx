import { useEffect, useId, useMemo, useRef, useState } from 'react'
import { ArrowUpRight, Check, ChevronDown } from 'lucide-react'
import type { VersionManifest } from '@shared/models'
import { useI18n } from '../../../i18n/I18nProvider'
import { cn } from '../../../lib/cn'
import { formatDate } from '../../../lib/format'
import { VersionTypeBadge } from './VersionTypeBadge'

export function VersionPicker({
  manifest,
  selectedId,
  installedIds = [],
  onChange,
  onViewAll
}: {
  manifest: VersionManifest | null
  selectedId: string | null
  installedIds?: string[]
  onChange: (id: string) => void
  onViewAll: () => void
}): React.JSX.Element {
  const { t, language } = useI18n()
  const [open, setOpen] = useState(false)
  const [activeIndex, setActiveIndex] = useState(0)
  const rootRef = useRef<HTMLDivElement>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const listboxId = useId().replace(/:/g, '')

  const options = useMemo(() => {
    if (!manifest) return []
    const head = manifest.versions.slice(0, 8)
    const current = manifest.versions.find((version) => version.id === selectedId)

    if (current && !head.some((version) => version.id === current.id)) {
      return [current, ...head.slice(0, 7)]
    }

    return head
  }, [manifest, selectedId])

  const displayVersion =
    manifest?.versions.find((version) => version.id === selectedId) ?? options[0] ?? null

  useEffect(() => {
    if (!open) return

    const handlePointerDown = (event: MouseEvent): void => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false)
    }

    document.addEventListener('mousedown', handlePointerDown)
    return () => document.removeEventListener('mousedown', handlePointerDown)
  }, [open])

  useEffect(() => {
    if (!open) return
    const index = options.findIndex((version) => version.id === displayVersion?.id)
    setActiveIndex(index >= 0 ? index : 0)
  }, [open, options, displayVersion?.id])

  const choose = (id: string): void => {
    onChange(id)
    setOpen(false)
    triggerRef.current?.focus()
  }

  const handleKeyDown = (event: React.KeyboardEvent<HTMLButtonElement>): void => {
    if (!open) {
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp' || event.key === 'Enter' || event.key === ' ') {
        event.preventDefault()
        setOpen(true)
      }
      return
    }

    if (event.key === 'ArrowDown') {
      event.preventDefault()
      setActiveIndex((index) => Math.min(options.length - 1, index + 1))
    } else if (event.key === 'ArrowUp') {
      event.preventDefault()
      setActiveIndex((index) => Math.max(0, index - 1))
    } else if (event.key === 'Home') {
      event.preventDefault()
      setActiveIndex(0)
    } else if (event.key === 'End') {
      event.preventDefault()
      setActiveIndex(options.length - 1)
    } else if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault()
      const option = options[activeIndex]
      if (option) choose(option.id)
    } else if (event.key === 'Escape') {
      event.preventDefault()
      setOpen(false)
    } else if (event.key === 'Tab') {
      setOpen(false)
    }
  }

  return (
    <div ref={rootRef} className="relative">
      <p className="mb-1.5 pl-0.5 text-[10px] font-medium tracking-[0.12em] text-ink-400">
        {t('home.hero.versionLabel')}
      </p>
      <button
        ref={triggerRef}
        type="button"
        disabled={!manifest}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listboxId}
        aria-label={t('a11y.selectVersion')}
        aria-activedescendant={open ? `${listboxId}-${activeIndex}` : undefined}
        onClick={() => setOpen((value) => !value)}
        onKeyDown={handleKeyDown}
        className={cn(
          'flex h-14 w-[218px] items-center justify-between gap-3 rounded-2xl border border-white/90 bg-white/65 px-3.5 text-left shadow-sm transition-all duration-200 hover:bg-white/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blossom-400/60 focus-visible:ring-offset-2 focus-visible:ring-offset-cream-100 disabled:opacity-60',
          open && 'bg-white/95 ring-1 ring-blossom-200'
        )}
      >
        <span className="flex min-w-0 flex-col gap-0.5">
          <span className="pixel-text truncate text-[12px] text-ink-900">
            {displayVersion?.id ?? t('common.loading')}
          </span>
          <span className="text-[9.5px] tracking-[0.02em] text-ink-400">
            {displayVersion
              ? `${t('home.hero.latest')} · ${formatDate(displayVersion.releaseTime, language)}${
                  installedIds.includes(displayVersion.id) ? ` · ${t('versions.installed')}` : ''
                }`
              : t('versions.loading')}
          </span>
        </span>
        <ChevronDown
          size={15}
          className={cn('shrink-0 text-ink-400 transition-transform duration-200', open && 'rotate-180')}
        />
      </button>

      {open && (
        <div className="menu-panel animate-scale-in absolute left-0 top-[calc(100%+8px)] z-40 w-[312px] overflow-hidden rounded-2xl">
          <div
            id={listboxId}
            role="listbox"
            aria-label={t('a11y.selectVersion')}
            className="scroll-area max-h-[278px] overflow-y-auto p-1.5"
          >
            {options.map((version, index) => {
              const active = index === activeIndex
              const selected = version.id === displayVersion?.id

              return (
                <div
                  key={version.id}
                  id={`${listboxId}-${index}`}
                  role="option"
                  aria-selected={selected}
                  onMouseDown={(event) => event.preventDefault()}
                  onMouseEnter={() => setActiveIndex(index)}
                  onClick={() => choose(version.id)}
                  className={cn(
                    'flex cursor-pointer items-center gap-2 rounded-xl px-2.5 py-2 transition-colors duration-100',
                    active ? 'bg-blossom-100/85' : 'hover:bg-white/70'
                  )}
                >
                  <span className="pixel-text min-w-0 flex-1 truncate text-[10.5px] text-ink-800">
                    {version.id}
                  </span>
                  <VersionTypeBadge type={version.type} />
                  {installedIds.includes(version.id) && (
                    <span
                      className="h-1.5 w-1.5 shrink-0 rounded-full bg-moss-500"
                      title={t('versions.installed')}
                    />
                  )}
                  {selected && <Check size={13} className="shrink-0 text-blossom-700" />}
                </div>
              )
            })}
          </div>
          <button
            type="button"
            onClick={() => {
              setOpen(false)
              onViewAll()
            }}
            className="flex w-full items-center justify-between border-t border-ink-200/40 px-3.5 py-2.5 text-[11px] font-medium text-ink-600 transition-colors hover:bg-white/60 hover:text-ink-900"
          >
            {t('home.hero.allVersions')}
            <ArrowUpRight size={13} />
          </button>
        </div>
      )}
    </div>
  )
}
