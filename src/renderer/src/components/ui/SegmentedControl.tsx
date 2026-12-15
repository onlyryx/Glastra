import { cn } from '../../lib/cn'

export interface SegmentOption<T extends string> {
  value: T
  label: string
}

export function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
  label,
  className
}: {
  options: SegmentOption<T>[]
  value: T
  onChange: (value: T) => void
  label: string
  className?: string
}): React.JSX.Element {
  return (
    <div
      role="tablist"
      aria-label={label}
      className={cn(
        'inline-flex shrink-0 items-center gap-0.5 rounded-xl border border-white/80 bg-white/45 p-1 shadow-[inset_0_1px_2px_rgba(91,52,66,0.06)]',
        className
      )}
    >
      {options.map((option) => {
        const active = option.value === value

        return (
          <button
            key={option.value}
            type="button"
            role="tab"
            aria-selected={active}
            data-active={active}
            onClick={() => onChange(option.value)}
            className={cn(
              'segmented-option h-8 whitespace-nowrap rounded-lg px-3 text-[12px] font-medium transition-all duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] active:scale-[0.96] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blossom-400/60',
              active
                ? 'bg-white text-ink-900 shadow-[0_2px_8px_-4px_rgba(91,52,66,0.28)]'
                : 'text-ink-500 hover:bg-white/50 hover:text-ink-800'
            )}
          >
            {option.label}
          </button>
        )
      })}
    </div>
  )
}
