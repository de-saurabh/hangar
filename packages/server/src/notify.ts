import { execFile } from 'node:child_process'
import { lastSegment } from '@hangar/shared'
import type { LiveTransition } from './live.js'

/** A macOS sound name, or false for a silent alert. */
export type AlertSound = string | false

export type Sender = (title: string, message: string, sound?: AlertSound) => void

const MAC_SCRIPT_SOUND = 'on run argv\ndisplay notification (item 2 of argv) with title (item 1 of argv) sound name (item 3 of argv)\nend run'
const MAC_SCRIPT_QUIET = 'on run argv\ndisplay notification (item 2 of argv) with title (item 1 of argv)\nend run'

/** macOS: osascript needs no vendored binary (toasted-notifier's terminal-notifier ships without its exec bit). Args are passed as argv, never spliced into the script. */
function macSender(title: string, message: string, sound: AlertSound): void {
  const args = sound === false ? ['-e', MAC_SCRIPT_QUIET, title, message] : ['-e', MAC_SCRIPT_SOUND, title, message, sound]
  execFile('osascript', args, () => undefined)
}

/** Sends an OS notification: osascript on macOS, toasted-notifier elsewhere. Never throws; a missing/blocked notifier is silent. */
export const desktopSender: Sender = (title, message, sound = 'Glass') => {
  if (process.platform === 'darwin') return macSender(title, message, sound)
  void import('toasted-notifier')
    .then((m) => m.default.notify({ title, message, sound: sound !== false }))
    .catch(() => undefined)
}

/**
 * Turns "session started waiting" transitions into at most one alert per
 * session per `cooldownMs`. The caller decides whether alerts are enabled.
 */
export function createAlerter(send: Sender, cooldownMs: number | (() => number) = 30_000, now: () => number = Date.now) {
  const last = new Map<string, number>()
  return (t: LiveTransition, o: { sound?: AlertSound } = {}): boolean => {
    if (t.to !== 'waiting') return false
    const prev = last.get(t.sessionId)
    const at = now()
    // Reminders are wanted on a schedule; the cooldown only guards against bursts of first alerts.
    if (!t.reminder && prev !== undefined && at - prev < (typeof cooldownMs === 'function' ? cooldownMs() : cooldownMs)) return false
    last.set(t.sessionId, at)
    send(`${t.cwd ? lastSegment(t.cwd) : 'A Claude session'} ${t.reminder ? 'still needs you' : 'needs you'}`, t.detail ?? 'Waiting for your input', o.sound)
    return true
  }
}
