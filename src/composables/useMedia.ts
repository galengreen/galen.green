/**
 * Composable for media URL handling and date formatting
 *
 * All media URLs are converted to relative paths and proxied:
 * - In development: Vite proxies to CMS_URL (local or remote)
 * - In production: nginx proxies to CMS container
 */

import type { AllImageSizeName, ImageSizeName, ImageSizeNameAvif, Media } from '@/types'

// Image size widths for srcset generation
const IMAGE_SIZE_WIDTHS: Record<ImageSizeName, number> = {
  xs: 320,
  sm: 480,
  md: 768,
  lg: 1024,
  xl: 1400,
  xxl: 1920,
  full: 0,
}

// Ordered responsive sizes for srcset (smallest to largest)
const RESPONSIVE_SIZES: ImageSizeName[] = ['xs', 'sm', 'md', 'lg', 'xl', 'xxl']
const WEBP_SIZES: ImageSizeName[] = [...RESPONSIVE_SIZES, 'full']
const AVIF_SIZES: ImageSizeNameAvif[] = [
  'xs-avif',
  'sm-avif',
  'md-avif',
  'lg-avif',
  'xl-avif',
  'xxl-avif',
  'full-avif',
]

// Map base size to AVIF size name
const toAvifSize = (size: ImageSizeName): ImageSizeNameAvif | null => {
  const avifSizes: Record<string, ImageSizeNameAvif> = {
    xs: 'xs-avif',
    sm: 'sm-avif',
    md: 'md-avif',
    lg: 'lg-avif',
    xl: 'xl-avif',
    xxl: 'xxl-avif',
    full: 'full-avif',
  }
  return avifSizes[size] || null
}

function getSizeWidth(
  media: Media | undefined,
  size: ImageSizeName,
  sizeData?: { width?: number },
): number {
  return sizeData?.width || (size === 'full' ? media?.width || 0 : IMAGE_SIZE_WIDTHS[size])
}

function appendSrcsetPart(
  srcsetParts: string[],
  seen: Set<string>,
  url: string,
  width: number,
): void {
  if (!url || !width) return

  const key = `${url}|${width}`
  if (seen.has(key)) return

  seen.add(key)
  srcsetParts.push(`${url} ${width}w`)
}

/**
 * Convert absolute URL to relative path for proxying
 */
function toRelativeUrl(url: string): string {
  if (!url) return ''
  // Strip any domain to make it relative (e.g., https://galen.green/api/media/... → /api/media/...)
  try {
    const parsed = new URL(url, 'http://localhost')
    return parsed.pathname
  } catch {
    return url
  }
}

// The original upload is only ever served when it is small. Camera originals and
// panoramas are often 10–40 MB, so a missing generated size must never fall back to them.
const MAX_ORIGINAL_BYTES = 1_500_000
const MAX_ORIGINAL_DIMENSION = 2560

type MediaLike = {
  filesize?: number
  height?: number
  sizes?: Record<string, { url?: string; width?: number } | undefined>
  url?: string
  width?: number
}

/**
 * Whether the original upload is small enough to send to a browser
 */
function isOriginalSafe(media: MediaLike): boolean {
  if (!media.url) return false
  if (typeof media.filesize === 'number') return media.filesize <= MAX_ORIGINAL_BYTES
  const longSide = Math.max(media.width || 0, media.height || 0)
  return longSide > 0 && longSide <= MAX_ORIGINAL_DIMENSION
}

/**
 * The original's URL, or '' when the original is too big to serve
 */
function getSafeOriginalUrl(media: MediaLike): string {
  return isOriginalSafe(media) ? toRelativeUrl(media.url || '') : ''
}

/**
 * Whether a media item has anything we're willing to show (a generated size, or a small original)
 */
export function hasUsableImage(media: MediaLike | undefined): boolean {
  if (!media) return false
  return WEBP_SIZES.some((size) => media.sizes?.[size]?.url) || isOriginalSafe(media)
}

