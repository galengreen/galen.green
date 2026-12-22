<script setup lang="ts">
import { computed, onMounted, provide, ref } from 'vue'
import { RouterView } from 'vue-router'
import ViewportFrame from '@/components/layout/ViewportFrame.vue'
import NavBar from '@/components/layout/NavBar.vue'
import LoadingScreen from '@/components/ui/LoadingScreen.vue'
import { useImagePreloader } from '@/composables/useImagePreloader'
import { useSiteSettingsData } from '@/composables/useSiteSettingsData'
import { getBestImageUrlForWidth, getBestImageUrlForWidthAndFormat } from '@/composables/useMedia'
import type { Media } from '@/types'

const { criticalImagesLoaded, preloadCritical } = useImagePreloader()
const { siteSettings, loadingMessages, loadSiteSettings } = useSiteSettingsData()

// The page is prerendered, so never hide it for long: show the loading screen until
// the hero images are in, or LOADING_SCREEN_MAX_MS has passed, whichever comes first.
const LOADING_SCREEN_MAX_MS = 1000
const loadingTimedOut = ref(false)
onMounted(() => {
  setTimeout(() => {
    loadingTimedOut.value = true
  }, LOADING_SCREEN_MAX_MS)
})

const showLoading = computed(
  () => !import.meta.env.SSR && !criticalImagesLoaded.value && !loadingTimedOut.value,
)

/**
 * Get the best image URL to preload based on viewport width
 * Matches the browser's srcset selection logic
 */
function getBestImageUrl(media: Media): string {
  if (typeof window === 'undefined') {
    return getBestImageUrlForWidth(media, 1400)
  }

  const width = window.innerWidth
  const dpr = window.devicePixelRatio || 1
  const targetWidth = width * dpr

  const avifUrl = getBestImageUrlForWidthAndFormat(media, targetWidth, 'avif')
  if (avifUrl) {
    return avifUrl
  }

  return getBestImageUrlForWidth(media, targetWidth)
}

const preloadHeroImages = async () => {
  const settings = await loadSiteSettings()
  const heroUrls: string[] = []

  // Only the theme on screen; the other theme's background loads when it's needed
  // (same rule as useTheme's initTheme: saved choice, else the system setting)
  const savedTheme = typeof window !== 'undefined' ? localStorage.getItem('theme') : null
  const prefersDark = savedTheme
    ? savedTheme === 'dark'
    : typeof window !== 'undefined' && window.matchMedia('(prefers-color-scheme: dark)').matches
  const background = prefersDark ? settings?.heroBackground?.dark : settings?.heroBackground?.light

  if (background) {
    heroUrls.push(getBestImageUrl(background))
  }

  await preloadCritical(heroUrls)
}

void preloadHeroImages()

// Provide site settings and preloader state to child components
provide('siteSettings', siteSettings)
</script>

<template>
  <!-- Loading screen (until critical images loaded) -->
  <LoadingScreen :visible="showLoading" :messages="loadingMessages" />

  <ViewportFrame>
    <NavBar />
    <RouterView v-slot="{ Component }">
      <transition name="page" mode="out-in">
        <component :is="Component" />
      </transition>
    </RouterView>
  </ViewportFrame>
</template>
