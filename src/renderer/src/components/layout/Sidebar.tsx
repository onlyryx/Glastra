import {
  Boxes,
  ChevronRight,
  Compass,
  House,
  Library,
  RefreshCw,
  Server,
  Settings2,
  type LucideIcon
} from 'lucide-react'
import { useAppStore, type Route } from '../../store/useAppStore'
import { useI18n } from '../../i18n/I18nProvider'
import { cn } from '../../lib/cn'
import { SkinAvatar } from '../art/Skins'
import type { MessageKey } from '../../i18n/messages'

interface NavItem {
  route: Route
  labelKey: MessageKey
  icon: LucideIcon
}

const primaryItems: NavItem[] = [
  { route: 'home', labelKey: 'nav.home', icon: House },
  { route: 'versions', labelKey: 'nav.versions', icon: Boxes },
  { route: 'library', labelKey: 'nav.library', icon: Library },
  { route: 'discover', labelKey: 'nav.discover', icon: Compass },
  { route: 'servers', labelKey: 'nav.servers', icon: Server }
]

export function Sidebar(): React.JSX.Element {
  const { t } = useI18n()
  const route = useAppStore((state) => state.route)
  const navigate = useAppStore((state) => state.navigate)
  const system = useAppStore((state) => state.system)
  const accounts = useAppStore((state) => state.accounts)
  const game = useAppStore((state) => state.game)
  const setAccountDialogOpen = useAppStore((state) => state.setAccountDialogOpen)
  const appUpdate = useAppStore((state) => state.appUpdate)
  const installUpdate = useAppStore((state) => state.installUpdate)
  const gameRunning = game.phase === 'running'
  const gameBusy =
    game.phase === 'checking' ||
    game.phase === 'downloading' ||
    game.phase === 'java' ||
    game.phase === 'launching' ||
    game.phase === 'running'
  const updateChipStatus =
    appUpdate?.status === 'available' ||
    appUpdate?.status === 'downloading' ||
    appUpdate?.status === 'downloaded'
      ? appUpdate.status
      : null
  const updateChipText =
    updateChipStatus === 'downloaded'
      ? t('sidebar.updateReady', { version: appUpdate?.latestVersion ?? '' })
      : updateChipStatus === 'downloading'
        ? t('sidebar.updateDownloading', { percent: Math.round(appUpdate?.percent ?? 0) })
        : updateChipStatus === 'available'
          ? t('sidebar.updateAvailable', { version: appUpdate?.latestVersion ?? '' })
          : ''

  return (
    <aside className="sidebar-surface relative z-10 flex w-[264px] shrink-0 flex-col px-4 pb-5 pt-6">
      <nav className="flex flex-col gap-1.5" aria-label={t('nav.section.workspace')}>
        {primaryItems.map((item) => {
          const Icon = item.icon
          const active = route === item.route

          return (
            <button
              key={item.route}
              type="button"
              className="nav-item"
              data-active={active}
              aria-current={active ? 'page' : undefined}
              onClick={() => navigate(item.route)}
            >
              <span className="nav-icon">
                <Icon size={18} strokeWidth={1.8} />
              </span>
              <span className={cn('text-[14px]', active ? 'font-semibold' : 'font-medium')}>
                {t(item.labelKey)}
              </span>
            </button>
          )
        })}
      </nav>

      <div className="mt-auto flex flex-col gap-4 pt-8">
        <button
          type="button"
          onClick={() => setAccountDialogOpen(true)}
          className="soft-panel group flex w-full items-center gap-3 rounded-[20px] p-3 text-left transition-all duration-200 hover:bg-white/80 hover:shadow-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blossom-400/60"
          aria-label={t('a11y.account')}
        >
          <SkinAvatar
            size={40}
            skinUrl={
              accounts?.activeProfile?.type === 'microsoft'
                ? accounts.activeProfile.skinUrl ?? null
                : null
            }
          />
          <span className="min-w-0 flex-1">
            <span className="block truncate text-[13.5px] font-semibold leading-tight text-ink-800">
              {accounts?.activeProfile?.name ?? t('sidebar.account.name')}
            </span>
            <span className="mt-1 block truncate text-[11px] leading-tight text-ink-400">
              {accounts?.activeProfile
                ? accounts.activeProfile.type === 'microsoft'
                  ? t('account.microsoftBadge')
                  : t('account.offlineBadge')
                : t('sidebar.account.hint')}
            </span>
          </span>
          <ChevronRight
            size={16}
            className="shrink-0 text-ink-300 transition-colors group-hover:text-ink-500"
          />
        </button>

        <nav aria-label={t('nav.settings')}>
          <button
            type="button"
            className="nav-item"
            data-active={route === 'settings'}
            aria-current={route === 'settings' ? 'page' : undefined}
            onClick={() => navigate('settings')}
          >
            <span className="nav-icon">
              <Settings2 size={18} strokeWidth={1.8} />
            </span>
            <span className={cn('text-[14px]', route === 'settings' ? 'font-semibold' : 'font-medium')}>
              {t('nav.settings')}
            </span>
          </button>
        </nav>

        {updateChipStatus && (
          <button
            type="button"
            data-update-chip={updateChipStatus}
            onClick={() => {
              if (updateChipStatus === 'downloaded' && !gameBusy) {
                void installUpdate()
              } else {
                navigate('settings')
              }
            }}
            className="mb-3 flex w-full items-center gap-2 rounded-2xl border border-blossom-200/80 bg-blossom-50/75 px-3 py-2.5 text-left text-[10.5px] font-medium text-blossom-700 transition-colors hover:bg-blossom-100/80"
          >
            <RefreshCw
              size={13}
              className={cn('shrink-0', updateChipStatus === 'downloading' && 'animate-spin')}
            />
            <span className="min-w-0 flex-1 truncate">{updateChipText}</span>
          </button>
        )}

        <div className="flex items-center justify-between border-t border-ink-200/40 px-2 pt-4">
          <span className="flex items-center gap-1.5 text-[10px] text-ink-400">
            <span
              className={cn(
                'status-dot h-1.5 w-1.5 rounded-full',
                gameRunning ? 'bg-blossom-500' : 'bg-moss-500'
              )}
            />
            {gameRunning ? t('sidebar.gameRunning') : t('sidebar.ready')}
          </span>
          <span className="text-[10px] font-medium tracking-[0.08em] text-ink-300">
            {t('sidebar.version', { version: system?.appVersion ?? '0.1.0' })}
          </span>
        </div>
      </div>
    </aside>
  )
}
