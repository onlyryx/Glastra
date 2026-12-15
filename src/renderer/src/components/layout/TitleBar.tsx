import { Copy, Minus, Square, X } from 'lucide-react'
import { useAppStore } from '../../store/useAppStore'
import { useI18n } from '../../i18n/I18nProvider'
import { useWindowControls } from '../../lib/useWindowControls'
import { GlastraMark } from '../art/Marks'

export function TitleBar(): React.JSX.Element {
  const { t } = useI18n()
  const system = useAppStore((state) => state.system)
  const { maximized, minimize, toggleMaximize, close } = useWindowControls()
  const isMac = system?.platform === 'darwin'

  const handleDoubleClick = (event: React.MouseEvent<HTMLElement>): void => {
    if (isMac) return
    if ((event.target as HTMLElement).closest('button')) return
    toggleMaximize()
  }

  return (
    <header
      className="titlebar-surface relative z-30 flex h-[52px] shrink-0 items-center"
      style={{ WebkitAppRegion: 'drag' } as React.CSSProperties}
      onDoubleClick={handleDoubleClick}
      data-platform={system?.platform ?? 'win32'}
    >
      <div
        className="flex min-w-0 items-center gap-3 pl-5"
        style={{ paddingLeft: isMac ? 86 : undefined }}
      >
        <GlastraMark size={26} />
        <span className="text-[12px] font-semibold uppercase tracking-[0.24em] text-ink-800">
          Glastra
        </span>
        <span className="rounded-md border border-blossom-200/80 bg-blossom-50/80 px-2 py-[3px] font-pixel text-[8px] leading-none tracking-[0.08em] text-blossom-700">
          {t('app.alpha')}
        </span>
      </div>

      <div className="ml-auto flex h-full items-center">
        <span className="mr-3 hidden text-[10px] font-medium tracking-[0.14em] text-ink-400/80 md:block">
          v{system?.appVersion ?? '0.1.0'}
        </span>

        {!isMac && (
          <div
            className="flex h-full items-stretch border-l border-ink-200/30"
            style={{ WebkitAppRegion: 'no-drag' } as React.CSSProperties}
            role="group"
            aria-label={t('a11y.windowControls')}
          >
            <button
              type="button"
              onClick={minimize}
              className="window-control"
              title={t('titlebar.minimize')}
              aria-label={t('titlebar.minimize')}
            >
              <Minus size={13} strokeWidth={1.8} />
            </button>
            <button
              type="button"
              onClick={toggleMaximize}
              className="window-control"
              title={maximized ? t('titlebar.restore') : t('titlebar.maximize')}
              aria-label={maximized ? t('titlebar.restore') : t('titlebar.maximize')}
            >
              {maximized ? <Copy size={11} strokeWidth={1.8} /> : <Square size={10.5} strokeWidth={1.8} />}
            </button>
            <button
              type="button"
              onClick={close}
              className="window-control"
              data-close="true"
              title={t('titlebar.close')}
              aria-label={t('titlebar.close')}
            >
              <X size={14} strokeWidth={1.8} />
            </button>
          </div>
        )}
      </div>
    </header>
  )
}
