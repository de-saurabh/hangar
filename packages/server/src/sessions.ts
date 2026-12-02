import {
  applyLine,
  usageRecords,
  type SessionUsageInput,
  isInside,
  lastSegment,
  createSessionState,
  summarize,
  type FileChange,
  type SessionEvent,
  type Repo,
  type SessionListItem,
  type AgentRun,
  type SessionState,
  type SessionSummary,
  type TaskItem,
} from '@hangar/shared'
import MiniSearch from 'minisearch'
import { dirname, join } from 'node:path'
import { read as readAgents } from './sources/agents.js'
import { discover, TranscriptTail, type TranscriptFile } from './sources/transcripts.js'

interface Holder {
  state: SessionState
}

interface Entry {
  file: TranscriptFile
  holder: Holder
  tail: TranscriptTail
  /** Size and mtime when last read, to skip untouched files cheaply. */
  seen: { size: number; mtimeMs: number }
}

export interface SessionDetailData {
  summary: SessionSummary
  events: SessionEvent[]
  eventsTruncated: boolean
  files: FileChange[]
  tasks: TaskItem[]
}

const DETAIL_CACHE_SIZE = 3

function track(file: TranscriptFile, keepEvents: boolean) {
  const holder = { state: createSessionState(file.sessionId, { keepEvents }) }
  const tail = new TranscriptTail(
    file.path,
    (line) => applyLine(holder.state, line),
    () => {
      holder.state = createSessionState(file.sessionId, { keepEvents })
    },
  )
  return { holder, tail }
}

/**
 * In-memory index of every session transcript under <claudeHome>/projects.
 * The files stay the source of truth: refresh() only reads bytes appended
 * since last time, and a restart simply re-reads them (about 100 ms per
 * 30 MB). Message text is never kept for the list; the full timeline is
 * built on demand for the few sessions being viewed.
 */
export class SessionIndex {
  private entries = new Map<string, Entry>()
  private details = new Map<string, { tail: TranscriptTail; holder: Holder }>()
  private inflight?: Promise<void>
  private lastRefresh = 0
  private dirty = true
  private mini?: MiniSearch<{ id: string; title: string; cwd: string; branch: string; text: string }>

  constructor(
    private readonly claudeHome: string,
    private readonly minIntervalMs = 500,
  ) {}

  /** Bring the index up to date. Concurrent calls share one pass; calls within minIntervalMs are skipped. */
  refresh(): Promise<void> {
    if (this.inflight) return this.inflight
    if (Date.now() - this.lastRefresh < this.minIntervalMs) return Promise.resolve()
    this.inflight = this.doRefresh().finally(() => {
      this.lastRefresh = Date.now()
      this.inflight = undefined
    })
    return this.inflight
  }

  private async doRefresh(): Promise<void> {
    const files = await discover(this.claudeHome)
    const present = new Set(files.map((f) => f.path))
    for (const key of this.entries.keys()) {
      if (!present.has(key)) {
        this.entries.delete(key)
        this.dirty = true
      }
    }

    for (const file of files) {
      let entry = this.entries.get(file.path)
      if (!entry) {
        const { holder, tail } = track(file, false)
        entry = { file, tail, holder, seen: { size: -1, mtimeMs: -1 } }
        this.entries.set(file.path, entry)
      }
      if (entry.seen.size === file.size && entry.seen.mtimeMs === file.mtimeMs) continue
      try {
        await entry.tail.advance()
        this.dirty = true
        entry.seen = { size: file.size, mtimeMs: file.mtimeMs }
        entry.file = file
      } catch {
        this.entries.delete(file.path) // unreadable or vanished: drop, retry on the next pass
      }
    }
  }

  /** Working directory of each project folder (encoded name -> cwd), from the sessions in it. */
  projectCwds(): Map<string, string> {
    const out = new Map<string, string>()
    for (const e of this.entries.values()) {
      const cwd = summarize(e.holder.state).cwd
      if (cwd) out.set(e.file.projectDir, cwd)
    }
    return out
  }

  /** Summaries of all sessions that have any conversation in them. */
  summaries(): SessionSummary[] {
    return [...this.entries.values()]
      .map((e) => summarize(e.holder.state))
      .filter((s) => s.lastEventAt !== undefined)
      .sort((a, b) => (b.lastEventAt ?? '').localeCompare(a.lastEventAt ?? ''))
  }

