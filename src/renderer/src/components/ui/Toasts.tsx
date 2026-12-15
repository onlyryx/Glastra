import { CheckCircle2, Info, AlertTriangle, XCircle, X } from 'lucide-react'
import { useI18n } from '../../i18n/I18nProvider'
import { useAppStore, type ToastTone } from '../../store/useAppStore'
import { cn } from '../../lib/cn'

const toneStyles: Record<ToastTone, { icon: typeof Info; className: string }> = {
  info: { icon: Info, className: 'text-blossom-700 bg-blossom-100/80 border-blossom-200/70' },
  success: { icon: CheckCircle2, className: 'text-moss-700 bg-moss-100/90 border-moss-200/80' },
  warning: { icon: AlertTriangle, className: 'text-wood-700 bg-wood-200/60 border-wood-200/80' },
  error: { icon: XCircle, className: 'danger-text danger-surface danger-border' }
}

export function Toasts(): React.JSX.Element {
  const { t } = useI18n()
  const toasts = useAppStore((state) => state.toasts)
  const dismissToast = useAppStore((state) => state.dismissToast)

  return (
    <div
      className="pointer-events-none fixed bottom-5 right-5 z-[60] flex w-[min(360px,calc(100vw-2.5rem))] flex-col gap-2"
      aria-live="polite"
      aria-atomic="false"
    >
      {toasts.map((toast) => {
        const { icon: Icon, className } = toneStyles[toast.tone]

        return (
          <div
            key={toast.id}
            className={cn(
              'toast-surface pointer-events-auto flex items-start gap-3 rounded-2xl px-3.5 py-3',
              toast.leaving ? 'animate-toast-out' : 'animate-toast-in'
            )}
          >
            <span
              className={cn(
                'mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border',
                className
              )}
            >
              <Icon size={14} />
            </span>
            <p className="min-w-0 flex-1 pt-0.5 text-[12.5px] leading-relaxed text-ink-700">
              {t(toast.messageKey, toast.params)}
            </p>
            <button
              type="button"
              onClick={() => dismissToast(toast.id)}
              aria-label={t('a11y.dismissToast')}
              className="-mr-1 flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-ink-300 transition-colors hover:bg-white/70 hover:text-ink-700"
            >
              <X size={13} />
            </button>
          </div>
        )
      })}
    </div>
  )
}
