import type { Express } from 'express'
import { effectiveSettings, extractDirectives, lintMemory, reviewPermissions, type KnowMemoryResponse, type KnowRulesResponse } from '@hangar/shared'
import { loadConfig } from '../../config.js'
import { read as readAutoMemory } from '../../sources/autoMemory.js'
import { readForLint as readMemoryForLint, readText as readMemoryText } from '../../sources/claudeMd.js'
import { read as readSettings } from '../../sources/settings.js'
import { requireRepo, type AppContext } from '../context.js'

/** "Know your Claude": what Claude remembers, and the rules you have set, with checks on both. All read-only. */
export function knowRoutes(app: Express, { sessions, home }: AppContext): void {
  app.get('/api/know/memory', async (_req, res) => {
    await sessions.refresh()
    const { repos } = await loadConfig()
    const body: KnowMemoryResponse = { projects: await readAutoMemory(home(), sessions.projectCwds(), repos) }
    res.set('Cache-Control', 'no-store').json(body)
  })

  app.get('/api/know/instruction', async (req, res) => {
    const repo = await requireRepo(req.query.repoId)
    const path = typeof req.query.path === 'string' ? req.query.path : ''
    const text = await readMemoryText({ claudeHome: home(), repoPath: repo.path }, path)
    if (text === undefined) {
      res.status(404).json({ error: 'File not found' })
      return
    }
    res.set('Cache-Control', 'no-store').json({ text })
  })

  app.get('/api/know/rules', async (req, res) => {
    const repo = await requireRepo(req.query.repoId)
    const layers = await readSettings({ claudeHome: home(), repoPath: repo.path })
    const permissions = effectiveSettings(layers).permissions
    const files = await readMemoryForLint({ claudeHome: home(), repoPath: repo.path })
    const body: KnowRulesResponse = {
      permissions,
      directives: extractDirectives(files),
      findings: reviewPermissions(permissions),
      instructionFindings: lintMemory({ files, exists: () => true }).filter((f) => f.rule === 'conflict' || f.rule === 'duplicate'),
    }
    res.set('Cache-Control', 'no-store').json(body)
  })
}
