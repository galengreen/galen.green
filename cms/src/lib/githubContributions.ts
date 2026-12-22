/**
 * Reads a GitHub user's contribution calendar from the public page
 * https://github.com/users/<username>/contributions, so no API token is needed.
 *
 * Pure parsing and streak maths live here (no Payload or Next imports) so they can be
 * tested on their own with `npm test`.
 */

export interface ContributionDay {
  date: string
  contributionCount: number
  /** GitHub's own 0-4 colour level, kept for reference */
  contributionLevel: number
}

export interface ContributionWeek {
  contributionDays: ContributionDay[]
}

export interface ContributionCalendar {
  totalContributions: number
  weeks: ContributionWeek[]
}

export interface Streaks {
  current: number
  longest: number
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/
/** A full year view has 365-371 cells; anything far short means the page changed. */
const MIN_DAYS = 300

export const contributionsUrl = (username: string) =>
  `https://github.com/users/${encodeURIComponent(username)}/contributions`

const attr = (tag: string, name: string): string | undefined => {
  const match = tag.match(new RegExp(`\\s${name}="([^"]*)"`))
  return match?.[1]
}

const parseCount = (label: string): number | null => {
  const text = label.trim()
  if (/^No contributions/i.test(text)) return 0
  const match = text.match(/^([\d,]+)\s+contributions?\b/i)
  return match ? Number(match[1]!.replace(/,/g, '')) : null
}

/**
 * Parses the contributions page HTML into weeks of days (Sunday first, oldest week first).
 * Throws if the page doesn't look like a contribution calendar, so callers never store junk.
 */
export function parseContributionsHtml(html: string): ContributionCalendar {
  // Tooltips carry the count: <tool-tip for="contribution-day-component-0-0">3 contributions on …
  const labels = new Map<string, string>()
  for (const match of html.matchAll(/<tool-tip\b([^>]*)>([^<]*)<\/tool-tip>/g)) {
    const target = attr(match[1]!, 'for')
    if (target) labels.set(target, match[2]!)
  }

  const days: ContributionDay[] = []
  for (const match of html.matchAll(/<td\b[^>]*>/g)) {
    const tag = match[0]
    if (!/class="[^"]*\bContributionCalendar-day\b/.test(tag)) continue
    const date = attr(tag, 'data-date')
    if (!date) continue // legend cells have no date
    if (!DATE_RE.test(date)) throw new Error(`Unexpected date "${date}"`)

    const id = attr(tag, 'id')
    const label = id ? labels.get(id) : undefined
    const count = label === undefined ? null : parseCount(label)
    if (count === null) throw new Error(`No contribution count for ${date}`)

    const level = Number(attr(tag, 'data-level') ?? 0)
    days.push({
      date,
      contributionCount: count,
      contributionLevel: Number.isFinite(level) ? level : 0,
    })
  }

  if (days.length < MIN_DAYS) {
    throw new Error(`Only found ${days.length} days on the contributions page`)
  }

  // The page lays cells out row by row (all Sundays, then all Mondays…); regroup into weeks.
  days.sort((a, b) => a.date.localeCompare(b.date))
  const weeks: ContributionWeek[] = []
  for (const day of days) {
    const weekday = new Date(`${day.date}T00:00:00Z`).getUTCDay()
    if (weeks.length === 0 || weekday === 0) weeks.push({ contributionDays: [] })
    weeks[weeks.length - 1]!.contributionDays.push(day)
  }

  const summed = days.reduce((sum, day) => sum + day.contributionCount, 0)
  const heading = html.match(/([\d,]+)\s+contributions?\s+in the last year/i)
  const totalContributions = heading ? Number(heading[1]!.replace(/,/g, '')) : summed

  return { totalContributions, weeks }
}

/**
 * Current streak: consecutive days with contributions ending on the last day shown, or the
 * day before it (today may simply not have any yet). Longest: longest run in the data.
 */
export function calculateStreaks(weeks: ContributionWeek[]): Streaks {
  const days = weeks
    .flatMap((week) => week.contributionDays)
    .sort((a, b) => a.date.localeCompare(b.date))

  let longest = 0
  let run = 0
  for (const day of days) {
    run = day.contributionCount > 0 ? run + 1 : 0
    longest = Math.max(longest, run)
  }

  let current = 0
  let i = days.length - 1
  if (i >= 0 && days[i]!.contributionCount === 0) i-- // today isn't over yet
  for (; i >= 0 && days[i]!.contributionCount > 0; i--) current++

  return { current, longest }
}

/** Fetches and parses the public page. Throws on any network, HTTP or parsing failure. */
export async function fetchContributionCalendar(
  username: string,
  { timeoutMs = 10_000, fetchImpl = fetch }: { timeoutMs?: number; fetchImpl?: typeof fetch } = {},
): Promise<ContributionCalendar> {
  const response = await fetchImpl(contributionsUrl(username), {
    headers: { Accept: 'text/html', 'User-Agent': 'galen.green contributions graph' },
    signal: AbortSignal.timeout(timeoutMs),
    cache: 'no-store',
  })
  if (!response.ok) throw new Error(`GitHub responded ${response.status}`)
  return parseContributionsHtml(await response.text())
}
