import { computed, onMounted, onUnmounted } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import type { LinkedSection } from '@/router'

/**
 * The URL of one project or blog post: /projects/<slug> or /blog/<slug>.
 */
export function itemPath(section: LinkedSection, slug: string): string {
  return `/${section}/${encodeURIComponent(slug)}`
}

/**
 * The slug in the current route for this section, if any.
 */
export function useRouteSlug(section: LinkedSection) {
  const route = useRoute()
  return computed(() => {
    const slug = route.params.slug
    return route.params.section === section && typeof slug === 'string' && slug ? slug : null
  })
}

/**
 * Composable for path-based deep links to content items.
 *
 * Opening an item changes the URL to /<section>/<slug> (without a new history entry,
 * as the old #<section>/<slug> links did), and loading or refreshing that URL opens it.
 * Old #<section>/<slug> links are redirected to the new path.
 */
export function useDeepLink<T extends { id: string; slug: string }>(
  section: LinkedSection,
  items: () => T[],
) {
  const router = useRouter()
  const slug = useRouteSlug(section)
  const legacyPrefix = `#${section}/`

  const selectedId = computed(() => {
    if (!slug.value) return null
    return items().find((item) => item.slug === slug.value)?.id ?? null
  })

  const open = (id: string) => {
    const item = items().find((i) => i.id === id)
    if (item) {
      void router.replace(itemPath(section, item.slug))
    }
  }

  const close = () => {
    // Back to the page, with the section hash so the scroll anchor still works
    void router.replace({ path: '/', hash: `#${section}` })
  }

  // Old links: /#projects/<slug> → /projects/<slug>
  const redirectLegacyHash = () => {
    const hash = window.location.hash
    if (hash.startsWith(legacyPrefix) && hash.length > legacyPrefix.length) {
      const legacySlug = decodeURIComponent(hash.slice(legacyPrefix.length))
      void router.replace(itemPath(section, legacySlug))
    }
  }

  onMounted(() => {
    redirectLegacyHash()
    window.addEventListener('hashchange', redirectLegacyHash)
  })

  onUnmounted(() => {
    window.removeEventListener('hashchange', redirectLegacyHash)
  })

  return { selectedId, open, close }
}