  /** Per-session usage records and reported cost, for insights. */
  usageInputs(repos: Repo[]): SessionUsageInput[] {
    return [...this.entries.values()].map((e) => {
      const sum = summarize(e.holder.state)
      return {
        id: sum.id,
        repoName: withRepo(sum, repos).repoName,
        ...(sum.costUSD !== undefined ? { costUSD: sum.costUSD } : {}),
        records: usageRecords(e.holder.state),
      }
    })
  }

  /** Current task list per session id (only sessions that have one). */
  taskLists(): Map<string, TaskItem[]> {
    const out = new Map<string, TaskItem[]>()
    for (const e of this.entries.values()) {
      if (e.holder.state.tasks.length > 0) out.set(e.file.sessionId, e.holder.state.tasks)
    }
    return out
  }

  /** Ranked ids of sessions matching the query (prefix + light fuzzy). Empty query matches nothing. */
  search(query: string): string[] {
    if (!query.trim()) return []
    if (this.dirty || !this.mini) {
      const mini = new MiniSearch<{ id: string; title: string; cwd: string; branch: string; text: string }>({
        fields: ['title', 'cwd', 'branch', 'text'],
        storeFields: [],
        idField: 'id',
      })
      const docs = [...this.entries.values()].map((e) => {
        const st = e.holder.state
        const sum = summarize(st)
        return { id: e.file.path, title: sum.title, cwd: sum.cwd ?? '', branch: sum.gitBranch ?? '', text: st.searchChunks.join(' ') }
      })
      mini.addAll(docs)
      this.mini = mini
      this.dirty = false
    }
    const ids = new Map<string, number>()
    for (const r of this.mini.search(query, { prefix: true, fuzzy: 0.15, boost: { title: 3, branch: 2 }, combineWith: 'AND' })) {
      const entry = this.entries.get(r.id as string)
      if (entry) ids.set(entry.file.sessionId, Math.max(ids.get(entry.file.sessionId) ?? 0, r.score))
    }
    return [...ids.entries()].sort((a, b) => b[1] - a[1]).map(([id]) => id)
  }

  /** Subagent runs of one session, or undefined if the session is unknown. */
  async agents(id: string): Promise<AgentRun[] | undefined> {
    await this.refresh()
    const entry = [...this.entries.values()].filter((e) => e.file.sessionId === id).sort((a, b) => b.file.mtimeMs - a.file.mtimeMs)[0]
    if (!entry) return undefined
    return readAgents(join(dirname(entry.file.path), id, 'subagents'))
  }

  /** Full timeline for one session; the newest file wins if an id appears twice. */
  async detail(id: string): Promise<SessionDetailData | undefined> {
    await this.refresh()
    const candidates = [...this.entries.values()].filter((e) => e.file.sessionId === id)
    const entry = candidates.sort((a, b) => b.file.mtimeMs - a.file.mtimeMs)[0]
    if (!entry) return undefined

    let cached = this.details.get(entry.file.path)
    if (cached) {
      this.details.delete(entry.file.path) // refresh LRU position
    } else {
      cached = track(entry.file, true)
    }
    this.details.set(entry.file.path, cached)
    while (this.details.size > DETAIL_CACHE_SIZE) this.details.delete(this.details.keys().next().value as string)

    try {
      await cached.tail.advance()
    } catch {
      this.details.delete(entry.file.path)
      return undefined
    }
    const state = cached.holder.state
    return {
      summary: summarize(state),
      events: state.events,
      eventsTruncated: state.eventsTruncated,
      files: [...state.files.values()],
      tasks: state.tasks,
    }
  }
}

/** Attach the registered repo containing the session's cwd (most specific wins). */
export function withRepo(s: SessionSummary, repos: Repo[]): SessionListItem {
  const match = s.cwd
    ? repos.filter((r) => isInside(s.cwd as string, r.path)).sort((a, b) => b.path.length - a.path.length)[0]
    : undefined
  return {
    ...s,
    ...(match ? { repoId: match.id } : {}),
    repoName: match?.name ?? (s.cwd ? lastSegment(s.cwd) : 'unknown'),
  }
}

