import type { Prefs } from '@hangar/shared'
import type { AppOptions } from '../app.js'
import { loadConfig } from '../config.js'
import type { LiveStore } from '../live.js'
import { createAlerter, desktopSender } from '../notify.js'

/** Push the saved alert timing into the live store. Tests pin the delay through `attentionDelayMs`. */
export function applyAlertTiming(live: LiveStore, opts: AppOptions, p: Prefs): void {
  live.timing = { delayMs: opts.attentionDelayMs ?? p.alertDelaySeconds * 1000, reminders: p.alertReminders, gapMs: p.alertReminderGapMinutes * 60_000 }
}

/** Desktop alerts: opt-in, works with the browser tab closed. */
export function sendDesktopAlerts(live: LiveStore, opts: AppOptions): void {
  let cooldownMs = 30_000
  const alert = createAlerter(opts.sendDesktop ?? desktopSender, () => cooldownMs)
  live.on('attention', (t) => {
    void loadConfig().then((c) => {
      cooldownMs = c.prefs.alertCooldownSeconds * 1000
      if (c.prefs.desktopAlerts) alert(t, { sound: c.prefs.alertSound ? c.prefs.alertSoundName : false })
    })
  })
}
