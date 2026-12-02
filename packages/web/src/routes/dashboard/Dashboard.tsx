import { useQuery } from '@tanstack/react-query'
import { useCallback, useState } from 'react'
import { api } from '../../api'
import { buildBoard, LANES, withLiveOnly } from '../../board'
import { PageHeader } from '../../components/PageHeader'
import { SessionCard } from '../../components/SessionCard'
import { useLive } from '../../live'
import { HooksSetup } from '../../shell/HooksSetup'
import { useScope } from '../../scope'
import { Lane } from './Lane'
import { SessionPanel } from './SessionPanel'
import { ChangesSection, ContextSection, SpendSection, TasksSection } from './Summaries'

/** Four equal columns on wide screens, two on narrow ones. The layout never depends on the data. */
const GRID = 'grid grid-cols-2 gap-5 min-[1100px]:grid-cols-4'

const OTHER_KEY = 'hangar.showOtherFolders'

// Per-viewer preference, on by default: sessions from folders that aren't registered repos are still sessions.
const loadShowOther = (): boolean => {
  try {
    return localStorage.getItem(OTHER_KEY) !== '0'
  } catch {
    return true
  }
}

export function Dashboard() {
  const [scope] = useScope()
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [showOther, setShowOther] = useState(loadShowOther)
  const live = useLive()
  const closePanel = useCallback(() => setSelectedId(null), [])

  const sessions = useQuery({ queryKey: ['sessions', ''], queryFn: () => api.sessions(), refetchInterval: 15_000 })
  const dashboard = useQuery({ queryKey: ['dashboard'], queryFn: api.dashboard, refetchInterval: 15_000 })
  const agentCounts = useQuery({ queryKey: ['agents-summary'], queryFn: api.agentsSummary, refetchInterval: 3000 }).data
  const { data: repos = [] } = useQuery({ queryKey: ['repos'], queryFn: api.repos })

  if (sessions.isPending) return <p className="text-sm text-muted">Loading…</p>
  if (sessions.isError) return <p className="text-sm text-error">Couldn't load sessions: {sessions.error.message}</p>

  const scopeName = repos.find((r) => r.id === scope)?.name
  const inScope = <T extends { repoName: string }>(x: T) => !scopeName || x.repoName === scopeName
  const all = withLiveOnly(sessions.data, live, repos)
  const board = buildBoard(all, live, scope, showOther)
  const otherCount = showOther ? buildBoard(all, live, scope, false).hiddenOther : board.hiddenOther
  const toggleOther = () => {
    setShowOther(!showOther)
    try {
      localStorage.setItem(OTHER_KEY, showOther ? '0' : '1')
    } catch {
      // storage blocked: the choice just lasts until reload
    }
  }
  const alive = [...board.lanes.waiting, ...board.lanes.running, ...board.lanes.idle]
  const selected = all.find((s) => s.id === selectedId)

  const subtitle = scopeName
    ? `${scopeName}: ${board.lanes.waiting.length} need you, ${board.lanes.running.length} running.`
    : `Everything Claude is doing across your repos: ${board.lanes.waiting.length} need you, ${board.lanes.running.length} running.`

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="Dashboard" subtitle={subtitle}>
        {!scopeName && (
          <label className="flex cursor-pointer items-center gap-2 text-[13px] text-muted">
            <input type="checkbox" role="switch" checked={showOther} onChange={toggleOther} className="size-4 accent-accent" />
            Include other folders{otherCount > 0 ? ` (${otherCount})` : ''}
          </label>
        )}
      </PageHeader>
      <HooksSetup bannerOnly />

      <div className={GRID}>
        {LANES.map((lane) => {
          const items = board.lanes[lane.id]
          return (
            <Lane
              key={lane.id}
              label={lane.label}
              dot={lane.dot}
              count={items.length}
              empty={lane.id === 'waiting' && scopeName ? `Nothing needs you in ${scopeName}.` : lane.empty}
              attention={lane.id === 'waiting'}
              footer={
                lane.id === 'waiting' && items.length > 0 ? (
                  <p className="m-0 mt-auto px-1 text-[12.5px] text-muted">Answer or approve in the terminal where the session runs. Hangar never answers for you.</p>
                ) : null
              }
            >
              {items.map((s) => (
                <SessionCard key={s.id} s={s} live={live.get(s.id)} agents={agentCounts?.[s.id]} column={lane.id} selected={s.id === selectedId} onSelect={setSelectedId} />
              ))}
            </Lane>
          )
        })}
      </div>

      <div className={GRID}>
        <SpendSection />
        <ContextSection sessions={alive} onSelect={setSelectedId} />
        <TasksSection tasks={(dashboard.data?.tasks ?? []).filter(inScope)} />
        <ChangesSection changes={(dashboard.data?.memoryChanges ?? []).filter(inScope)} />
      </div>

      <SessionPanel session={selected} live={selected ? live.get(selected.id) : undefined} onClose={closePanel} />
    </div>
  )
}
