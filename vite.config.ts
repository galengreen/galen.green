import { writeFileSync } from 'node:fs'
import { fileURLToPath, URL } from 'node:url'

import { defineConfig, loadEnv } from 'vite'
import vue from '@vitejs/plugin-vue'
import vueJsx from '@vitejs/plugin-vue-jsx'
import vueDevTools from 'vite-plugin-vue-devtools'
import type {} from 'vite-ssg' // adds ssgOptions to Vite's config type

const SITE_URL = 'https://galen.green'

interface CmsItem {
  slug?: string
  date?: string
  updatedAt?: string
}

/**
 * Pages to prerender besides /: one per featured project and published blog post,
 * read from the CMS at build time. If the CMS can't be reached, only / is built
 * (the other URLs still work, rendered in the browser).
 */
async function fetchItemRoutes(cmsOrigin: string): Promise<{ path: string; lastmod?: string }[]> {
  const get = async (query: string): Promise<CmsItem[]> => {
    const response = await fetch(`${cmsOrigin}/api/${query}`)
    if (!response.ok) throw new Error(`${response.status} ${response.statusText} for ${query}`)
    return ((await response.json()) as { docs: CmsItem[] }).docs
  }

  try {
    const [projects, posts] = await Promise.all([
      get('projects?where[featured][equals]=true&limit=100&depth=0&sort=-date'),
      get('blog-posts?where[published][equals]=true&limit=100&depth=0&sort=-date'),
    ])
    const toRoute = (section: string) => (item: CmsItem) => ({
      path: `/${section}/${encodeURIComponent(item.slug || '')}`,
      lastmod: (item.updatedAt || item.date)?.slice(0, 10),
    })
    return [
      ...projects.filter((p) => p.slug).map(toRoute('projects')),
      ...posts.filter((p) => p.slug).map(toRoute('blog')),
    ]
  } catch (error) {
    console.warn(`[ssg] Couldn't list projects and posts from ${cmsOrigin}: ${error}`)
    return []
  }
}

function sitemapXml(routes: { path: string; lastmod?: string }[]): string {
  const urls = routes.map(({ path, lastmod }) =>
    [
      '  <url>',
      `    <loc>${SITE_URL}${path}</loc>`,
      ...(lastmod ? [`    <lastmod>${lastmod}</lastmod>`] : []),
      `    <changefreq>${path === '/' ? 'weekly' : 'monthly'}</changefreq>`,
      `    <priority>${path === '/' ? '1.0' : '0.7'}</priority>`,
      '  </url>',
    ].join('\n'),
  )
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ...urls,
    '</urlset>',
    '',
  ].join('\n')
}

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')
  const cmsUrl = env.CMS_URL || 'http://localhost:3000'
  const ssgCmsOrigin = (env.VITE_PAYLOAD_URL || 'http://localhost:3000').replace(/\/$/, '')
  let itemRoutes: { path: string; lastmod?: string }[] = []

  return {
    plugins: [vue(), vueJsx(), vueDevTools()],
    resolve: {
      alias: {
        '@': fileURLToPath(new URL('./src', import.meta.url)),
      },
    },
    ssgOptions: {
      // The one route is dynamic (/:section?/:slug?), so list the real pages instead
      async includedRoutes() {
        itemRoutes = await fetchItemRoutes(ssgCmsOrigin)
        return [...new Set(['/', ...itemRoutes.map((route) => route.path)])]
      },
      onFinished() {
        writeFileSync(
          fileURLToPath(new URL('./dist/sitemap.xml', import.meta.url)),
          sitemapXml([{ path: '/' }, ...itemRoutes]),
        )
      },
    },
    optimizeDeps: {
      include: ['vue', 'vue-router'],
    },
    server: {
      proxy: {
        '/api': {
          target: cmsUrl,
          changeOrigin: true,
          secure: true,
          headers: {
            'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36',
          },
        },
        '/media': {
          target: cmsUrl,
          changeOrigin: true,
          secure: true,
          headers: {
            'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36',
          },
        },
      },
    },
  }
})
