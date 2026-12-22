<script setup lang="ts">
import { computed, onServerPrefetch, ref, watch, inject, type Ref } from 'vue'
import FooterSection from '@/components/sections/FooterSection.vue'
import AboutSection from '@/components/sections/AboutSection.vue'
import BlogSection from '@/components/sections/BlogSection.vue'
import ContactSection from '@/components/sections/ContactSection.vue'
import HeroSection from '@/components/sections/HeroSection.vue'
import PhotosSection from '@/components/sections/PhotosSection.vue'
import ProjectsSection from '@/components/sections/ProjectsSection.vue'
import { useHomeContent } from '@/composables/useHomeContent'
import { itemPath, useRouteSlug } from '@/composables/useDeepLink'
import { useImagePreloader } from '@/composables/useImagePreloader'
import { getImageUrl, hasUsableImage } from '@/composables/useMedia'
import { useSeo, toAbsoluteUrl } from '@/composables/useSeo'
import { api } from '@/services/payload'
import type { BlogPost, Media, Project, SeoMeta, SiteSettings } from '@/types'

// Image preloader for idle prefetch
const { prefetchOnIdle, criticalImagesLoaded } = useImagePreloader()

// Get site settings from App.vue (already fetched)
const siteSettings = inject<Ref<SiteSettings | null>>('siteSettings', ref(null))

const { about, projects, blogPosts, photos, githubStats, error, loading, loadContent } =
  useHomeContent()

// /projects/<slug> and /blog/<slug>: the item open in its lightbox
const projectSlug = useRouteSlug('projects')
const postSlug = useRouteSlug('blog')
const linkedProject = computed(
  () => projects.value.find((p) => projectSlug.value && p.slug === projectSlug.value) || null,
)
const linkedPost = computed(
  () => blogPosts.value.find((p) => postSlug.value && p.slug === postSlug.value) || null,
)

// The home page lists only the latest few. A link to an older one fetches it on its own
// and adds it to the list, so its lightbox can open. (Fetched items are kept, because a
// refresh of the lists on the client replaces the arrays.)
const fetchedProjects = new Map<string, Promise<Project | null>>()
const fetchedPosts = new Map<string, Promise<BlogPost | null>>()

async function ensureLinkedItem(): Promise<void> {
  await loadContent()
  const projectWanted = projectSlug.value
  if (projectWanted && !linkedProject.value) {
    if (!fetchedProjects.has(projectWanted)) {
      fetchedProjects.set(projectWanted, api.projects.getBySlug(projectWanted).catch(() => null))
    }
    const project = await fetchedProjects.get(projectWanted)
    if (project && !projects.value.some((p) => p.id === project.id)) {
      projects.value.push(project)
    }
  }
  const postWanted = postSlug.value
  if (postWanted && !linkedPost.value) {
    if (!fetchedPosts.has(postWanted)) {
      fetchedPosts.set(postWanted, api.blogPosts.getBySlug(postWanted).catch(() => null))
    }
    const post = await fetchedPosts.get(postWanted)
    if (post && !blogPosts.value.some((p) => p.id === post.id)) {
      blogPosts.value.push(post)
    }
  }
}

if (import.meta.env.SSR) {
  onServerPrefetch(ensureLinkedItem)
} else {
  watch(
    [projectSlug, postSlug, projects, blogPosts, () => loading.value.projects, () => loading.value.blog],
    () => {
      const wantsProject = projectSlug.value && !loading.value.projects && !linkedProject.value
      const wantsPost = postSlug.value && !loading.value.blog && !linkedPost.value
      if (wantsProject || wantsPost) void ensureLinkedItem()
    },
    { immediate: true },
  )
}

// Photos whose resizing hasn't finished (or failed) have nothing small enough to show yet
const visiblePhotos = computed(() => photos.value.filter((photo) => hasUsableImage(photo.image)))

// Only the first rows of the photo grid are worth fetching before the visitor scrolls
const PREFETCH_PHOTO_COUNT = 6

// Computed helpers for site settings
const siteName = computed(() => ({
  first: siteSettings.value?.name?.first || '',
  last: siteSettings.value?.name?.last || '',
}))

const sectionTitles = computed(() => ({
  about: siteSettings.value?.sectionTitles?.about || '',
  projects: siteSettings.value?.sectionTitles?.projects || '',
  blog: siteSettings.value?.sectionTitles?.blog || '',
  photos: siteSettings.value?.sectionTitles?.photos || '',
  contact: siteSettings.value?.sectionTitles?.contact || '',
}))

// SEO — dynamically set meta tags and Person JSON-LD from CMS data
// Use dedicated OG image if set, otherwise fall back to profile photo
const ogImageUrl = computed(() => {
  const seoImage = siteSettings.value?.seo?.ogImage
  if (seoImage) {
    return toAbsoluteUrl(getImageUrl(seoImage, 'lg'))
  }
  return toAbsoluteUrl(getImageUrl(about.value?.photo, 'lg'))
})
const personImageUrl = computed(() => toAbsoluteUrl(getImageUrl(about.value?.photo, 'lg')))

