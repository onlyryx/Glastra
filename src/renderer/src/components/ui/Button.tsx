import type { ButtonHTMLAttributes, ReactNode } from 'react'
import { Loader2 } from 'lucide-react'
import { cn } from '../../lib/cn'

type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'subtle'
type ButtonSize = 'sm' | 'md' | 'lg'

const variantClasses: Record<ButtonVariant, string> = {
  primary:
    'bg-[linear-gradient(135deg,#d15a83_0%,#b8436b_52%,#9c365a_100%)] text-white shadow-[0_16px_34px_-16px_rgba(169,64,100,0.95),inset_0_1px_0_rgba(255,255,255,0.28)] hover:-translate-y-px hover:brightness-[1.05] hover:shadow-[0_20px_40px_-16px_rgba(169,64,100,0.9),inset_0_1px_0_rgba(255,255,255,0.34)]',
  secondary:
    'border border-white/90 bg-white/75 text-ink-800 shadow-sm hover:bg-white/95 hover:shadow-soft',
  ghost: 'text-ink-600 hover:bg-white/60 hover:text-ink-900',
  subtle:
    'border border-blossom-200/80 bg-blossom-50/90 text-blossom-700 shadow-[0_8px_20px_-18px_rgba(158,61,97,0.7)] hover:bg-blossom-100/90'
}

const sizeClasses: Record<ButtonSize, string> = {
  sm: 'h-8 rounded-lg px-3 text-[12px] gap-1.5',
  md: 'h-10 rounded-xl px-4 text-[13px] gap-2',
  lg: 'h-12 rounded-2xl px-6 text-sm gap-2.5'
}

const iconSizes: Record<ButtonSize, number> = {
  sm: 14,
  md: 16,
  lg: 18
}

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant
  size?: ButtonSize
  loading?: boolean
  leftIcon?: ReactNode
  rightIcon?: ReactNode
}

export function Button({
  variant = 'secondary',
  size = 'md',
  loading = false,
  leftIcon,
  rightIcon,
  className,
  children,
  disabled,
  type = 'button',
  ...rest
}: ButtonProps): React.JSX.Element {
  return (
    <button
      type={type}
      disabled={disabled || loading}
      className={cn(
        'inline-flex select-none items-center justify-center whitespace-nowrap font-medium transition-all duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blossom-400/60 focus-visible:ring-offset-2 focus-visible:ring-offset-cream-100 disabled:translate-y-0 disabled:scale-100 disabled:opacity-45 disabled:shadow-none',
        variantClasses[variant],
        sizeClasses[size],
        className
      )}
      {...rest}
    >
      {loading ? (
        <Loader2 size={iconSizes[size]} className="animate-spin" aria-hidden="true" />
      ) : (
        leftIcon
      )}
      {children}
      {rightIcon}
    </button>
  )
}
