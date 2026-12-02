import { describe, expect, it } from 'vitest'
import { createAlerter } from '../src/notify.js'

describe('createAlerter', () => {
  it('alerts on waiting with folder name and detail, ignores other transitions', () => {
    const sent: [string, string][] = []
    const alert = createAlerter((t, m) => sent.push([t, m]))
    expect(alert({ sessionId: 'a', from: 'running', to: 'running' })).toBe(false)
    expect(alert({ sessionId: 'a', from: 'running', to: 'idle' })).toBe(false)
    expect(alert({ sessionId: 'a', from: 'running', to: 'waiting', detail: 'Bash: npm run db:migrate', cwd: 'D:\\code\\api-server' })).toBe(true)
    expect(sent).toEqual([['api-server needs you', 'Bash: npm run db:migrate']])
  })

  it('falls back to generic text without cwd or detail', () => {
    const sent: [string, string][] = []
    createAlerter((t, m) => sent.push([t, m]))({ sessionId: 'a', from: undefined, to: 'waiting' })
    expect(sent).toEqual([['A Claude session needs you', 'Waiting for your input']])
  })

  it('rate-limits per session but not across sessions', () => {
    let t = 0
    const sent: string[] = []
    const alert = createAlerter((title) => sent.push(title), 30_000, () => t)
    const w = (id: string) => alert({ sessionId: id, from: 'running', to: 'waiting', cwd: `/r/${id}` })
    expect(w('a')).toBe(true)
    t = 10_000
    expect(w('a')).toBe(false)
    expect(w('b')).toBe(true)
    t = 31_000
    expect(w('a')).toBe(true)
    expect(sent).toEqual(['a needs you', 'b needs you', 'a needs you'])
  })

  it('passes the chosen sound to the sender, and false when silent', () => {
    const sounds: unknown[] = []
    const alert = createAlerter((_t, _m, sound) => sounds.push(sound), 0)
    alert({ sessionId: 'a', from: 'running', to: 'waiting' }, { sound: 'Ping' })
    alert({ sessionId: 'b', from: 'running', to: 'waiting' }, { sound: false })
    alert({ sessionId: 'c', from: 'running', to: 'waiting' })
    expect(sounds).toEqual(['Ping', false, undefined])
  })

  it('takes the cooldown from a function so settings changes apply at once', () => {
    let cooldown = 30_000
    let t = 0
    const sent: string[] = []
    const alert = createAlerter((title) => sent.push(title), () => cooldown, () => t)
    const w = () => alert({ sessionId: 'a', from: 'running', to: 'waiting', cwd: '/r/a' })
    expect(w()).toBe(true)
    t = 5_000
    expect(w()).toBe(false)
    cooldown = 1_000
    expect(w()).toBe(true)
  })

  it('reminders say so and are not held back by the cooldown', () => {
    const sent: string[] = []
    const alert = createAlerter((title) => sent.push(title), 30_000, () => 0)
    expect(alert({ sessionId: 'a', from: 'running', to: 'waiting', cwd: '/r/api' })).toBe(true)
    expect(alert({ sessionId: 'a', from: 'running', to: 'waiting', cwd: '/r/api', reminder: 1 })).toBe(true)
    expect(sent).toEqual(['api needs you', 'api still needs you'])
  })
})
