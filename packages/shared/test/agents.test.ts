import { describe, expect, it } from 'vitest'
import { agentStatus } from '../src/agents'

const NOW = Date.parse('2026-01-01T10:10:00.000Z')
const ago = (ms: number) => new Date(NOW - ms).toISOString()

describe('agentStatus', () => {
  it('a finished agent is done, live session or not', () => {
    expect(agentStatus({ finished: true, lastEventAt: ago(1000) }, true, NOW)).toBe('done')
    expect(agentStatus({ finished: true }, false, NOW)).toBe('done')
  })

  it('an unfinished agent writing recently in a live session is running', () => {
    expect(agentStatus({ finished: false, lastEventAt: ago(10_000) }, true, NOW)).toBe('running')
    expect(agentStatus({ lastEventAt: ago(10_000) }, true, NOW)).toBe('running')
  })

  it('an unfinished agent that went quiet, or whose session ended, was stopped early', () => {
    expect(agentStatus({ finished: false, lastEventAt: ago(5 * 60_000) }, true, NOW)).toBe('stopped')
    expect(agentStatus({ finished: false, lastEventAt: ago(1000) }, false, NOW)).toBe('stopped')
  })

  it('no metadata and no recent output counts as done', () => {
    expect(agentStatus({ lastEventAt: ago(60 * 60_000) }, true, NOW)).toBe('done')
  })
})
