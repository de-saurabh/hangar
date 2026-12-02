import type { Express } from 'express'
import { loadConfig, RepoError } from '../../config.js'
import { AllowlistError } from '../../allowlist.js'
import { runBackup, status as backupStatus } from '../../backup.js'
import { CopyError, planCopy, type CopyTarget } from '../../libraryCopy.js'
import { applyFiles, previewFiles, StaleTokenError } from '../../settingsWrite.js'
import { discoverFiles, discoverHooks, publicItem } from '../../sources/library.js'
import { planTemplate, TEMPLATES } from '../../templates.js'
import type { AppContext } from '../context.js'

/** Reusable commands/agents/skills/hooks, templates for new repos, and the ~/.claude backup. */
export function libraryRoutes(app: Express, { home }: AppContext): void {
  app.get('/api/library', async (_req, res) => {
    const { repos } = await loadConfig()
    const [files, hooks] = await Promise.all([discoverFiles(home(), repos), discoverHooks(home(), repos)])
    res.set('Cache-Control', 'no-store').json({ items: [...files.map(publicItem), ...hooks] })
  })

  const resolveCopy = async (b: Record<string, unknown>) => {
    if (typeof b.itemId !== 'string' || (b.scope !== 'global' && b.scope !== 'repo')) throw new RepoError('Body must be { "itemId": string, "scope": "global" | "repo", "repoId"?: string }', 400)
    const { repos } = await loadConfig()
    const item = (await discoverFiles(home(), repos)).find((i) => i.id === b.itemId)
    if (!item) throw new RepoError('Library item not found', 404)
    let target: CopyTarget = { scope: 'global' }
    if (b.scope === 'repo') {
      const repo = repos.find((r) => r.id === b.repoId)
      if (!repo) throw new RepoError('Repo not found', 404)
      target = { scope: 'repo', repo }
    }
    try {
      return await planCopy(item, home(), target)
    } catch (e) {
      if (e instanceof CopyError) throw new RepoError(e.message, e.status)
      throw e
    }
  }

  /** Diff of copying a command, agent or skill to a repo or to ~/.claude. Read-only. */
  app.post('/api/library/copy/preview', async (req, res) => {
    const edits = await resolveCopy((req.body ?? {}) as Record<string, unknown>)
    res.set('Cache-Control', 'no-store').json(await previewFiles(edits))
  })

  /** Writes the copy; needs the token of the preview the user saw. Overwritten files are backed up. */
  app.post('/api/library/copy/apply', async (req, res) => {
    const b = (req.body ?? {}) as Record<string, unknown>
    if (typeof b.token !== 'string') throw new RepoError('Body must include the preview token', 400)
    const edits = await resolveCopy(b)
    try {
      res.json(await applyFiles(edits, b.token))
    } catch (e) {
      if (e instanceof StaleTokenError) throw new RepoError(e.message, 409)
      throw e
    }
  })

  app.get('/api/templates', (_req, res) => {
    res.json({ templates: TEMPLATES.map(({ id, name, summary }) => ({ id, name, summary })) })
  })

  const resolveTemplate = async (b: Record<string, unknown>) => {
    const t = TEMPLATES.find((x) => x.id === b.templateId)
    if (!t) throw new RepoError('Template not found', 404)
    const repo = (await loadConfig()).repos.find((r) => r.id === b.repoId)
    if (!repo) throw new RepoError('Repo not found', 404)
    return planTemplate(t, repo.path)
  }

  /** Diff of applying a template to a repo. Existing files are kept; read-only. */
  app.post('/api/templates/preview', async (req, res) => {
    try {
      res.set('Cache-Control', 'no-store').json(await previewFiles(await resolveTemplate((req.body ?? {}) as Record<string, unknown>)))
    } catch (e) {
      if (e instanceof AllowlistError) throw new RepoError(e.message, 422)
      throw e
    }
  })

  app.post('/api/templates/apply', async (req, res) => {
    const b = (req.body ?? {}) as Record<string, unknown>
    if (typeof b.token !== 'string') throw new RepoError('Body must include the preview token', 400)
    try {
      res.json(await applyFiles(await resolveTemplate(b), b.token))
    } catch (e) {
      if (e instanceof StaleTokenError) throw new RepoError(e.message, 409)
      if (e instanceof AllowlistError) throw new RepoError(e.message, 422)
      throw e
    }
  })

  app.get('/api/backup', async (_req, res) => {
    res.set('Cache-Control', 'no-store').json(await backupStatus())
  })

  /** Explicit click only. Writes inside ~/.hangar/claude-backup, never to ~/.claude. */
  app.post('/api/backup/run', async (_req, res) => {
    try {
      res.json(await runBackup(home()))
    } catch (e) {
      throw new RepoError(`Backup failed${e instanceof Error && 'code' in e && e.code === 'ENOENT' ? ': git is not installed or not on PATH' : ''}.`, 422)
    }
  })
}
