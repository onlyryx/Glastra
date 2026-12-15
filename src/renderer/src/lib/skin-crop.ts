export interface SkinAvatarLayers {
  /** Full 64x64 skin grid scaled to `size * 8` CSS pixels. */
  textureSize: number
  /** Background offset that aligns the face at skin pixels (8, 8). */
  face: { x: number; y: number }
  /** Background offset that aligns the hat overlay at skin pixels (40, 8). */
  hat: { x: number; y: number }
}

/**
 * Geometry for cropping a Minecraft skin head into a square avatar.
 *
 * Standard skins (64x64, legacy 64x32 and HD 128x128 multiples) all place the
 * 8x8 face at (8, 8) and the hat overlay at (40, 8) in 64-pixel texture-space.
 * Scaling the whole 64-grid to `size * 8` makes one skin pixel `size / 8` CSS
 * pixels, so the face aligns at `-size, -size` and the hat at `-5*size, -size`.
 */
export function skinAvatarLayers(size: number): SkinAvatarLayers {
  const pixel = size / 8
  return {
    textureSize: pixel * 64,
    face: { x: -pixel * 8, y: -pixel * 8 },
    hat: { x: -pixel * 40, y: -pixel * 8 }
  }
}
