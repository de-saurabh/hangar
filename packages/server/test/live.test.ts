import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { LiveState } from '@hangar/shared'
import { LiveStore, type LiveTransition } from '../src/live.js'
import { read as readRegistry } from '../src/sources/registry.js'

let home: string
beforeEach(async () => {
  home = await mkdtemp(join(tmpdir(), 'hangar-live-'))
  await mkdir(join(home, 'sessions'), { recursive: true })
})
afterEach(() => rm(home, { recursive: true, force: true }))

const reg = (name: string, o: object) => writeFile(join(home, 'sessions', name), JSON.stringify(o))

describe('registry adapter', () => {
  it('keeps only needed fields, checks liveness, skips .key and bad files', async () => {
    await reg('100.json', { pid: 100, sessionId: 'a', status: 'busy', cwd: '/x', messagingSocketPath: 'SECRET-SOCKET' })
    await reg('200.json', { pid: 200, sessionId: 'b', status: 'idle' })
    await reg('100.key', { pid: 1, sessionId: 'nope' })
    await reg('300.json', { not: 'a session' })
    await writeFile(join(home, 'sessions', '400.json'), '{"half":')
    const out = await readRegistry(home, (pid) => pid === 100)
    expect(out).toEqual([
      { sessionId: 'a', pid: 100, alive: true, status: 'busy', cwd: '/x' },
      { sessionId: 'b', pid: 200, alive: false, status: 'idle' },
    ])
    expect(JSON.stringify(out)).not.toContain('SECRET-SOCKET')
  })

  it('returns [] when there is no sessions directory', async () => {
    expect(await readRegistry(join(home, 'missing'))).toEqual([])
  })
})

describe('LiveStore', () => {
  it('shows registry sessions without hooks and reports alive status', async () => {
    await reg(`${process.pid}.json`, { pid: process.pid, sessionId: 'a', status: 'busy', cwd: '/x' })
    const live = new LiveStore(home)
    await live.poll()
    expect(live.snapshot()).toMatchObject([{ sessionId: 'a', status: 'running' }])
  })

  it('applies hook events, emits updates and a transition into waiting', async () => {
    let t = 1000
    const live = new LiveStore(home, () => t)
    const updates: LiveState[][] = []
    const transitions: LiveTransition[] = []
    live.on('update', (s) => updates.push(s))
    live.on('transition', (x) => transitions.push(x))

    live.ingest({ session_id: 's1', hook_event_name: 'UserPromptSubmit', cwd: '/repo' })
    t = 2000
    live.ingest({ session_id: 's1', hook_event_name: 'PermissionRequest', tool_name: 'Bash', tool_input: { command: 'rm -rf build' } })

    expect(live.snapshot()).toMatchObject([{ sessionId: 's1', status: 'waiting', detail: 'Bash: rm -rf build', cwd: '/repo' }])
    expect(transitions.map((x) => [x.from, x.to])).toEqual([[undefined, 'running'], ['running', 'waiting']])
    expect(updates.length).toBeGreaterThanOrEqual(2)
  })

  it('raises attention only if the session is still waiting after the delay', async () => {
    const live = new LiveStore(home, Date.now, 40)
    const attention: LiveTransition[] = []
    live.on('attention', (x) => attention.push(x))
    const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))

    // Answered in time: no attention.
    live.ingest({ session_id: 'quick', hook_event_name: 'UserPromptSubmit', cwd: '/r' })
    live.ingest({ session_id: 'quick', hook_event_name: 'Stop', cwd: '/r' })
    await wait(10)
    live.ingest({ session_id: 'quick', hook_event_name: 'UserPromptSubmit', cwd: '/r' })
    // Left waiting: attention once the delay has passed.
    live.ingest({ session_id: 'slow', hook_event_name: 'UserPromptSubmit', cwd: '/r' })
    live.ingest({ session_id: 'slow', hook_event_name: 'Stop', cwd: '/r' })
    expect(attention).toEqual([])
    await wait(80)
    expect(attention.map((x) => [x.sessionId, x.to])).toEqual([['slow', 'waiting']])
    live.stop()
  })

  it('waiting, answered, then waiting again restarts the clock', async () => {
    const live = new LiveStore(home, Date.now, 40)
    const attention: string[] = []
    live.on('attention', (x: LiveTransition) => attention.push(x.sessionId))
    const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))
    live.ingest({ session_id: 's', hook_event_name: 'UserPromptSubmit' })
    live.ingest({ session_id: 's', hook_event_name: 'Stop' })
    await wait(25)
    live.ingest({ session_id: 's', hook_event_name: 'UserPromptSubmit' })
    live.ingest({ session_id: 's', hook_event_name: 'Stop' })
    await wait(25) // 50 ms after the first wait, but only 25 after the second
    expect(attention).toEqual([])
    await wait(40)
    expect(attention).toEqual(['s'])
    live.stop()
  })

  it('sends the configured number of reminders while still waiting, and stops when answered', async () => {
    const live = new LiveStore(home)
    live.timing = { delayMs: 20, reminders: 2, gapMs: 20 }
    const got: [string, number | undefined][] = []
    live.on('attention', (x: LiveTransition) => got.push([x.sessionId, x.reminder]))
    const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))

    live.ingest({ session_id: 'a', hook_event_name: 'UserPromptSubmit' })
    live.ingest({ session_id: 'a', hook_event_name: 'Stop' })
    await wait(150)
    expect(got).toEqual([['a', undefined], ['a', 1], ['a', 2]]) // first alert + 2 reminders, then no more

    got.length = 0
    live.ingest({ session_id: 'b', hook_event_name: 'UserPromptSubmit' })
    live.ingest({ session_id: 'b', hook_event_name: 'Stop' })
    await wait(30) // first alert sent
    live.ingest({ session_id: 'b', hook_event_name: 'UserPromptSubmit' }) // answered
    await wait(100)
    expect(got).toEqual([['b', undefined]])
    live.stop()
  })

  it('reminders: 0 means the first alert only', async () => {
    const live = new LiveStore(home)
    live.timing = { delayMs: 10, reminders: 0, gapMs: 10 }
    const got: unknown[] = []
    live.on('attention', (x) => got.push(x))
    live.ingest({ session_id: 'a', hook_event_name: 'Stop' })
    await new Promise((r) => setTimeout(r, 80))
    expect(got).toHaveLength(1)
    live.stop()
  })

  it('does not alert for sessions merely discovered on the first poll', async () => {
    await reg(`${process.pid}.json`, { pid: process.pid, sessionId: 'a', status: 'busy' })
    const live = new LiveStore(home)
    const transitions: LiveTransition[] = []
    live.on('transition', (x) => transitions.push(x))
    await live.poll()
    expect(transitions).toEqual([])
  })

  it('marks a hooked session finished when its process disappears', async () => {
    await reg('999999.json', { pid: 999999, sessionId: 's1', status: 'busy' }) // not a live pid
    const live = new LiveStore(home)
    live.ingest({ session_id: 's1', hook_event_name: 'UserPromptSubmit' })
    await live.poll()
    expect(live.snapshot()[0]?.status).toBe('finished')
  })

  it('ignores payloads without a session id and never stores prompt text', () => {
    const live = new LiveStore(home)
    live.ingest({ hook_event_name: 'Stop' })
    live.ingest({ session_id: 's1', hook_event_name: 'UserPromptSubmit', prompt: 'my secret prompt' } as never)
    expect(JSON.stringify(live.snapshot())).not.toContain('secret prompt')
    expect(live.snapshot()).toHaveLength(1)
  })
})
