import type { AgentRun } from '@hangar/shared'

export type AgentStatus = 'running' | 'done' | 'stopped'

/** An agent with no new output for this long is no longer counted as running. */
const QUIET_MS = 2 * 60_000

/**
 * Whether an agent is still working. Claude Code records `finished` in the
 * agent's metadata; when that is missing we fall back on recent output.
 * An unfinished agent in a session that is no longer live was cut off.
 */
export function agentStatus(a: Pick<AgentRun, 'finished' | 'lastEventAt'>, sessionLive: boolean, now: number = Date.now()): AgentStatus {
  if (a.finished === true) return 'done'
  const last = a.lastEventAt ? new Date(a.lastEventAt).getTime() : 0
  const recent = last > 0 && now - last < QUIET_MS
  if (sessionLive && recent) return 'running'
  return a.finished === false ? 'stopped' : 'done'
}
