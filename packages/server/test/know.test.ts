import { mkdtemp, rm } from 'node:fs/promises'
import type { AddressInfo } from 'node:net'
import type { Server } from 'node:http'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { KnowMemoryResponse, KnowRulesResponse } from '@hangar/shared'
import { createApp } from '../src/app.js'
import { read } from '../src/sources/autoMemory.js'
import { listenSafe } from './helpers.js'

const FIXTURES = resolve(__dirname, '../../../test/fixtures')
const HOME = join(FIXTURES, 'claude-home')

describe('auto-memory adapter', () => {
  it('reads the index and notes, and checks them', async () => {
    const [p] = await read(HOME, new Map([['C--code-demo', 'C:\\code\\demo']]), [])
    expect(p).toMatchObject({ dir: 'C--code-demo', label: 'demo', cwd: 'C:\\code\\demo', cwdExists: false })
    expect(p?.index?.lines).toBe(3)
    expect(p?.notes.map((n) => [n.file, n.indexed, n.type])).toEqual([['stack.md', true, 'project'], ['stray.md', false, undefined]])
    expect(p?.notes[0]).toMatchObject({ name: 'stack', description: 'Redis backs the rate limiter', modifiedAt: '2026-01-02T10:00:00.000Z' })
    expect(p?.findings.map((f) => `${f.rule}:${f.file}`).sort()).toEqual([
      'dangling-index:MEMORY.md',
      'no-frontmatter:stray.md',
      'orphan-note:stray.md',
      'project-gone:MEMORY.md',
      'stale-path:stack.md',
    ])
  })

  it('redacts secrets in note text and returns [] when there is no projects folder', async () => {
    const [p] = await read(HOME, new Map(), [])
    expect(JSON.stringify(p)).not.toContain('abcdef1234567890abcd')
    expect(p?.label).toBe('C--code-demo') // no known cwd: falls back to the directory name
    expect(await read(join(HOME, 'nope'), new Map(), [])).toEqual([])
  })
})

describe('know API', () => {
  let home: string
  let server: Server
  let base: string
  beforeEach(async () => {
    home = await mkdtemp(join(tmpdir(), 'hangar-home-'))
    process.env.HANGAR_HOME = home
    server = await listenSafe(createApp({ version: 'test', claudeHome: HOME }))
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
  })
  afterEach(async () => {
    await new Promise((r) => server.close(r))
    delete process.env.HANGAR_HOME
    await rm(home, { recursive: true, force: true })
  })

  it('lists memory per project, taking the folder from the sessions in it', async () => {
    const body = (await (await fetch(`${base}/api/know/memory`)).json()) as KnowMemoryResponse
    expect(body.projects).toHaveLength(1)
    expect(body.projects[0]).toMatchObject({ label: 'demo', cwd: 'C:\\code\\demo' })
  })

  it('reviews a repo\'s permission rules and lists its always/never lines', async () => {
    const add = await fetch(`${base}/api/repos`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ path: join(FIXTURES, 'repo-demo') }) })
    const repo = (await add.json()) as { id: string }
    const res = await fetch(`${base}/api/know/rules?repoId=${repo.id}`)
    expect(res.status).toBe(200)
    const body = (await res.json()) as KnowRulesResponse
    expect(body.permissions.allow.map((r) => r.rule)).toContain('Bash(npm test:*)')
    // set in both the project and the user settings
    expect(body.findings).toContainEqual(expect.objectContaining({ rule: 'several-scopes', ruleText: 'Bash(npm test:*)' }))
    expect(Array.isArray(body.directives)).toBe(true)
    expect((await fetch(`${base}/api/know/rules?repoId=nope`)).status).toBe(404)
  })
})

describe('GET /api/know/instruction', () => {
  let home: string
  let server: Server
  let base: string
  beforeEach(async () => {
    home = await mkdtemp(join(tmpdir(), 'hangar-home-'))
    process.env.HANGAR_HOME = home
    server = await listenSafe(createApp({ version: 'test', claudeHome: HOME }))
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
  })
  afterEach(async () => {
    await new Promise((r) => server.close(r))
    delete process.env.HANGAR_HOME
    await rm(home, { recursive: true, force: true })
  })

  it('returns a discovered CLAUDE.md and refuses any other path', async () => {
    const path = join(FIXTURES, 'repo-demo')
    const repo = (await (await fetch(`${base}/api/repos`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ path }) })).json()) as { id: string }
    const get = (p: string) => fetch(`${base}/api/know/instruction?${new URLSearchParams({ repoId: repo.id, path: p })}`)
    const ok = await get(join(path, 'CLAUDE.md'))
    expect(ok.status).toBe(200)
    expect(typeof ((await ok.json()) as { text: string }).text).toBe('string')
    expect((await get('/etc/passwd')).status).toBe(404)
    expect((await get(join(path, '..', '..', 'package.json'))).status).toBe(404)
  })
})
