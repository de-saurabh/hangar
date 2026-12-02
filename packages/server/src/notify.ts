import { execFile } from 'node:child_process'
import { lastSegment } from '@hangar/shared'
import type { LiveTransition } from './live.js'

export type Sender = (title: string, message: string) => void

const MAC_SCRIPT = 'on run argv\ndisplay notification (item 2 of argv) with title (item 1 of argv) sound name "Glass"\nend run'

/** macOS: osascript needs no vendored binary (toasted-notifier's terminal-notifier ships without its exec bit). Args are passed as argv, never spliced into the script. */
function macSender(title: string, message: string): void {
  execFile('osascript', ['-e', MAC_SCRIPT, title, message], () => undefined)
}

/** Sends an OS notification: osascript on macOS, toasted-notifier elsewhere. Never throws; a missing/blocked notifier is silent. */
export const desktopSender: Sender = (title, message) => {
  if (process.platform === 'darwin') return macSender(title, message)
  void import('toasted-notifier')
    .then((m) => m.default.notify({ title, message, sound: true }))
    .catch(() => undefined)
}

/**
 * Turns "session started waiting" transitions into at most one alert per
 * session per `cooldownMs`. The caller decides whether alerts are enabled.
 */
export function createAlerter(send: Sender, cooldownMs = 30_000, now: () => number = Date.now) {
  const last = new Map<string, number>()
  return (t: LiveTransition): boolean => {
    if (t.to !== 'waiting') return false
    const prev = last.get(t.sessionId)
    const at = now()
    // Reminders are wanted on a schedule; the cooldown only guards against bursts of first alerts.
    if (!t.reminder && prev !== undefined && at - prev < cooldownMs) return false
    last.set(t.sessionId, at)
    send(`${t.cwd ? lastSegment(t.cwd) : 'A Claude session'} ${t.reminder ? 'still needs you' : 'needs you'}`, t.detail ?? 'Waiting for your input')
    return true
  }
}
