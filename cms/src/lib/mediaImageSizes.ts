export type GeneratedImageFormat = 'webp' | 'avif'

export interface GeneratedMediaSizeDefinition {
  fit: 'inside' | 'outside'
  format: GeneratedImageFormat
  height: number
  name:
    | 'xs'
    | 'sm'
    | 'md'
    | 'lg'
    | 'xl'
    | 'xxl'
    | 'full'
    | 'xs-avif'
    | 'sm-avif'
    | 'md-avif'
    | 'lg-avif'
    | 'xl-avif'
    | 'xxl-avif'
    | 'full-avif'
  quality: number
  withoutEnlargement: boolean
  width: number
}

// Responsive image short-side targets
export const IMAGE_SHORT_SIDES = {
  xs: 320,
  sm: 480,
  md: 768,
  lg: 1024,
  xl: 1400,
  xxl: 1920,
} as const

const FULL_SIZE_TARGET = 999999

/**
 * Largest width or height an encoder accepts. WebP stops at 16383 px and AVIF
 * (libheif) at 16384 px, so every generated size is capped at 16383 px on its
 * long side. Wide panoramas would otherwise fail to process at all.
 */
export const MAX_ENCODED_DIMENSION = 16383

/**
 * Work out the output size for one definition, from the (already rotated)
 * source size. Mirrors sharp's `fit: inside | outside` + `withoutEnlargement`,
 * then scales down further so neither side exceeds MAX_ENCODED_DIMENSION.
 */
export function getTargetDimensions(
  sourceWidth: number,
  sourceHeight: number,
  definition: Pick<GeneratedMediaSizeDefinition, 'fit' | 'height' | 'width' | 'withoutEnlargement'>,
): { height: number; width: number } {
  const widthRatio = definition.width / sourceWidth
  const heightRatio = definition.height / sourceHeight
  let scale =
    definition.fit === 'outside'
      ? Math.max(widthRatio, heightRatio)
      : Math.min(widthRatio, heightRatio)

  if (definition.withoutEnlargement) {
    scale = Math.min(scale, 1)
  }

  scale = Math.min(scale, MAX_ENCODED_DIMENSION / Math.max(sourceWidth, sourceHeight))

  return {
    height: Math.max(1, Math.min(MAX_ENCODED_DIMENSION, Math.round(sourceHeight * scale))),
    width: Math.max(1, Math.min(MAX_ENCODED_DIMENSION, Math.round(sourceWidth * scale))),
  }
}

const createResponsiveSize = (
  name: keyof typeof IMAGE_SHORT_SIDES,
  shortSide: number,
  format: GeneratedImageFormat,
  quality: number,
): GeneratedMediaSizeDefinition => ({
  fit: 'outside',
  format,
  height: shortSide,
  name: format === 'webp' ? name : `${name}-avif`,
  quality,
  withoutEnlargement: true,
  width: shortSide,
})

const createFullSize = (
  format: GeneratedImageFormat,
  quality: number,
): GeneratedMediaSizeDefinition => ({
  fit: 'inside',
  format,
  height: FULL_SIZE_TARGET,
  name: format === 'webp' ? 'full' : 'full-avif',
  quality,
  withoutEnlargement: true,
  width: FULL_SIZE_TARGET,
})

export const MEDIA_IMAGE_SIZE_DEFINITIONS: GeneratedMediaSizeDefinition[] = [
  ...Object.entries(IMAGE_SHORT_SIDES).map(([name, shortSide]) =>
    createResponsiveSize(name as keyof typeof IMAGE_SHORT_SIDES, shortSide, 'webp', 85),
  ),
  createFullSize('webp', 85),
  ...Object.entries(IMAGE_SHORT_SIDES).map(([name, shortSide]) =>
    createResponsiveSize(name as keyof typeof IMAGE_SHORT_SIDES, shortSide, 'avif', 70),
  ),
  createFullSize('avif', 70),
]
