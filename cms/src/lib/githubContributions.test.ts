import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
  calculateStreaks,
  fetchContributionCalendar,
  parseContributionsHtml,
  type ContributionWeek,
} from './githubContributions.ts'

const DAY_MS = 24 * 60 * 60 * 1000

/** Builds a page shaped like github.com/users/<name>/contributions (rows of weekdays). */
function buildPage(start: string, counts: number[], heading = true): string {
  const startMs = Date.parse(`${start}T00:00:00Z`)
  const cells = counts.map((count, i) => {
    const date = new Date(startMs + i * DAY_MS).toISOString().slice(0, 10)
    return { date, count, weekday: i % 7, week: Math.floor(i / 7) }
  })
  const label = (count: number, date: string) =>
    count === 0
      ? `No contributions on ${date}.`
      : `${count} contribution${count === 1 ? '' : 's'} on ${date}.`

  const rows: string[] = []
  const tips: string[] = []
  for (let weekday = 0; weekday < 7; weekday++) {
    const tds = cells
      .filter((cell) => cell.weekday === weekday)
      .map((cell) => {
        const id = `contribution-day-component-${weekday}-${cell.week}`
        tips.push(
          `<tool-tip id="tooltip-${id}" for="${id}" popover="manual" class="sr-only">${label(cell.count, cell.date)}</tool-tip>`,
        )
        return `<td tabindex="0" style="width: 10px" data-date="${cell.date}" id="${id}" data-level="${cell.count > 9 ? 4 : cell.count > 0 ? 1 : 0}" role="gridcell" class="ContributionCalendar-day"></td>`
      })
    rows.push(`<tr>${tds.join('\n')}</tr>`)
  }
  const legend = [0, 1, 2, 3, 4]
    .map((level) => `<td class="ContributionCalendar-day" data-level="${level}"></td>`)
    .join('')
  const total = counts.reduce((a, b) => a + b, 0)
  return [
    heading
      ? `<h2 id="js-contribution-activity-description" class="f4">\n  ${total.toLocaleString('en-US')}\n  contributions\n  in the last year\n</h2>`
      : '',
    `<table><tbody>${rows.join('\n')}</tbody></table>`,
    tips.join('\n'),
    `<table><tr>${legend}</tr></table>`,
  ].join('\n')
}

const weeksOf = (counts: number[]): ContributionWeek[] => [
  {
    contributionDays: counts.map((contributionCount, i) => ({
      date: new Date(Date.UTC(2026, 0, 4) + i * DAY_MS).toISOString().slice(0, 10),
      contributionCount,
      contributionLevel: 0,
    })),
  },
]

describe('parseContributionsHtml', () => {
  // 2025-12-21 is a Sunday; 367 days runs to 2026-12-22, like the real page.
  const counts = Array.from({ length: 367 }, (_, i) => (i % 5 === 0 ? 0 : (i * 7) % 95))
  counts[300] = 1
  counts[301] = 1234

  it('reads every day with its count, grouped into Sunday-first weeks', () => {
    const { weeks, totalContributions } = parseContributionsHtml(buildPage('2025-12-21', counts))
    const days = weeks.flatMap((week) => week.contributionDays)

    assert.equal(days.length, 367)
    assert.equal(weeks.length, 53)
    assert.equal(days[0]!.date, '2025-12-21')
    assert.equal(days.at(-1)!.date, '2026-12-22')
    assert.deepEqual(
      days.map((day) => day.contributionCount),
      counts,
    )
    assert.equal(days[300]!.contributionCount, 1)
    assert.equal(days[301]!.contributionCount, 1234)
    for (const week of weeks) {
      assert.equal(new Date(`${week.contributionDays[0]!.date}T00:00:00Z`).getUTCDay(), 0)
      assert.ok(week.contributionDays.length <= 7)
    }
    assert.equal(
      totalContributions,
      counts.reduce((a, b) => a + b, 0),
    )
  })

  it('sums the days when the heading is missing', () => {
    const { totalContributions } = parseContributionsHtml(buildPage('2025-12-21', counts, false))
    assert.equal(
      totalContributions,
      counts.reduce((a, b) => a + b, 0),
    )
  })

  it('throws rather than returning junk for a page it does not recognise', () => {
    assert.throws(() => parseContributionsHtml('<html><body>Rate limited</body></html>'))
    assert.throws(() => parseContributionsHtml(buildPage('2025-12-21', counts.slice(0, 100))))
    const noTips = buildPage('2025-12-21', counts).replace(/<tool-tip[^>]*>[^<]*<\/tool-tip>/g, '')
    assert.throws(() => parseContributionsHtml(noTips), /No contribution count/)
  })
})

describe('calculateStreaks', () => {
  it('counts the current run up to today', () => {
    assert.deepEqual(calculateStreaks(weeksOf([1, 1, 0, 2, 3, 4])), { current: 3, longest: 3 })
  })

  it('keeps the current run alive when today has nothing yet', () => {
    assert.deepEqual(calculateStreaks(weeksOf([0, 5, 5, 0])), { current: 2, longest: 2 })
  })

  it('is zero once a full day was missed', () => {
    assert.deepEqual(calculateStreaks(weeksOf([1, 1, 1, 1, 0, 0])), { current: 0, longest: 4 })
  })

  it('handles empty data', () => {
    assert.deepEqual(calculateStreaks([]), { current: 0, longest: 0 })
  })
})

describe('fetchContributionCalendar', () => {
  it('throws on an HTTP error so the caller keeps its last good data', async () => {
    const fetchImpl = (async () => new Response('nope', { status: 429 })) as typeof fetch
    await assert.rejects(fetchContributionCalendar('someone', { fetchImpl }), /429/)
  })

  it('parses a good response from the public page URL', async () => {
    let requested = ''
    const fetchImpl = (async (url: string | URL | Request) => {
      requested = String(url)
      return new Response(buildPage('2025-12-21', Array(367).fill(2)))
    }) as typeof fetch
    const { totalContributions } = await fetchContributionCalendar('galengreen', { fetchImpl })
    assert.equal(requested, 'https://github.com/users/galengreen/contributions')
    assert.equal(totalContributions, 734)
  })

  it('reads the live page', { skip: !process.env.LIVE_GITHUB }, async () => {
    const { weeks, totalContributions } = await fetchContributionCalendar(process.env.LIVE_GITHUB!)
    const days = weeks.flatMap((week) => week.contributionDays)
    console.log(
      JSON.stringify({
        totalContributions,
        days: days.length,
        first: days[0],
        last: days.slice(-7),
        streaks: calculateStreaks(weeks),
      }),
    )
    assert.ok(days.length >= 365)
  })
})
