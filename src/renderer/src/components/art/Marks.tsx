import { useId } from 'react'
import { cn } from '../../lib/cn'

export function GlastraMark({
  size = 28,
  className
}: {
  size?: number
  className?: string
}): React.JSX.Element {
  const gradientId = `glastra-mark-${useId().replace(/:/g, '')}`

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      className={className}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={gradientId} x1="4" y1="3" x2="28" y2="30" gradientUnits="userSpaceOnUse">
          <stop stopColor="#E990AD" />
          <stop offset="0.55" stopColor="#D96C92" />
          <stop offset="1" stopColor="#9E3D61" />
        </linearGradient>
      </defs>
      <rect x="1" y="1" width="30" height="30" rx="9" fill={`url(#${gradientId})`} />
      <rect
        x="1.6"
        y="1.6"
        width="28.8"
        height="28.8"
        rx="8.4"
        fill="none"
        stroke="rgba(255,255,255,0.38)"
        strokeWidth="1"
      />
      <g fill="#FFF7FA">
        <rect x="8" y="9" width="5" height="5" />
        <rect x="19" y="9" width="5" height="5" />
        <rect x="13" y="13" width="6" height="4" />
        <rect x="10" y="17" width="5" height="6" />
        <rect x="17" y="17" width="5" height="6" />
      </g>
      <rect x="24" y="4" width="3" height="3" fill="#FDEAF0" opacity="0.85" />
    </svg>
  )
}

export function BlossomMark({
  size = 12,
  className
}: {
  size?: number
  className?: string
}): React.JSX.Element {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 8 8"
      shapeRendering="crispEdges"
      className={cn('shrink-0', className)}
      aria-hidden="true"
    >
      <rect x="3" y="0" width="2" height="2" fill="#F4B6C9" />
      <rect x="6" y="2" width="2" height="2" fill="#E990AD" />
      <rect x="6" y="5" width="2" height="2" fill="#F4B6C9" />
      <rect x="3" y="6" width="2" height="2" fill="#D96C92" />
      <rect x="0" y="5" width="2" height="2" fill="#F4B6C9" />
      <rect x="0" y="2" width="2" height="2" fill="#E990AD" />
      <rect x="3" y="3" width="2" height="2" fill="#956B54" />
    </svg>
  )
}

export function PixelCreeperAvatar({
  size = 36,
  className
}: {
  size?: number
  className?: string
}): React.JSX.Element {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 16 16"
      shapeRendering="crispEdges"
      className={cn('shrink-0', className)}
      aria-hidden="true"
    >
      <rect x="0" y="0" width="16" height="16" rx="4.2" fill="#789A68" />
      <rect x="0" y="0" width="16" height="5.5" rx="4.2" fill="#94B184" opacity="0.35" />
      <g fill="#2F422B">
        <rect x="4" y="5" width="3" height="3" />
        <rect x="9" y="5" width="3" height="3" />
        <rect x="7" y="8" width="2" height="2" />
        <rect x="5" y="10" width="2" height="3" />
        <rect x="9" y="10" width="2" height="3" />
      </g>
      <rect x="1.5" y="1.5" width="13" height="13" rx="3.4" fill="none" stroke="rgba(255,255,255,0.22)" strokeWidth="0.8" />
    </svg>
  )
}
