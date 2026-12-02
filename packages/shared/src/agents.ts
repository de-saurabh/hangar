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
