import { describe, expect, it } from 'vitest'
import { skinAvatarLayers } from '../../src/renderer/src/lib/skin-crop'

describe('skinAvatarLayers', () => {
  it('crops the face and hat regions from a standard 64px skin grid', () => {
    const size = 40
    const layers = skinAvatarLayers(size)
    // One skin pixel is 5 CSS px; the full 64px sheet spans 320 CSS px.
    expect(layers.textureSize).toBe(320)
    // Face starts at skin pixel (8, 8) → 8 * 5 = 40 CSS px offset.
    expect(layers.face).toEqual({ x: -40, y: -40 })
    // Hat overlay starts at skin pixel (40, 8) → 40 * 5 = 200 CSS px offset.
    expect(layers.hat).toEqual({ x: -200, y: -40 })
  })

  it('keeps the face and hat inside the avatar window for every size', () => {
    for (const size of [24, 28, 32, 36, 40, 48]) {
      const layers = skinAvatarLayers(size)
      const pixel = size / 8
      // Only 8 skin pixels are visible; verify the window covers exactly that span.
      for (const offset of [layers.face.x, layers.hat.x]) {
        expect(-offset).toBeGreaterThanOrEqual(0)
        expect(-offset + pixel * 8).toBeLessThanOrEqual(layers.textureSize)
      }
      for (const offset of [layers.face.y, layers.hat.y]) {
        expect(-offset).toBeGreaterThanOrEqual(0)
        expect(-offset + pixel * 8).toBeLessThanOrEqual(layers.textureSize)
      }
    }
  })
})
