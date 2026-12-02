import { readdir, readFile, stat } from 'node:fs/promises'
import { join } from 'node:path'
import { applyLine, createSessionState, summarize, type AgentRun } from '@hangar/shared'

/** Agents with more events than this show only the newest ones. */
const MAX_EVENTS = 300
/** A subagent transcript larger than this is skipped rather than read whole. */
const MAX_FILE_BYTES = 32 * 1024 * 1024

/** Parsed agents by file path; reused while size and mtimes are unchanged. */
const cache = new Map<string, { sig: string; run: AgentRun }>()

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
const str = (v: unknown): string | undefined => (typeof v === 'string' && v !== '' ? v : undefined)

async function readMeta(path: string): Promise<Record<string, unknown>> {
  try {
    const o: unknown = JSON.parse(await readFile(path, 'utf8'))
    return isObj(o) ? o : {}
  } catch {
    return {}
  }
}

/**
 * Subagent runs of one session: `<claudeHome>/projects/<project>/<sessionId>/subagents/`.
 * Each agent has a transcript (same line format as a session, so the session
 * reducer reads it) and a small `.meta.json` with its type and description.
 * Not a documented interface: unknown or unreadable files are skipped, a
 * missing directory means no agents.
 */
export async function read(subagentsDir: string): Promise<AgentRun[]> {
  let names: string[]
  try {
    names = (await readdir(subagentsDir)).filter((n) => /^agent-.+\.jsonl$/.test(n))
  } catch {
    return []
  }
  const out: AgentRun[] = []
  for (const name of names) {
    const path = join(subagentsDir, name)
    const metaPath = path.replace(/\.jsonl$/, '.meta.json')
    try {
      const [info, metaInfo] = await Promise.all([stat(path), stat(metaPath).catch(() => undefined)])
      if (info.size > MAX_FILE_BYTES) continue
      const sig = `${info.size}:${info.mtimeMs}:${metaInfo?.mtimeMs ?? 0}`
      const hit = cache.get(path)
      if (hit?.sig === sig) {
        out.push(hit.run)
        continue
      }
      const agentId = name.slice('agent-'.length, -'.jsonl'.length)
      const meta = await readMeta(metaPath)
      const state = createSessionState(agentId, { keepEvents: true })
      for (const line of (await readFile(path, 'utf8')).split('\n')) {
        if (!line.trim()) continue
        try {
          applyLine(state, JSON.parse(line))
        } catch {
          // partial last line while the agent is still writing: it will be whole next time
        }
      }
      const sum = summarize(state)
      const lastSaid = [...state.events].reverse().find((e) => e.kind === 'assistant')
      const run: AgentRun = {
        agentId,
        ...(str(meta.agentType) ? { agentType: str(meta.agentType) } : {}),
        ...(str(meta.description) ? { description: str(meta.description) } : {}),
        ...(str(meta.toolUseId) ? { toolUseId: str(meta.toolUseId) } : {}),
        ...(typeof meta.spawnDepth === 'number' ? { depth: meta.spawnDepth } : {}),
        ...(typeof meta.finished === 'boolean' ? { finished: meta.finished } : {}),
        ...(sum.startedAt ? { startedAt: sum.startedAt } : {}),
        ...(sum.lastEventAt ? { lastEventAt: sum.lastEventAt } : {}),
        ...(sum.model ? { model: sum.model } : {}),
        tokens: sum.tokens,
        toolCalls: sum.toolCalls,
        ...(lastSaid ? { result: lastSaid.text } : {}),
        // The agent's first "prompt" is the task its parent handed over, not something you typed.
        events: state.events.slice(-MAX_EVENTS).map((e) => (e.kind === 'prompt' ? { ...e, label: 'TASK' } : e)),
        eventsTruncated: state.eventsTruncated || state.events.length > MAX_EVENTS,
      }
      cache.set(path, { sig, run })
      out.push(run)
    } catch {
      // unreadable or vanished: skip this agent, the rest still show
    }
  }
  return out.sort((a, b) => (a.startedAt ?? '').localeCompare(b.startedAt ?? ''))
}
