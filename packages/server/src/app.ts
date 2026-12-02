import { existsSync } from 'node:fs'
import { join } from 'node:path'
import express from 'express'
import type { Prefs } from '@hangar/shared'
import { loadConfig } from './config.js'
import { ApprovalTracker } from './approvals.js'
import { LiveStore } from './live.js'
import type { Sender } from './notify.js'
import type { Fetcher } from './mcpCheck.js'
import { SessionIndex } from './sessions.js'
import { applyAlertTiming, sendDesktopAlerts } from './server/alerts.js'
import { homeOf, type AppContext } from './server/context.js'
import { loopbackOnly, onError } from './server/middleware.js'
import { hookIngestRoute, hookInstallRoutes } from './server/routes/hooks.js'
import { insightsRoutes } from './server/routes/insights.js'
import { knowRoutes } from './server/routes/know.js'
import { libraryRoutes } from './server/routes/library.js'
import { liveRoutes } from './server/routes/live.js'
import { prefsRoutes } from './server/routes/prefs.js'
import { repoRoutes } from './server/routes/repos.js'
import { sessionRoutes } from './server/routes/sessions.js'

export interface AppOptions {
  version: string
  /** Directory with the built web app. If missing, only the API is served. */
  webDir?: string
  /** Claude Code config dir; defaults to CLAUDE_CONFIG_DIR or ~/.claude. */
  claudeHome?: string
  /** Start background polling of the live registry. The CLI sets this; tests leave it off. */
  startLive?: boolean
  /** Override the desktop notification sender (tests). */
  sendDesktop?: Sender
  /** How long a session must stay waiting before alerts fire (ms). Tests shorten it. */
  attentionDelayMs?: number
  /** Test seam for MCP health checks. */
  mcpFetch?: Fetcher
}

/** The Express app: stores and context here, the routes in `server/routes/`. */
export function createApp(opts: AppOptions) {
  const live = new LiveStore(homeOf(opts), Date.now, opts.attentionDelayMs)
  const ctx: AppContext = {
    opts,
    live,
    sessions: new SessionIndex(homeOf(opts)),
    approvals: new ApprovalTracker(),
    home: () => homeOf(opts),
    applyAlertPrefs: (p: Prefs) => applyAlertTiming(live, opts, p),
  }
  void loadConfig().then((c) => ctx.applyAlertPrefs(c.prefs)).catch(() => undefined)
  if (opts.startLive) {
    live.start()
    sendDesktopAlerts(live, opts)
  }

  const app = express()
  app.disable('x-powered-by')
  app.use(loopbackOnly)
  hookIngestRoute(app, ctx) // before the JSON parser below: it has its own, larger one
  app.use(express.json({ limit: '100kb' }))

  prefsRoutes(app, ctx)
  repoRoutes(app, ctx)
  hookInstallRoutes(app, ctx)
  insightsRoutes(app, ctx)
  knowRoutes(app, ctx)
  libraryRoutes(app, ctx)
  liveRoutes(app, ctx)
  sessionRoutes(app, ctx)

  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'Not found' })
  })

  if (opts.webDir && existsSync(join(opts.webDir, 'index.html'))) {
    const webDir = opts.webDir
    app.use(express.static(webDir))
    // SPA fallback for client-side routes.
    app.use((req, res, next) => {
      if (req.method !== 'GET') return next()
      res.sendFile(join(webDir, 'index.html'))
    })
  }

  app.use(onError)
  return app
}
