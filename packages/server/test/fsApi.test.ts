import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import type { AddressInfo } from 'node:net'
import type { Server } from 'node:http'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import type { DirListing } from '@hangar/shared'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createApp } from '../src/app.js'
import { listenSafe } from './helpers.js'

describe('GET /api/fs/dirs', () => {
  let root: string
  let server: Server
  let base: string

  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), 'hangar-fs-'))
    await mkdir(join(root, 'plain'))
    await mkdir(join(root, 'app', '.git'), { recursive: true })
    await mkdir(join(root, 'claudey', '.claude'), { recursive: true })
    await mkdir(join(root, '.hidden'))
    await writeFile(join(root, 'file.txt'), 'x')
    server = await listenSafe(createApp({ version: 'test' }))
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
  })
  afterEach(async () => {
    await new Promise((r) => server.close(r))
    await rm(root, { recursive: true, force: true })
  })

  it('lists visible folders only, sorted, flagging likely repos', async () => {
    const res = await fetch(`${base}/api/fs/dirs?${new URLSearchParams({ path: root })}`)
    expect(res.status).toBe(200)
    const body = (await res.json()) as DirListing
    expect(body.parent).toBe(dirname(root))
    expect(body.entries).toEqual([
      { name: 'app', isRepo: true },
      { name: 'claudey', isRepo: true },
      { name: 'plain', isRepo: false },
    ])
  })

  it('defaults to the home folder and 400s on an unreadable path', async () => {
    expect((await fetch(`${base}/api/fs/dirs`)).status).toBe(200)
    expect((await fetch(`${base}/api/fs/dirs?${new URLSearchParams({ path: join(root, 'file.txt') })}`)).status).toBe(400)
  })
})
