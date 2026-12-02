import type { Express } from 'express'
import { agentStatus, type AgentsOverview, type AgentsResponse, type AgentsSummary, type SessionDetail } from '@hangar/shared'
import { loadConfig, RepoError } from '../../config.js'
import { withRepo } from '../../sessions.js'
import type { AppContext } from '../context.js'

/** How many of the newest sessions the Agents tab looks through. */
const MAX_AGENT_SESSIONS = 60

export function sessionRoutes(app: Express, { sessions, live }: AppContext): void {
  app.get('/api/sessions', async (req, res) => {
    await sessions.refresh()
    const { repos } = await loadConfig()
    const q = typeof req.query.q === 'string' ? req.query.q.slice(0, 200) : ''
    let list = sessions.summaries()
    if (q.trim()) {
      const rank = new Map(sessions.search(q).map((id, i) => [id, i]))
      list = list.filter((s) => rank.has(s.id)).sort((a, b) => (rank.get(a.id) ?? 0) - (rank.get(b.id) ?? 0))
    }
    res.json(list.map((s) => withRepo(s, repos)))
  })

  // Agent counts for the sessions that are live right now, for the Dashboard cards.
  app.get('/api/agents/summary', async (_req, res) => {
    const body: AgentsSummary = {}
    for (const l of live.snapshot()) {
      if (l.status === 'finished') continue
      const agents = await sessions.agents(l.sessionId)
      if (agents?.length) body[l.sessionId] = { running: agents.filter((a) => agentStatus(a, true) === 'running').length, total: agents.length }
    }
    res.set('Cache-Control', 'no-store').json(body)
  })

  // Every recent session that started agents, newest first, for the Agents tab.
  app.get('/api/agents', async (_req, res) => {
    await sessions.refresh()
    const { repos } = await loadConfig()
    const liveIds = new Set(live.snapshot().filter((l) => l.status !== 'finished').map((l) => l.sessionId))
    const body: AgentsOverview = { sessions: [] }
    for (const summary of sessions.summaries().slice(0, MAX_AGENT_SESSIONS)) {
      const agents = await sessions.agents(summary.id)
      if (!agents?.length) continue
      const s = withRepo(summary, repos)
      body.sessions.push({ sessionId: s.id, title: s.title, repoName: s.repoName, ...(s.lastEventAt ? { lastEventAt: s.lastEventAt } : {}), live: liveIds.has(s.id), agents: agents.map((a) => ({ ...a, events: [] })) })
    }
    res.set('Cache-Control', 'no-store').json(body)
  })

  app.get('/api/sessions/:id/agents', async (req, res) => {
    const agents = await sessions.agents(String(req.params.id))
    if (!agents) throw new RepoError('Session not found', 404)
    const body: AgentsResponse = { agents }
    res.set('Cache-Control', 'no-store').json(body)
  })

  app.get('/api/sessions/:id', async (req, res) => {
    const d = await sessions.detail(String(req.params.id))
    if (!d) throw new RepoError('Session not found', 404)
    const { repos } = await loadConfig()
    const body: SessionDetail = {
      session: withRepo(d.summary, repos),
      events: d.events,
      eventsTruncated: d.eventsTruncated,
      files: d.files,
      tasks: d.tasks,
    }
    res.set('Cache-Control', 'no-store').json(body)
  })
}