/**
 * Get the URL for a media item, optionally at a specific size
 * Always returns a relative URL for proxying.
 * If that size wasn't generated, uses the nearest generated WebP size instead,
 * and only falls back to the original when it's small; otherwise returns ''.
 */
export function getImageUrl(media: MediaLike | undefined, size?: AllImageSizeName): string {
  if (!media) return ''

  if (size && media.sizes?.[size]?.url) {
    return toRelativeUrl(media.sizes[size].url || '')
  }

  const generated = WEBP_SIZES.map((name) => ({ name, url: media.sizes?.[name]?.url }))
    .filter((entry): entry is { name: ImageSizeName; url: string } => Boolean(entry.url))

  if (generated.length > 0) {
    const wanted = size ? WEBP_SIZES.indexOf(size.replace(/-avif$/, '') as ImageSizeName) : -1
    // Prefer the smallest generated size at or above the one asked for, else the largest
    const atOrAbove =
      wanted >= 0 ? generated.find((entry) => WEBP_SIZES.indexOf(entry.name) >= wanted) : undefined
    const pick = atOrAbove ?? generated[generated.length - 1]
    return pick ? toRelativeUrl(pick.url) : ''
  }

  return getSafeOriginalUrl(media)
}

/**
 * Generate srcset string for responsive images (WebP format)
 * @param media - Media object with sizes
 * @param sizes - Array of size names to include (defaults to all responsive sizes)
 * @returns srcset string like "url-sm.webp 480w, url-md.webp 768w, ..."
 */
export function getImageSrcset(
  media: Media | undefined,
  sizes: ImageSizeName[] = RESPONSIVE_SIZES,
): string {
  if (!media?.sizes) return ''

  const srcsetParts: string[] = []
  const seen = new Set<string>()

  for (const size of sizes) {
    const sizeData = media.sizes[size]
    if (sizeData?.url) {
      const url = toRelativeUrl(sizeData.url)
      const width = getSizeWidth(media, size, sizeData)
      appendSrcsetPart(srcsetParts, seen, url, width)
    }
  }

  const fullSize = media.sizes.full
  if (fullSize?.url) {
    appendSrcsetPart(
      srcsetParts,
      seen,
      toRelativeUrl(fullSize.url),
      getSizeWidth(media, 'full', fullSize),
    )
  } else if (isOriginalSafe(media)) {
    appendSrcsetPart(srcsetParts, seen, toRelativeUrl(media.url), media.width)
  }

  return srcsetParts.join(', ')
}

/**
 * Generate srcset string for AVIF format
 * @param media - Media object with sizes
 * @param sizes - Array of base size names to include (defaults to all responsive sizes)
 * @returns srcset string like "url-sm-avif.avif 480w, url-md-avif.avif 768w, ..."
 */
export function getImageSrcsetAvif(
  media: Media | undefined,
  sizes: ImageSizeName[] = RESPONSIVE_SIZES,
): string {
  if (!media?.sizes) return ''

  const srcsetParts: string[] = []
  const seen = new Set<string>()

  for (const size of sizes) {
    const avifSize = toAvifSize(size)
    if (!avifSize) continue

    const sizeData = media.sizes[avifSize]
    if (sizeData?.url) {
      const url = toRelativeUrl(sizeData.url)
      const width = getSizeWidth(media, size, sizeData)
      appendSrcsetPart(srcsetParts, seen, url, width)
    }
  }

  const fullAvif = media.sizes['full-avif']
  if (fullAvif?.url) {
    appendSrcsetPart(srcsetParts, seen, toRelativeUrl(fullAvif.url), fullAvif.width || media.width)
  }

  return srcsetParts.join(', ')
}

export function getBestImageUrlForWidth(media: Media | undefined, targetWidth: number): string {
  if (!media) return ''

  return getBestImageUrlForWidthAndFormat(media, targetWidth, 'webp')
}

