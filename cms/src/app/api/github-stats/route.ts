import { NextResponse } from 'next/server'
import { getPayload } from 'payload'
import config from '@payload-config'
import { getAllowedOrigins } from '@/lib/cors'
import { calculateStreaks, fetchContributionCalendar } from '@/lib/githubContributions'

const { productionOrigins, DEFAULT_FRONTEND_URL } = getAllowedOrigins()
const allowedOrigins = new Set(productionOrigins)

/** Stored data older than this is refreshed from GitHub on the next read. */
const MAX_AGE_MS = 60 * 60 * 1000
/** After a failed refresh, wait this long before trying GitHub again. */
const RETRY_AFTER_MS = 10 * 60 * 1000

const getCorsHeaders = (request: Request) => {
  const origin = request.headers.get('origin')
  const allowOrigin = origin && allowedOrigins.has(origin) ? origin : DEFAULT_FRONTEND_URL

  return {
    'Access-Control-Allow-Origin': allowOrigin,
    'Access-Control-Allow-Methods': 'GET, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    Vary: 'Origin',
  }
}

// Handle preflight requests
export async function OPTIONS(request: Request) {
  return new NextResponse(null, { status: 204, headers: getCorsHeaders(request) })
}

type Payload = Awaited<ReturnType<typeof getPayload>>
type Stats = Awaited<ReturnType<Payload['findGlobal']>>

// One refresh at a time per process, and no hammering GitHub while it's failing.
let refreshing: Promise<Stats | null> | null = null
let lastFailureAt = 0

const isStale = (stats: Stats) => {
  const lastUpdated = typeof stats.lastUpdated === 'string' ? Date.parse(stats.lastUpdated) : NaN
  return (
    !stats.contributionGraph ||
    !Number.isFinite(lastUpdated) ||
    Date.now() - lastUpdated > MAX_AGE_MS
  )
}

/** Fetches fresh data and stores it. Returns null (and stores nothing) on any failure. */
async function refresh(payload: Payload, username: string): Promise<Stats | null> {
  try {
    const calendar = await fetchContributionCalendar(username)
    const streaks = calculateStreaks(calendar.weeks)
    return await payload.updateGlobal({
      slug: 'github-stats',
      data: {
        contributionGraph: calendar.weeks,
        totalContributions: calendar.totalContributions,
        currentStreak: streaks.current,
        longestStreak: streaks.longest,
        lastUpdated: new Date().toISOString(),
      },
    })
  } catch (error) {
    lastFailureAt = Date.now()
    console.error('GitHub stats refresh failed, serving last good data:', error)
    return null
  }
}

// GET: stored stats, refreshed from GitHub's public contributions page when over an hour old
export async function GET(request: Request) {
  const headers = getCorsHeaders(request)
  try {
    const payload = await getPayload({ config })
    let stats = await payload.findGlobal({ slug: 'github-stats' })

    const canRetry = Date.now() - lastFailureAt > RETRY_AFTER_MS
    if (stats.username && isStale(stats) && (refreshing || canRetry)) {
      refreshing ??= refresh(payload, stats.username).finally(() => {
        refreshing = null
      })
      stats = (await refreshing) ?? stats
    }

    return NextResponse.json(stats, { headers })
  } catch (error) {
    console.error('Failed to get GitHub stats:', error)
    return NextResponse.json({ error: 'Failed to retrieve stats' }, { status: 500, headers })
  }
}
