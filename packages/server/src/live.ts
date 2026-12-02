import { EventEmitter } from 'node:events'
import { applyHook, resolveStatus, type HookPayload, type LiveState, type RegistryEntry } from '@hangar/shared'
import { read as readRegistry } from './sources/registry.js'

export interface LiveTransition {
  /** On 'attention' events: 1, 2... for reminders; absent for the first alert. */
  reminder?: number
  sessionId: string
  from: LiveState['status'] | undefined
  to: LiveState['status']
  detail?: string
  cwd?: string
}

/** When alerts go out for a session that is waiting for you. */
export interface AttentionTiming {
  /** Wait this long before the first alert. */
  delayMs: number
  /** Then up to this many reminders... */
  reminders: number
  /** ...this far apart. */
  gapMs: number
}

/** Hook states are dropped after this long without events, once the registry says the process is gone. */
const FORGET_FINISHED_MS = 24 * 60 * 60_000

/**
 * Live session state. Hook events arrive through `ingest`; `poll` re-reads
 * the registry (cheap) and publishes a snapshot / transitions when anything
 * changed. Hook payloads are reduced to a few fields immediately: tool
 * output and prompt text are never stored.
 */
export class LiveStore extends EventEmitter {
  private hooks = new Map<string, LiveState>()
  private registry: RegistryEntry[] = []
  private last = new Map<string, LiveState>()
  private timer?: NodeJS.Timeout
  private attention = new Set<NodeJS.Timeout>()
  hooksSeen = 0

  /**
   * When 'attention' events (what alerts hang off) fire for a waiting session,
   * so no alert goes out while you are already answering. Read at each step,
   * so changing it applies to sessions already waiting. The 'transition' event
   * is still immediate.
   */
  timing: AttentionTiming

  constructor(
    private readonly claudeHome: string,
    private readonly now: () => number = Date.now,
    attentionDelayMs = 30_000,
  ) {
    super()
    this.timing = { delayMs: attentionDelayMs, reminders: 0, gapMs: 10 * 60_000 }
  }

  ingest(payload: HookPayload): void {
    const id = typeof payload.session_id === 'string' ? payload.session_id : undefined
    if (!id) return
    const next = applyHook(this.hooks.get(id), payload, this.now())
    if (next) {
      this.hooks.set(id, next)
      this.hooksSeen++
    }
    this.publish()
  }

  snapshot(): LiveState[] {
    const now = this.now()
    const ids = new Set([...this.hooks.keys(), ...this.registry.map((r) => r.sessionId)])
    const out: LiveState[] = []
    for (const id of ids) {
      const reg = this.registry.find((r) => r.sessionId === id)
      const s = resolveStatus(this.hooks.get(id), reg, now)
      if (s) out.push(s)
    }
    return out.sort((a, b) => b.lastEventAt - a.lastEventAt)
  }

  async poll(): Promise<void> {
    this.registry = await readRegistry(this.claudeHome)
    const now = this.now()
    for (const [id, s] of this.hooks) {
      const reg = this.registry.find((r) => r.sessionId === id)
      if (!reg && s.status === 'finished' && now - s.lastEventAt > FORGET_FINISHED_MS) this.hooks.delete(id)
    }
    this.publish()
  }

  start(intervalMs = 3000): void {
    void this.poll()
    this.timer = setInterval(() => void this.poll(), intervalMs)
    this.timer.unref()
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer)
    for (const t of this.attention) clearTimeout(t)
    this.attention.clear()
  }

  /** Emit 'attention' after the delay, then each reminder, as long as the session is still in the same waiting spell. */
  private watchForAttention(t: LiveTransition, since: number): void {
    const step = (n: number): void => {
      const timer = setTimeout(
        () => {
          this.attention.delete(timer)
          const cur = this.last.get(t.sessionId)
          if (cur?.status !== 'waiting' || cur.since !== since) return
          this.emit('attention', { ...t, ...(cur.detail ? { detail: cur.detail } : {}), ...(n > 0 ? { reminder: n } : {}) } satisfies LiveTransition)
          if (n < this.timing.reminders) step(n + 1)
        },
        n === 0 ? this.timing.delayMs : this.timing.gapMs,
      )
      timer.unref()
      this.attention.add(timer)
    }
    step(0)
  }

  private publish(): void {
    const snap = this.snapshot()
    const next = new Map(snap.map((s) => [s.sessionId, s]))
    let changed = next.size !== this.last.size
    for (const [id, s] of next) {
      const prev = this.last.get(id)
      if (!prev || prev.status !== s.status || prev.detail !== s.detail) {
        changed = true
        if (!prev || prev.status !== s.status) {
          const t: LiveTransition = { sessionId: id, from: prev?.status, to: s.status, ...(s.detail ? { detail: s.detail } : {}), ...(s.cwd ? { cwd: s.cwd } : {}) }
          // The first poll just discovers existing sessions: not a transition worth alerting.
          if (this.last.size > 0 || this.hooksSeen > 0) {
            this.emit('transition', t)
            if (t.to === 'waiting') this.watchForAttention(t, s.since)
          }
        }
      }
    }
    this.last = next
    if (changed) this.emit('update', snap)
  }
}
