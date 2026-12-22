import type { RouteRecordRaw } from 'vue-router'
import HomeView from '../views/HomeView.vue'

/** Sections whose items have their own URL: /projects/<slug> and /blog/<slug> */
export const LINKED_SECTIONS = ['projects', 'blog'] as const
export type LinkedSection = (typeof LINKED_SECTIONS)[number]

export const routes: RouteRecordRaw[] = [
  {
    // One page: /projects/<slug> and /blog/<slug> are the home page with that
    // project or post open in its lightbox.
    path: '/:section(projects|blog)?/:slug?',
    name: 'home',
    component: HomeView,
  },
]
