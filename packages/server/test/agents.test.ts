import { mkdtemp, rm } from 'node:fs/promises'
import type { AddressInfo } from 'node:net'
import type { Server } from 'node:http'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { AgentsOverview, AgentsResponse, AgentsSummary } from '@hangar/shared'
import { createApp } from '../src/app.js'
import { read } from '../src/sources/agents.js'
import { listenSafe } from './helpers.js'

const FIXTURE_HOME = resolve(__dirname, '../../../test/fixtures/claude-home')
const ID = '00000000-0000-4000-8000-000000000001'
const DIR = join(FIXTURE_HOME, 'projects/C--code-demo', ID, 'subagents')

describe('agents adapter', () => {
  it('reads each agent: metadata, tokens, tools and its answer', async () => {
    const agents = await read(DIR)
    expect(agents.map((a) => a.agentId)).toEqual(['aaa111', 'bbb222'])
    const a = agents[0]!
    expect(a).toMatchObject({ agentType: 'Explore', description: 'Find rate limit config', toolUseId: 'toolu_fixture1', depth: 1, finished: true, toolCalls: 1, result: 'It lives in src/limits.ts.' })
    expect(a.tokens).toEqual({ input: 11, output: 30, cacheRead: 500, cacheCreation: 300 })
    expect(a.events.map((e) => e.label)).toEqual(['TASK', 'SEARCH', 'CLAUDE'])
    expect(a.startedAt).toBe('2026-01-01T10:01:00.000Z')
  })

  it('fails soft: no metadata and a half-written last line still gives an agent; a missing dir gives none', async () => {
    const b = (await read(DIR))[1]!
    expect(b.agentType).toBeUndefined()
    expect(b.finished).toBeUndefined()
    expect(b.events.map((e) => e.label)).toEqual(['TASK'])
    expect(await read(join(DIR, 'nope'))).toEqual([])
  })
})

describe('GET /api/sessions/:id/agents', () => {
  let home: string
  let server: Server
  let base: string
  beforeEach(async () => {
    home = await mkdtemp(join(tmpdir(), 'hangar-home-'))
    process.env.HANGAR_HOME = home
    server = await listenSafe(createApp({ version: 'test', claudeHome: FIXTURE_HOME }))
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
  })
  afterEach(async () => {
    await new Promise((r) => server.close(r))
    delete process.env.HANGAR_HOME
    await rm(home, { recursive: true, force: true })
  })

  it("returns a session's agents, 404 for an unknown session", async () => {
    const body = (await (await fetch(`${base}/api/sessions/${ID}/agents`)).json()) as AgentsResponse
    expect(body.agents).toHaveLength(2)
    expect((await fetch(`${base}/api/sessions/nope/agents`)).status).toBe(404)
  })

  it('lists sessions that started agents, without their events', async () => {
    const body = (await (await fetch(`${base}/api/agents`)).json()) as AgentsOverview
    expect(body.sessions.map((g) => g.sessionId)).toEqual([ID])
    expect(body.sessions[0]).toMatchObject({ live: false })
    expect(body.sessions[0]?.agents.map((a) => [a.agentId, a.events.length])).toEqual([['aaa111', 0], ['bbb222', 0]])
  })

  it('summarises agents only for sessions that are live', async () => {
    const summary = async () => (await (await fetch(`${base}/api/agents/summary`)).json()) as AgentsSummary
    expect(await summary()).toEqual({})
    await fetch(`${base}/api/hook?src=hangar`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ session_id: ID, hook_event_name: 'UserPromptSubmit' }) })
    // Both fixture agents are old and unfinished-or-done, so none is running.
    expect(await summary()).toEqual({ [ID]: { running: 0, total: 2 } })
    await fetch(`${base}/api/hook?src=hangar`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ session_id: ID, hook_event_name: 'SessionEnd' }) })
    expect(await summary()).toEqual({})
  })
})
