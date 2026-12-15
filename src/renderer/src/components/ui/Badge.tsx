import type { HTMLAttributes } from 'react'
import { cn } from '../../lib/cn'

type BadgeVariant = 'pink' | 'moss' | 'wood' | 'neutral' | 'outline'

const variants: Record<BadgeVariant, string> = {
  pink: 'border-blossom-200/80 bg-blossom-100/80 text-blossom-700',
  moss: 'border-moss-200/90 bg-moss-100/80 text-moss-700',
  wood: 'border-wood-200/80 bg-wood-200/50 text-wood-700',
  neutral: 'border-ink-200/50 bg-white/60 text-ink-600',
  outline: 'border-white/80 bg-white/35 text-ink-600'
}

export function Badge({
  variant = 'neutral',
  className,
  children,
  ...rest
}: HTMLAttributes<HTMLSpanElement> & { variant?: BadgeVariant }): React.JSX.Element {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border px-2 py-0.5 text-[10px] font-medium leading-4',
        variants[variant],
        className
      )}
      {...rest}
    >
      {children}
    </span>
  )
}
