import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { ArrowUpRight, Boxes, Check, ChevronDown, Layers } from 'lucide-react'
import type { GameInstance, VersionManifest } from '@shared/models'
import { useI18n } from '../../../i18n/I18nProvider'
import { cn } from '../../../lib/cn'
import { formatDate, versionTypeKey } from '../../../lib/format'
import { VersionTypeBadge } from './VersionTypeBadge'

interface PopoverPosition {
  left: number
  width: number
  top?: number
  bottom?: number
  maxHeight: number
}

function loaderName(instance: GameInstance, vanillaLabel: string): string {
  if (instance.loader === 'fabric') return 'Fabric'
  if (instance.loader === 'neoforge') return 'NeoForge'
  if (instance.loader === 'forge') return 'Forge'
  return vanillaLabel
}

export function LaunchTargetPicker({
  manifest,
  selectedVersionId,
  installedVersionIds = [],
  activeInstance,
  instances,
  onSelectVersion,
  onSelectInstance,
  onViewAllVersions,
  onManageInstances
}: {
  manifest: VersionManifest | null
  selectedVersionId: string | null
  installedVersionIds?: string[]
  activeInstance: GameInstance | null
  instances: GameInstance[]
  onSelectVersion: (id: string) => void
  onSelectInstance: (instance: GameInstance) => void
  onViewAllVersions: () => void
  onManageInstances: () => void
}): React.JSX.Element {
  const { t, language } = useI18n()
  const [open, setOpen] = useState(false)
  const [position, setPosition] = useState<PopoverPosition | null>(null)
  const rootRef = useRef<HTMLDivElement>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const menuRef = useRef<HTMLDivElement>(null)
  const menuId = useId().replace(/:/g, '')

  const versions = useMemo(() => {
    if (!manifest) return []
    const head = manifest.versions.slice(0, 8)
    const current = manifest.versions.find((version) => version.id === selectedVersionId)
    if (current && !head.some((version) => version.id === current.id)) {
      return [current, ...head.slice(0, 7)]
    }
    return head
  }, [manifest, selectedVersionId])

  const displayVersion =
    manifest?.versions.find((version) => version.id === selectedVersionId) ?? versions[0] ?? null

  useEffect(() => {
    if (!open) return

    const handlePointerDown = (event: MouseEvent): void => {
      const target = event.target as Node
      if (rootRef.current?.contains(target) || menuRef.current?.contains(target)) return
      setOpen(false)
    }
    const handleKeyDown = (event: KeyboardEvent): void => {
      if (event.key !== 'Escape') return
      setOpen(false)
      triggerRef.current?.focus()
    }
    const handleClose = (): void => setOpen(false)
    const handleScroll = (event: Event): void => {
      const target = event.target as Node | null
      // Wheel-scrolling the menu's own list must not close the menu.
      if (target && (menuRef.current?.contains(target) || rootRef.current?.contains(target))) return
      setOpen(false)
    }

    document.addEventListener('mousedown', handlePointerDown)
    document.addEventListener('keydown', handleKeyDown)
    window.addEventListener('resize', handleClose)
    window.addEventListener('scroll', handleScroll, true)
    return () => {
      document.removeEventListener('mousedown', handlePointerDown)
      document.removeEventListener('keydown', handleKeyDown)
      window.removeEventListener('resize', handleClose)
      window.removeEventListener('scroll', handleScroll, true)
    }
  }, [open])

  useLayoutEffect(() => {
    if (!open) return
    const trigger = triggerRef.current
    if (!trigger) return
    const rect = trigger.getBoundingClientRect()
    const width = Math.min(348, window.innerWidth - 24)
    const spaceBelow = window.innerHeight - rect.bottom - 14
    // Keep the upward-opening menu clear of the 52px custom title bar.
    const spaceAbove = rect.top - 64
    const openUp = spaceBelow < 430 && spaceAbove > spaceBelow
    const left = Math.min(Math.max(12, rect.left), Math.max(12, window.innerWidth - width - 12))
    const maxHeight = Math.max(220, Math.min(460, openUp ? spaceAbove : spaceBelow))
    setPosition(
      openUp
        ? { left, width, bottom: window.innerHeight - rect.top + 8, maxHeight }
        : { left, width, top: rect.bottom + 8, maxHeight }
    )
  }, [open])

  const closeAndFocus = (): void => {
    setOpen(false)
    triggerRef.current?.focus()
  }

  const toggle = (): void => {
    if (open) {
      setOpen(false)
      return
    }
    setPosition(null)
    setOpen(true)
  }

  const chooseInstance = (instance: GameInstance): void => {
    onSelectInstance(instance)
    closeAndFocus()
  }

  const chooseVersion = (id: string): void => {
    onSelectVersion(id)
    closeAndFocus()
  }

  const triggerLabel = activeInstance ? t('instance.title') : t('home.hero.versionLabel')
  const triggerAria = activeInstance ? t('a11y.selectLaunchTarget') : t('a11y.selectVersion')
  const installedIds = installedVersionIds ?? []
  const orderedInstances = activeInstance
    ? [activeInstance, ...instances.filter((instance) => instance.id !== activeInstance.id)]
    : instances
  // Show the section matching the current launch target first, so the
  // selected item stays visible without scrolling.
  const instanceSection =
    instances.length > 0 ? (
      <>
        <p className="px-2.5 pb-1 pt-1.5 text-[10px] font-medium uppercase tracking-[0.12em] text-ink-400">
          {t('home.hero.instances')}
        </p>
        {orderedInstances.map((instance) => {
          const selected = activeInstance?.id === instance.id
          return (
            <button
              key={instance.id}
              type="button"
              role="menuitemradio"
              aria-checked={selected}
              data-launch-target="instance"
              data-instance-id={instance.id}
              onClick={() => chooseInstance(instance)}
              className={cn(
                'flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left transition-colors duration-100',
                selected ? 'bg-blossom-100/85' : 'hover:bg-white/70'
              )}
            >
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[10px] border border-white/85 bg-white/55 text-blossom-700">
                <Layers size={14} strokeWidth={1.8} />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[12.5px] font-medium text-ink-800">
                  {instance.name}
                </span>
                <span className="pixel-text mt-0.5 block truncate text-[9px] text-ink-400">
                  {instance.versionId}
                  {instance.loader !== 'vanilla'
                    ? ` · ${loaderName(instance, t('instance.loaderVanilla'))}`
                    : ''}
                </span>
              </span>
              {selected && <Check size={13} className="shrink-0 text-blossom-700" />}
            </button>
          )
        })}
      </>
    ) : null

  const versionSection = (
    <>
      <p className="px-2.5 pb-1 pt-1.5 text-[10px] font-medium uppercase tracking-[0.12em] text-ink-400">
        {t('home.hero.versions')}
      </p>
      {versions.map((version) => {
        const selected = !activeInstance && version.id === displayVersion?.id
        return (
          <button
            key={version.id}
            type="button"
            role="menuitemradio"
            aria-checked={selected}
            data-launch-target="version"
            data-version-id={version.id}
            onClick={() => chooseVersion(version.id)}
            className={cn(
              'flex w-full items-center gap-2 rounded-xl px-2.5 py-2 text-left transition-colors duration-100',
              selected ? 'bg-blossom-100/85' : 'hover:bg-white/70'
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
          </button>
        )
      })}
    </>
  )

  const menu =
    open && position
      ? createPortal(
          <div
            ref={menuRef}
            id={menuId}
            role="menu"
            aria-label={t('a11y.selectLaunchTarget')}
            style={{
              left: position.left,
              width: position.width,
              top: position.top,
              bottom: position.bottom,
              maxHeight: position.maxHeight
            }}
            className="menu-panel animate-scale-in fixed z-[55] flex flex-col overflow-hidden rounded-2xl"
          >
            <div className="scroll-area min-h-0 flex-1 overflow-y-auto p-1.5">
              {activeInstance ? (
                <>
                  {instanceSection}
                  {instanceSection && <div className="mx-2 my-1.5 h-px bg-ink-200/40" />}
                  {versionSection}
                </>
              ) : (
                <>
                  {versionSection}
                  {instanceSection && <div className="mx-2 my-1.5 h-px bg-ink-200/40" />}
                  {instanceSection}
                </>
              )}
            </div>

            <div className="flex shrink-0 items-stretch border-t border-ink-200/40">
              {instances.length > 0 && (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      setOpen(false)
                      onManageInstances()
                    }}
                    className="flex flex-1 items-center justify-center gap-1.5 px-3 py-2.5 text-[11px] font-medium text-ink-500 transition-colors hover:bg-white/60 hover:text-ink-900"
                  >
                    <Boxes size={13} />
                    {t('home.hero.manageInstances')}
                  </button>
                  <span className="my-2 w-px bg-ink-200/40" />
                </>
              )}
              <button
                type="button"
                onClick={() => {
                  setOpen(false)
                  onViewAllVersions()
                }}
                className="flex flex-1 items-center justify-center gap-1.5 px-3 py-2.5 text-[11px] font-medium text-ink-500 transition-colors hover:bg-white/60 hover:text-ink-900"
              >
                <ArrowUpRight size={13} />
                {t('home.hero.allVersions')}
              </button>
            </div>
          </div>,
          document.body
        )
      : null

  return (
    <div ref={rootRef} className="relative">
      <p className="mb-2 pl-1 text-[11px] font-medium tracking-[0.14em] text-ink-400">
        {triggerLabel}
      </p>
      <button
        ref={triggerRef}
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        aria-label={triggerAria}
        onClick={toggle}
        className={cn(
          'flex h-16 w-[260px] max-w-full items-center justify-between gap-3 rounded-[20px] border border-white/90 bg-white/70 px-4 text-left shadow-sm transition-all duration-200 hover:bg-white/95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blossom-400/60 focus-visible:ring-offset-2 focus-visible:ring-offset-cream-100',
          open && 'bg-white/95 ring-1 ring-blossom-200'
        )}
      >
        {activeInstance ? (
          <span className="flex min-w-0 flex-col gap-1">
            <span className="truncate text-[14px] font-semibold text-ink-900">
              {activeInstance.name}
            </span>
            <span className="pixel-text text-[10.5px] text-ink-400">
              {activeInstance.versionId}
              {activeInstance.loader !== 'vanilla'
                ? ` · ${loaderName(activeInstance, t('instance.loaderVanilla'))}`
                : ''}
            </span>
          </span>
        ) : (
          <span className="flex min-w-0 flex-col gap-1">
            <span className="pixel-text truncate text-[13.5px] text-ink-900">
              {displayVersion?.id ?? t('common.loading')}
            </span>
            <span className="truncate text-[10.5px] text-ink-400">
              {displayVersion
                ? `${t(versionTypeKey(displayVersion.type))} · ${formatDate(displayVersion.releaseTime, language)}${
                    installedIds.includes(displayVersion.id) ? ` · ${t('versions.installed')}` : ''
                  }`
                : t('versions.loading')}
            </span>
          </span>
        )}
        <ChevronDown
          size={16}
          className={cn(
            'shrink-0 text-ink-400 transition-transform duration-200',
            open && 'rotate-180'
          )}
        />
      </button>
      {menu}
    </div>
  )
}
