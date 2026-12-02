import { useQuery } from '@tanstack/react-query'
import { getRouteApi } from '@tanstack/react-router'
import { useState } from 'react'
import { agentStatus, type AgentSessionGroup } from '@hangar/shared'
import { api } from '../../api'
import { PageHeader } from '../../components/PageHeader'
import { RepoAvatar } from '../../components/RepoAvatar'
import { Tag } from '../../components/Tag'
import { timeAgo } from '../../time'
import { AgentsPanel } from './AgentsPanel'

const running = (g: AgentSessionGroup) => g.agents.filter((a) => agentStatus(a, g.live) === 'running').length

/** Every session that started subagents: who ran, what they did and what they answered. */
const route = getRouteApi('/agents')

export function AgentsPage() {
  const { session } = route.useSearch()
  const [picked, setPicked] = useState<string | undefined>(session)
  const { data, isPending, isError, error } = useQuery({ queryKey: ['agents-overview'], queryFn: api.agentsOverview, refetchInterval: 5000 })
  const groups = data?.sessions ?? []
  const selected = groups.find((g) => g.sessionId === picked) ?? groups[0]
  const detail = useQuery({
    queryKey: ['agents', selected?.sessionId],
    queryFn: () => api.agents(selected!.sessionId),
    enabled: !!selected,
    refetchInterval: selected?.live ? 3000 : false, // a running agent shows up and finishes in front of you
  })

  return (
    <div className="flex flex-col gap-4">
      <PageHeader title="Agents" subtitle="The subagents your sessions started, with what each one did and answered." />
      {isPending && <p className="m-0 text-sm text-muted">Loading…</p>}
      {isError && <p role="alert" className="m-0 text-sm text-error">Couldn't load agents: {error.message}</p>}
      {data && groups.length === 0 && <p className="m-0 text-sm text-dim">No session has started agents yet. They show up here when Claude hands work to a subagent.</p>}
      {selected && (
        <div className="grid h-[calc(100vh-240px)] min-h-[480px] grid-cols-1 overflow-hidden rounded-[14px] border border-border bg-surface-2 min-[900px]:grid-cols-[minmax(320px,400px)_minmax(0,1fr)]">
          <ul className="m-0 list-none overflow-auto p-0 min-[900px]:border-r min-[900px]:border-border">
            {groups.map((g) => {
              const on = g.sessionId === selected.sessionId
              const n = running(g)
              return (
                <li key={g.sessionId}>
                  <button
                    type="button"
                    aria-current={on ? 'true' : undefined}
                    onClick={() => setPicked(g.sessionId)}
                    className={`flex w-full cursor-pointer flex-col items-start gap-1 border-0 border-t border-border bg-transparent px-4 py-3 text-left text-text first:border-t-0 hover:bg-surface ${on ? 'bg-surface shadow-[inset_3px_0_0_var(--color-accent)]' : ''}`}
                  >
                    <span className="w-full truncate font-semibold">{g.title}</span>
                    <span className="flex flex-wrap items-center gap-2 text-xs text-muted">
                      <RepoAvatar name={g.repoName} size="sm" />
                      {g.repoName}
                      {g.lastEventAt && <span className="text-dim">· {timeAgo(g.lastEventAt)}</span>}
                      <Tag tone={n > 0 ? 'good' : 'neutral'}>{n > 0 ? `${n} running` : `${g.agents.length} agent${g.agents.length === 1 ? '' : 's'}`}</Tag>
                    </span>
                  </button>
                </li>
              )
            })}
          </ul>
          <div className="overflow-auto bg-bg p-5">
            <h2 className="m-0 mb-3 text-lg font-semibold">{selected.title}</h2>
            {detail.isPending && <p className="m-0 text-sm text-muted">Loading agents…</p>}
            {detail.isError && <p role="alert" className="m-0 text-sm text-error">Couldn't read this session's agents.</p>}
            {detail.data && <AgentsPanel agents={detail.data.agents} live={selected.live} />}
          </div>
        </div>
      )}
    </div>
  )
}
