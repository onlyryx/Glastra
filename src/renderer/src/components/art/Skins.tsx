import { useEffect, useState } from 'react'
import { PixelCreeperAvatar } from './Marks'
import { skinAvatarLayers } from '../../lib/skin-crop'

/**
 * Renders a Minecraft account head from a skin texture.
 *
 * The head face lives at skin pixels (8, 8) and its hat overlay at (40, 8);
 * both are 8x8 pixels in standard 64-grid texture space (also true for HD
 * skins). The whole texture is scaled to `size * 8` and shifted so only the
 * face and hat regions fall inside the avatar box.
 * If the texture cannot be loaded (offline, blocked network), the pixel creeper
 * placeholder is shown instead so the UI never breaks.
 */
export function SkinAvatar({
  skinUrl,
  size = 32,
  className
}: {
  skinUrl: string | null
  size?: number
  className?: string
}): React.JSX.Element {
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    setFailed(false)
    if (!skinUrl) return

    let cancelled = false
    const image = new Image()
    image.onerror = () => {
      if (!cancelled) setFailed(true)
    }
    image.src = skinUrl
    return () => {
      cancelled = true
    }
  }, [skinUrl])

  if (!skinUrl || failed) {
    return <PixelCreeperAvatar size={size} className={className} />
  }

  const layers = skinAvatarLayers(size)
  const base = {
    width: size,
    height: size,
    backgroundImage: `url("${skinUrl}")`,
    backgroundSize: `${layers.textureSize}px ${layers.textureSize}px`,
    backgroundRepeat: 'no-repeat',
    imageRendering: 'pixelated' as const
  }

  return (
    <span
      className={`relative inline-block shrink-0 overflow-hidden rounded-[8px] bg-[#e9dfe3]/60 shadow-sm ring-1 ring-ink-900/10 ${className ?? ''}`}
      style={{ width: size, height: size }}
      aria-hidden="true"
    >
      <span
        className="absolute inset-0"
        style={{ ...base, backgroundPosition: `${layers.face.x}px ${layers.face.y}px` }}
      />
      <span
        className="absolute inset-0"
        style={{ ...base, backgroundPosition: `${layers.hat.x}px ${layers.hat.y}px` }}
      />
    </span>
  )
}
