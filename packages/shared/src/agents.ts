import type { SessionEvent, TokenTotals } from './session'

/** One subagent run inside a session, read from `<session>/subagents/agent-<id>.jsonl`. */
export interface AgentRun {
  agentId: string
  /** `general-purpose`, `Explore`, a custom agent name... */
  agentType?: string
  /** The short description the parent gave when it started the agent. */
  description?: string
  /** Id of the parent's tool call that started it. */
  toolUseId?: string
  /** 1 for agents the session started itself, higher for agents started by agents. */
  depth?: number
  /** From the agent's metadata; undefined when Claude Code did not record it. */
  finished?: boolean
  startedAt?: string
  lastEventAt?: string
  model?: string
  tokens: TokenTotals
  toolCalls: number
  /** Last thing the agent said (redacted and truncated): its answer. */
  result?: string
  events: SessionEvent[]
  /** True if `events` was cut to the newest ones. */
  eventsTruncated: boolean
}

export interface AgentsResponse {
  agents: AgentRun[]
}

/** One session that started agents, for the Agents tab. Agent `events` are left empty here; the session's agents endpoint has them. */
export interface AgentSessionGroup {
  sessionId: string
  title: string
  repoName: string
  lastEventAt?: string
  /** The session is live right now (not finished). */
  live: boolean
  agents: AgentRun[]
}

export interface AgentsOverview {
  sessions: AgentSessionGroup[]
}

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

/** Agent counts for one live session (Dashboard cards). */
export interface AgentCounts {
  running: number
  total: number
}

/** Live sessions that have agents, by session id. */
export type AgentsSummary = Record<string, AgentCounts>
