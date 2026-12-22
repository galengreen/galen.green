import type { GlobalConfig } from 'payload'
import { isAuthenticated } from '../access/isAuthenticated'

export const GitHubStats: GlobalConfig = {
  slug: 'github-stats',
  label: 'GitHub Stats',
  admin: {
    description: "Cached GitHub contribution data. Refreshed from GitHub's public contributions page when a visit finds it over an hour old; no token needed.",
  },
  access: {
    read: () => true,
    update: isAuthenticated,
  },
  fields: [
    {
      name: 'username',
      type: 'text',
      required: true,
      admin: {
        description: 'Your GitHub username',
      },
    },
    {
      name: 'contributionGraph',
      type: 'json',
      admin: {
        description: 'Contribution data for the graph (auto-populated)',
      },
    },
    {
      name: 'currentStreak',
      type: 'number',
      admin: {
        description: 'Current consecutive days with contributions',
      },
    },
    {
      name: 'longestStreak',
      type: 'number',
      admin: {
        description: 'Longest streak of consecutive contribution days',
      },
    },
    {
      name: 'totalContributions',
      type: 'number',
      admin: {
        description: 'Total contributions in the last year',
      },
    },
    {
      name: 'lastUpdated',
      type: 'date',
      admin: {
        description: 'When this data was last fetched from GitHub',
      },
    },
  ],
}