export function getBestImageUrlForWidthAndFormat(
  media: Media | undefined,
  targetWidth: number,
  format: 'webp' | 'avif',
): string {
  if (!media) return ''

  const availableSizes = (format === 'avif' ? AVIF_SIZES : WEBP_SIZES)
    .map((size) => {
      const sizeData = media.sizes?.[size]
      if (!sizeData?.url) return null

      const width =
        size.endsWith('-avif') && size !== 'full-avif'
          ? getSizeWidth(media, size.replace(/-avif$/, '') as ImageSizeName, sizeData)
          : size === 'full-avif'
            ? sizeData.width || media.width
            : getSizeWidth(media, size as ImageSizeName, sizeData)

      return {
        url: toRelativeUrl(sizeData.url),
        width,
      }
    })
    .filter((entry): entry is { url: string; width: number } => Boolean(entry?.url && entry.width))
    .sort((a, b) => a.width - b.width)

  const bestMatch = availableSizes.find((entry) => entry.width >= targetWidth)
  if (bestMatch) return bestMatch.url

  // Only the WebP lookup falls back to the original (and only a small one), so an
  // AVIF miss lets the caller try WebP instead
  return (
    availableSizes[availableSizes.length - 1]?.url ||
    (format === 'webp' ? getSafeOriginalUrl(media) : '')
  )
}

/**
 * Get both AVIF and WebP srcsets for use in <picture> element
 */
export function getImageSrcsets(
  media: Media | undefined,
  sizes: ImageSizeName[] = RESPONSIVE_SIZES,
): { avif: string; webp: string } {
  return {
    avif: getImageSrcsetAvif(media, sizes),
    webp: getImageSrcset(media, sizes),
  }
}

/**
 * Generate common sizes attribute patterns for responsive images
 */
export const imageSizesPresets = {
  // Full width on mobile, constrained on larger screens
  fullWidth: '100vw',
  // Card/thumbnail: full width mobile, half on tablet, fixed on desktop
  card: '(max-width: 480px) 100vw, (max-width: 768px) 50vw, 400px',
  // Hero image: always full viewport width
  hero: '100vw',
  // Gallery thumbnail
  galleryThumb: '(max-width: 480px) 50vw, (max-width: 768px) 33vw, 200px',
  // Photo grid: responsive columns
  photoGrid: '(max-width: 480px) 100vw, (max-width: 768px) 50vw, (max-width: 1024px) 33vw, 400px',
  // Profile/avatar
  avatar: '(max-width: 768px) 280px, 400px',
} as const

export type ImageSizesPreset = keyof typeof imageSizesPresets

/**
 * Get all available image URLs from a media object (all sizes + original)
 * Useful for preloading
 */
export function getAllImageUrls(media: Media | undefined): string[] {
  if (!media) return []

  const urls = new Set<string>()

  // Add all size URLs
  if (media.sizes) {
    for (const size of Object.values(media.sizes)) {
      if (size?.url) {
        urls.add(toRelativeUrl(size.url))
      }
    }
  }

  // Add original URL, only when it's small
  const originalUrl = getSafeOriginalUrl(media)
  if (originalUrl) {
    urls.add(originalUrl)
  }

  return Array.from(urls)
}

export interface FormatDateOptions {
  /** Include short weekday (e.g., "Thu, 16 Jan 2026") */
  includeWeekday?: boolean
  /** Use long month name (e.g., "January" instead of "Jan") */
  longMonth?: boolean
}

/**
 * Format a date string for display
 * @param dateString - ISO date string to format
 * @param options - Formatting options
 */
export function formatDate(dateString: string, options?: FormatDateOptions): string {
  const formatOptions: Intl.DateTimeFormatOptions = {
    day: 'numeric',
    month: options?.longMonth ? 'long' : 'short',
    year: 'numeric',
  }

  if (options?.includeWeekday) {
    formatOptions.weekday = 'short'
  }

  return new Date(dateString).toLocaleDateString('en-NZ', formatOptions)
}

/**
 * Composable that returns media utilities
 */
export function useMedia() {
  return {
    getImageUrl,
    hasUsableImage,
    getImageSrcset,
    getImageSrcsetAvif,
    getImageSrcsets,
    getBestImageUrlForWidth,
    getBestImageUrlForWidthAndFormat,
    getAllImageUrls,
    imageSizesPresets,
    formatDate,
  }
}
