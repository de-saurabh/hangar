import type { Prefs } from '@hangar/shared'
import type { AppOptions } from '../app.js'
import { loadConfig, RepoError } from '../config.js'
import type { ApprovalTracker } from '../approvals.js'
import type { LiveStore } from '../live.js'
import type { SessionIndex } from '../sessions.js'
import { claudeHome } from '../sources/settings.js'

/** What every route group needs: the options, the long-lived stores, and a few lookups. */
export interface AppContext {
  opts: AppOptions
  sessions: SessionIndex
  live: LiveStore
  approvals: ApprovalTracker
  /** Claude Code's config dir. Looked up per call so CLAUDE_CONFIG_DIR changes are seen. */
  home: () => string
  /** Push saved alert timing prefs into the live store. */
  applyAlertPrefs: (p: Prefs) => void
}

export const homeOf = (opts: AppOptions): string => opts.claudeHome ?? claudeHome()

/** The registered repo with this id, or a 404. */
export async function requireRepo(id: unknown) {
  const repo = (await loadConfig()).repos.find((r) => r.id === id)
  if (!repo) throw new RepoError('Repo not found', 404)
  return repo
}
