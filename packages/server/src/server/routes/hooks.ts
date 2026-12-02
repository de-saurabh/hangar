import express, { type ErrorRequestHandler, type Express, type RequestHandler } from 'express'
import { RepoError } from '../../config.js'
import { apply as applyHooks, preview as previewHooks, SettingsParseError, StaleTokenError } from '../../hookInstall.js'
import type { AppContext } from '../context.js'

/**
 * Where Claude Code's hooks POST. Registered before the app's JSON parser:
 * payloads can carry whole file contents (Write tool input), so they get a
 * roomier one. Always answers 200 {}: Hangar must never make a hook fail.
 */
export function hookIngestRoute(app: Express, { live, approvals }: AppContext): void {
  const hookBody = express.json({ limit: '25mb', strict: false })
  const hookIngest: RequestHandler = (req, res) => {
    if (typeof req.body === 'object' && req.body !== null) {
      live.ingest(req.body)
      void approvals.ingest(req.body).catch(() => undefined)
    }
    res.json({})
  }
  // Unparseable body: still 200, so the hook shows no error.
  const hookLenient: ErrorRequestHandler = (_err, _req, res, _next) => {
    res.json({})
  }
  app.post('/api/hook', hookBody, hookIngest, hookLenient)
}

/** Install or remove Hangar's hooks in ~/.claude/settings.json (preview first). */
export function hookInstallRoutes(app: Express, { home }: AppContext): void {
  /** Preview of installing (or removing) Hangar's hooks. Read-only. */
  app.get('/api/hooks/install', async (req, res) => {
    const port = req.socket.localPort ?? 0
    try {
      res.set('Cache-Control', 'no-store').json(await previewHooks(home(), port))
    } catch (e) {
      if (e instanceof SettingsParseError) throw new RepoError(e.message, 422)
      throw e
    }
  })

  /** The only write Hangar makes to ~/.claude: needs the token of the preview the user saw. */
  app.post('/api/hooks/install', async (req, res) => {
    const body = req.body as { action?: unknown; token?: unknown } | undefined
    if ((body?.action !== 'install' && body?.action !== 'uninstall') || typeof body.token !== 'string') {
      throw new RepoError('Body must be { "action": "install" | "uninstall", "token": string }', 400)
    }
    try {
      res.json(await applyHooks(home(), req.socket.localPort ?? 0, body.action, body.token))
    } catch (e) {
      if (e instanceof StaleTokenError) throw new RepoError(e.message, 409)
      if (e instanceof SettingsParseError) throw new RepoError(e.message, 422)
      throw e
    }
  })
}
