import type { Express } from 'express'
import {
  buildStuck,
  buildUsageInsights,
  localDateKey,
  type InsightsSummary,
  type ShippedItem,
  type UsageInsightsResponse,
} from '@hangar/shared'
import { AllowlistError, applyAdd, isAllowed, previewAdd, targetPath, type AllowTarget } from '../../allowlist.js'
import { loadConfig, RepoError } from '../../config.js'
import { buildDashboard } from '../../dashboard.js'
import { StaleTokenError } from '../../settingsWrite.js'
import { withRepo } from '../../sessions.js'
import { recentCommits } from '../../sources/gitHistory.js'
import type { AppContext } from '../context.js'

/** The Dashboard's numbers and the Insights page: spend, stuck sessions, what shipped, allowlist suggestions. */
export function insightsRoutes(app: Express, { sessions, live, approvals, home }: AppContext): void {
  app.get('/api/dashboard', async (_req, res) => {
    res.set('Cache-Control', 'no-store').json(await buildDashboard({ index: sessions, live, claudeHome: home() }))
  })

  app.get('/api/insights/usage', async (req, res) => {
    await sessions.refresh()
    const config = await loadConfig()
    const days = Math.min(90, Math.max(1, Number.parseInt(String(req.query.days ?? '14'), 10) || 14))
    const usage = buildUsageInsights(sessions.usageInputs(config.repos), days)
    const budget = config.prefs.dailyBudgetUSD
    const todayCost = usage.days.find((d) => d.date === localDateKey(new Date()))?.cost ?? 0
    const body: UsageInsightsResponse = { ...usage, budget: { dailyBudgetUSD: budget, todayCost, over: budget !== null && todayCost > budget } }
    res.set('Cache-Control', 'no-store').json(body)
  })

  app.get('/api/insights/summary', async (_req, res) => {
    await sessions.refresh()
    const { repos } = await loadConfig()
    const windowDays = 14
    const since = Date.now() - windowDays * 24 * 60 * 60_000
    const recent = sessions
      .summaries()
      .filter((s) => s.lastEventAt && Date.parse(s.lastEventAt) >= since)
      .map((s) => withRepo(s, repos))

    const stuck = buildStuck(recent.map((s) => ({ id: s.id, repoName: s.repoName, failures: s.failures, ...(s.contextTokens !== undefined ? { contextTokens: s.contextTokens } : {}), ...(s.contextWindow ? { contextWindow: s.contextWindow } : {}) })))

    // Shipped: last 7 days. Registered repos get commits too; other sessions are listed by repo name.
    const weekAgo = Date.now() - 7 * 24 * 60 * 60_000
    const names = new Map<string, ShippedItem>()
    const entry = (repoName: string) => names.get(repoName) ?? names.set(repoName, { repoName, sessions: [], commits: [] }).get(repoName)!
    for (const s of recent) {
      if (s.lastEventAt && Date.parse(s.lastEventAt) >= weekAgo && s.titleSource !== 'none') entry(s.repoName).sessions.push(s.title)
    }
    await Promise.all(
      repos.map(async (r) => {
        const commits = await recentCommits(r.path, { sinceDays: 7, limit: 8 })
        if (commits.length > 0) entry(r.name).commits.push(...commits.map((c) => ({ commit: c.commit, subject: c.subject })))
      }),
    )
    const body: InsightsSummary = { windowDays, stuck, shipped: [...names.values()].filter((x) => x.sessions.length + x.commits.length > 0) }
    res.set('Cache-Control', 'no-store').json(body)
  })

  app.get('/api/insights/allowlist', async (_req, res) => {
    const { repos } = await loadConfig()
    const all = await approvals.suggestions(repos, () => false)
    const kept = []
    for (const s of all) {
      const sc = s.scope
      const repo = sc === 'global' ? undefined : repos.find((r) => r.id === sc.repoId)
      if (!(await isAllowed(home(), s.rule, repo))) kept.push(s)
    }
    res.set('Cache-Control', 'no-store').json({ suggestions: kept })
  })

  const resolveAllow = async (rule: unknown, scope: unknown, repoId: unknown): Promise<{ rule: string; path: string }> => {
    if (typeof rule !== 'string' || (scope !== 'global' && scope !== 'repo')) throw new RepoError('Body must be { "rule": string, "scope": "global" | "repo", "repoId"?: string }', 400)
    let target: AllowTarget = { scope: 'global' }
    if (scope === 'repo') {
      const repo = (await loadConfig()).repos.find((r) => r.id === repoId)
      if (!repo) throw new RepoError('Repo not found', 404)
      target = { scope: 'repo', repo }
    }
    return { rule, path: targetPath(home(), target) }
  }

  /** Diff of adding one allow rule. Read-only. */
  app.post('/api/insights/allowlist/preview', async (req, res) => {
    const b = (req.body ?? {}) as Record<string, unknown>
    const { rule, path } = await resolveAllow(b.rule, b.scope, b.repoId)
    try {
      res.set('Cache-Control', 'no-store').json(await previewAdd(path, rule))
    } catch (e) {
      if (e instanceof AllowlistError) throw new RepoError(e.message, 422)
      throw e
    }
  })

  /** Writes the rule; needs the token of the preview the user saw. Backs the file up first. */
  app.post('/api/insights/allowlist/apply', async (req, res) => {
    const b = (req.body ?? {}) as Record<string, unknown>
    if (typeof b.token !== 'string') throw new RepoError('Body must include the preview token', 400)
    const { rule, path } = await resolveAllow(b.rule, b.scope, b.repoId)
    try {
      res.json(await applyAdd(path, rule, b.token))
    } catch (e) {
      if (e instanceof StaleTokenError) throw new RepoError(e.message, 409)
      if (e instanceof AllowlistError) throw new RepoError(e.message, 422)
      throw e
    }
  })
}
