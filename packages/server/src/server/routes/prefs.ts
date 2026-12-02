import { existsSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import type { Express } from 'express'
import { PrefsPatchSchema, type HealthResponse } from '@hangar/shared'
import { loadConfig, RepoError, saveConfig } from '../../config.js'
import type { AppContext } from '../context.js'

export function prefsRoutes(app: Express, { opts, applyAlertPrefs }: AppContext): void {
  app.get('/api/health', (_req, res) => {
    const body: HealthResponse = {
      ok: true,
      version: opts.version,
      claudeHomeFound: existsSync(join(homedir(), '.claude')),
    }
    res.json(body)
  })

  app.get('/api/prefs', async (_req, res) => {
    res.json((await loadConfig()).prefs)
  })

  app.put('/api/prefs', async (req, res) => {
    const patch = PrefsPatchSchema.safeParse(req.body)
    if (!patch.success) throw new RepoError(`Invalid setting: ${patch.error.issues[0]?.path.join('.') || 'body'}`, 400)
    const config = await loadConfig()
    config.prefs = { ...config.prefs, ...patch.data }
    await saveConfig(config)
    applyAlertPrefs(config.prefs)
    res.json(config.prefs)
  })
}
