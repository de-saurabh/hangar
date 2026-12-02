import { agentStatus, type AgentRun, type AgentStatus } from '@hangar/shared'
import { Tag } from '../../components/Tag'
import { formatDuration, formatTokens, shortModel } from '../../format'
import { Timeline } from '../sessions/Timeline'

const DOT: Record<AgentStatus, string> = { running: 'bg-running', done: 'bg-done', stopped: 'bg-muted' }
const LABEL: Record<AgentStatus, string> = { running: 'Running', done: 'Done', stopped: 'Stopped early' }

/** The subagents a session started, newest activity visible live, each expandable to its own timeline. */
export function AgentsPanel({ agents, live }: { agents: AgentRun[]; live: boolean }) {
  return (
    <div>
      <h3 className="m-0 mb-2 text-[13px] font-semibold text-muted">Agents ({agents.length})</h3>
      <div className="flex flex-col gap-2">
        {agents.map((a) => (
          <AgentRow key={a.agentId} a={a} status={agentStatus(a, live)} />
        ))}
      </div>
    </div>
  )
}

function AgentRow({ a, status }: { a: AgentRun; status: AgentStatus }) {
  const tokens = a.tokens.input + a.tokens.output + a.tokens.cacheRead + a.tokens.cacheCreation
  const facts = [formatDuration(a.startedAt, a.lastEventAt), `${a.toolCalls} tool call${a.toolCalls === 1 ? '' : 's'}`, `~${formatTokens(tokens)} tokens`, a.model ? shortModel(a.model) : ''].filter(Boolean)
  return (
    <details open={status === 'running'} className="rounded-[9px] border border-border bg-surface">
      <summary className="flex cursor-pointer flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2.5">
        <span className={`size-2.5 shrink-0 rounded-full ${DOT[status]}`} title={LABEL[status]} />
        <span className="min-w-0 flex-1 truncate text-[13.5px] font-semibold">{a.description ?? 'Agent'}</span>
        {a.agentType && <Tag>{a.agentType}</Tag>}
        {status !== 'done' && <Tag tone={status === 'running' ? 'good' : 'neutral'}>{LABEL[status]}</Tag>}
        <span className="basis-full pl-[22px] text-xs text-muted">{facts.join(' · ')}</span>
      </summary>
      <div className="flex flex-col gap-3 border-t border-border p-3">
        {a.result && (
          <p className="m-0 text-[13.5px]">
            <span className="text-xs font-semibold text-muted">ANSWER </span>
            {a.result}
          </p>
        )}
        {a.eventsTruncated && <p className="m-0 text-xs text-waiting">Long run: showing the newest events only.</p>}
        <Timeline events={a.events} start={a.startedAt} truncated={false} height="max-h-[40vh]" />
      </div>
    </details>
  )
}
