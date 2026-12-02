import { existsSync, statSync } from 'node:fs'
import { readdir, readFile, stat } from 'node:fs/promises'
import { homedir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import type { Express } from 'express'
import {
  AddRepoBodySchema,
  effectiveSettings,
  flatten,
  isInside,
  lintMemory,
  maskSensitiveValues,
  scanSecrets,
  SCOPE_PRECEDENCE,
  type DirListing,
  type RepoView,
  type SecretFinding,
  type SecretsResponse,
} from '@hangar/shared'
import { addRepo, loadConfig, removeRepo, RepoError } from '../../config.js'
import { checkServer, rawServer } from '../../mcpCheck.js'
import { read as readMemory, readForLint as readMemoryForLint } from '../../sources/claudeMd.js'
import { defaultClaudeJsonPath, read as readMcp } from '../../sources/mcp.js'
import { read as readSettings } from '../../sources/settings.js'
import { requireRepo, type AppContext } from '../context.js'

function isDirSync(p: string): boolean {
  try {
    return statSync(p).isDirectory()
  } catch {
    return false
  }
}

/** Registered repos, the folder browser used to add one, and the per-repo config views. */
export function repoRoutes(app: Express, { opts, home }: AppContext): void {
  const claudeJsonPath = () => (opts.claudeHome ? join(opts.claudeHome, '.claude.json') : defaultClaudeJsonPath())

  app.get('/api/repos', async (_req, res) => {
    const { repos } = await loadConfig()
    const views: RepoView[] = await Promise.all(
      repos.map(async (r) => ({
        ...r,
        exists: (await stat(r.path).catch(() => undefined))?.isDirectory() ?? false,
      })),
    )
    res.json(views)
  })

  // Folder browser for "Add repo": directory names only, never file contents. Loopback-only like everything else.
  app.get('/api/fs/dirs', async (req, res) => {
    const raw = typeof req.query.path === 'string' && req.query.path.trim() ? req.query.path.trim() : homedir()
    const path = resolve(raw)
    const dirents = await readdir(path, { withFileTypes: true }).catch(() => undefined)
    if (!dirents) throw new RepoError(`Can't read folder: ${path}`, 400)
    const dirs = dirents.filter((d) => !d.name.startsWith('.') && (d.isDirectory() || (d.isSymbolicLink() && isDirSync(join(path, d.name)))))
    const entries = await Promise.all(
      dirs.map(async (d) => ({
        name: d.name,
        isRepo: existsSync(join(path, d.name, '.git')) || existsSync(join(path, d.name, '.claude')),
      })),
    )
    entries.sort((a, b) => a.name.localeCompare(b.name))
    const parent = dirname(path)
    const body: DirListing = { path, ...(parent !== path && { parent }), entries }
    res.json(body)
  })

  app.post('/api/repos', async (req, res) => {
    const body = AddRepoBodySchema.safeParse(req.body)
    if (!body.success) throw new RepoError('Body must be { "path": string }', 400)
    res.status(201).json(await addRepo(body.data.path))
  })

  app.delete('/api/repos/:id', async (req, res) => {
    await removeRepo(String(req.params.id))
    res.status(204).end()
  })

  app.get('/api/repos/:id/settings', async (req, res) => {
    const repo = await requireRepo(req.params.id)
    const layers = await readSettings({ claudeHome: home(), repoPath: repo.path })
    const eff = effectiveSettings(layers)
    // Secret-looking values never leave the server unless explicitly revealed below.
    res.json({ ...eff, values: maskSensitiveValues(eff.values) })
  })

  /** Explicit "Reveal" for one masked value. Only ever called by a user click. */
  app.get('/api/repos/:id/settings/value', async (req, res) => {
    const key = typeof req.query.key === 'string' ? req.query.key : ''
    const scope = SCOPE_PRECEDENCE.find((s) => s === req.query.scope)
    if (!key || !scope) throw new RepoError('Query must include key and a valid scope', 400)
    const repo = await requireRepo(req.params.id)
    const layers = await readSettings({ claudeHome: home(), repoPath: repo.path })
    const data = layers.find((l) => l.scope === scope)?.data
    const flat = data ? flatten(data) : undefined
    if (!flat?.has(key)) throw new RepoError('Setting not found', 404)
    res.set('Cache-Control', 'no-store').json({ value: flat.get(key) })
  })

  app.get('/api/repos/:id/memory', async (req, res) => {
    const repo = await requireRepo(req.params.id)
    res.json(await readMemory({ claudeHome: home(), repoPath: repo.path }))
  })

  app.get('/api/repos/:id/lint', async (req, res) => {
    const repo = await requireRepo(req.params.id)
    const files = await readMemoryForLint({ claudeHome: home(), repoPath: repo.path })
    const findings = lintMemory({
      files,
      exists: (p, baseDir) => {
        const abs = resolve(baseDir, p)
        // Only look inside the repo: a reference like ../../etc/x is out of scope, not stale.
        return !isInside(abs, baseDir) || existsSync(abs)
      },
    })
    res.set('Cache-Control', 'no-store').json({ findings, filesChecked: files.length })
  })

  /** Where credentials sit in the files Claude Code reads for this repo. Reports file/line/kind only, never values. */
  app.get('/api/repos/:id/secrets', async (req, res) => {
    const repo = await requireRepo(req.params.id)
    const claude = home()
    const targets: { path: string; label: string; shared: boolean }[] = [
      { path: join(claude, 'settings.json'), label: '~/.claude/settings.json', shared: false },
      { path: join(claude, 'CLAUDE.md'), label: '~/.claude/CLAUDE.md', shared: false },
      { path: join(repo.path, 'CLAUDE.md'), label: `${repo.name}/CLAUDE.md`, shared: true },
      { path: join(repo.path, 'CLAUDE.local.md'), label: `${repo.name}/CLAUDE.local.md`, shared: false },
      { path: join(repo.path, '.mcp.json'), label: `${repo.name}/.mcp.json`, shared: true },
      { path: join(repo.path, '.claude', 'settings.json'), label: `${repo.name}/.claude/settings.json`, shared: true },
      { path: join(repo.path, '.claude', 'settings.local.json'), label: `${repo.name}/.claude/settings.local.json`, shared: false },
    ]
    const findings: SecretFinding[] = []
    let filesChecked = 0
    for (const t of targets) {
      try {
        if ((await stat(t.path)).size > 2_000_000) continue
        const text = await readFile(t.path, 'utf8')
        filesChecked++
        for (const h of scanSecrets(text)) findings.push({ ...h, file: t.label, shared: t.shared })
      } catch {
        // missing or unreadable: nothing to scan
      }
    }
    const body: SecretsResponse = { findings, filesChecked }
    res.set('Cache-Control', 'no-store').json(body)
  })

  app.get('/api/repos/:id/mcp', async (req, res) => {
    const repo = await requireRepo(req.params.id)
    res.json(await readMcp({ claudeJsonPath: claudeJsonPath(), repoPath: repo.path }))
  })

  /** Explicit click only: one health check of one MCP server. The only outbound request Hangar can make. */
  app.post('/api/repos/:id/mcp/check', async (req, res) => {
    const repo = await requireRepo(req.params.id)
    const b = (req.body ?? {}) as { name?: unknown; scope?: unknown }
    if (typeof b.name !== 'string' || (b.scope !== 'user' && b.scope !== 'local' && b.scope !== 'project')) throw new RepoError('Body must be { "name": string, "scope": "user" | "local" | "project" }', 400)
    const raw = await rawServer(claudeJsonPath(), repo.path, b.scope, b.name)
    if (!raw) throw new RepoError('MCP server not found', 404)
    res.set('Cache-Control', 'no-store').json(await checkServer(raw, opts.mcpFetch))
  })
}