// Per-item SEO, from the fields Payload's SEO plugin fills in, else the item itself
const stripSiteName = (title?: string | null) => title?.replace(/\s*\|\s*Galen Green\s*$/, '')
const seoImageUrl = (meta: SeoMeta | undefined, fallback: Media | undefined) => {
  const image = meta?.image && typeof meta.image === 'object' ? meta.image : fallback
  return image ? toAbsoluteUrl(getImageUrl(image, 'lg')) : undefined
}
const linkedItemSeo = computed(() => {
  const project: Project | null = linkedProject.value
  if (project) {
    return {
      title: stripSiteName(project.meta?.title) || project.title,
      description: project.meta?.description || project.excerpt,
      image: seoImageUrl(project.meta, project.images?.[0]?.image),
      path: itemPath('projects', project.slug),
    }
  }
  const post: BlogPost | null = linkedPost.value
  if (post) {
    return {
      title: stripSiteName(post.meta?.title) || post.title,
      description: post.meta?.description || post.excerpt,
      image: seoImageUrl(post.meta, post.coverImage),
      path: itemPath('blog', post.slug),
    }
  }
  return null
})

useSeo({
  title: computed(() => linkedItemSeo.value?.title),
  description: computed(
    () => linkedItemSeo.value?.description || siteSettings.value?.seo?.description,
  ),
  ogImage: computed(() => linkedItemSeo.value?.image || ogImageUrl.value),
  ogType: computed(() => (linkedItemSeo.value ? 'article' : 'profile')),
  path: computed(() => linkedItemSeo.value?.path || '/'),
  socials: computed(() => siteSettings.value?.socials),
  personImage: personImageUrl,
  jobTitle: computed(() => siteSettings.value?.seo?.jobTitle),
})

// Prefetch remaining images during idle time once critical images are loaded
watch(
  [criticalImagesLoaded, projects, visiblePhotos, blogPosts],
  ([loaded]) => {
    if (!loaded) return

    // Collect all non-critical image URLs to prefetch
    const urlsToPrefetch: string[] = []

    // Project thumbnail images
    projects.value.forEach((project) => {
      if (project.images?.[0]?.image) {
        urlsToPrefetch.push(getImageUrl(project.images[0].image, 'md'))
      }
    })

    // First few photos, at the grid's medium size only (the lightbox loads its own)
    visiblePhotos.value.slice(0, PREFETCH_PHOTO_COUNT).forEach((photo) => {
      if (photo.image) {
        urlsToPrefetch.push(getImageUrl(photo.image, 'md'))
      }
    })

    // Blog post cover images
    blogPosts.value.forEach((post) => {
      if (post.coverImage) {
        urlsToPrefetch.push(getImageUrl(post.coverImage, 'md'))
      }
    })

    // Prefetch all collected URLs during idle time
    if (urlsToPrefetch.length > 0) {
      prefetchOnIdle(urlsToPrefetch)
    }
  },
  { immediate: true },
)
</script>

<template>
  <div class="home">
    <HeroSection
      :about="about"
      :first-name="siteName.first"
      :last-name="siteName.last"
      :background-image-light="siteSettings?.heroBackground?.light"
      :background-image-dark="siteSettings?.heroBackground?.dark"
      :foreground-image-light="siteSettings?.heroForeground?.light"
      :foreground-image-dark="siteSettings?.heroForeground?.dark"
    />

    <div class="page-content">
      <p v-if="error" class="page-error" role="alert">{{ error }}</p>

      <AboutSection
        :title="sectionTitles.about"
        :about="about"
        :github-stats="githubStats"
        :loading-about="loading.about"
        :loading-github="loading.github"
      />

      <ProjectsSection
        :title="sectionTitles.projects"
        :projects="projects"
        :loading="loading.projects"
      />

      <BlogSection :title="sectionTitles.blog" :posts="blogPosts" :loading="loading.blog" />

      <PhotosSection :title="sectionTitles.photos" :photos="visiblePhotos" :loading="loading.photos" />

      <ContactSection :title="sectionTitles.contact" />

      <FooterSection :name="siteSettings?.name" :socials="siteSettings?.socials" />
    </div>
  </div>
</template>

<style scoped>
.home {
  padding-top: calc(var(--navbar-height) + var(--navbar-top) + var(--space-8));
}

.page-content {
  max-width: 1000px;
  margin: 0 auto;
  padding: 0 var(--space-6);
}

.page-error {
  margin-bottom: var(--space-6);
  color: #ef4444;
  text-align: center;
}

@media (max-width: 768px) {
  .home {
    padding-top: calc(var(--navbar-height) + var(--navbar-top) + var(--space-4));
  }

  .page-content {
    padding: 0 var(--space-4);
  }
}

@media (max-width: 480px) {
  .page-content {
    padding: 0 var(--space-3);
  }
}
</style>
