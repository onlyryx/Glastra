import { cn } from '../../lib/cn'

export function Switch({
  checked,
  onChange,
  label
}: {
  checked: boolean
  onChange: (checked: boolean) => void
  label: string
}): React.JSX.Element {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className={cn(
        'relative inline-flex h-6 w-[42px] shrink-0 items-center rounded-full border transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blossom-400/60 focus-visible:ring-offset-2 focus-visible:ring-offset-cream-100',
        checked
          ? 'border-blossom-600/40 bg-[linear-gradient(135deg,#d96c92,#b84d73)]'
          : 'border-ink-200/60 bg-ink-200/60'
      )}
    >
      <span
        className={cn(
          'absolute left-0.5 h-5 w-5 rounded-full bg-white shadow-[0_2px_5px_rgba(91,52,66,0.25)] transition-transform duration-300 ease-[cubic-bezier(0.34,1.56,0.64,1)]',
          checked ? 'translate-x-[18px]' : 'translate-x-0'
        )}
      />
    </button>
  )
}
