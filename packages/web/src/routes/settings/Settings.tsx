import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { ALERT_SOUNDS, type AlertSoundName, type Prefs } from '@hangar/shared'
import { api } from '../../api'
import { PageHeader } from '../../components/PageHeader'

type NumberKey = 'alertDelaySeconds' | 'alertReminders' | 'alertReminderGapMinutes' | 'alertCooldownSeconds'

/** Hangar's own global settings. They live in ~/.hangar/config.json and apply to every repo. */
export function SettingsPage() {
  const qc = useQueryClient()
  const { data: prefs, isError, error } = useQuery({ queryKey: ['prefs'], queryFn: api.prefs })
  const save = useMutation({
    mutationFn: (patch: Partial<Prefs>) => api.setPrefs(patch),
    onSuccess: (p) => qc.setQueryData(['prefs'], p),
  })

  return (
    <div className="flex max-w-3xl flex-col gap-6">
      <PageHeader title="Settings" subtitle="Global settings for Hangar. Saved as you change them." />
      {isError && <p className="m-0 text-sm text-error">Couldn't load settings: {error.message}</p>}
      {prefs && (
        <section aria-labelledby="alerts-h" className="flex flex-col gap-1 rounded-[10px] border border-border bg-surface p-5">
          <h2 id="alerts-h" className="m-0 text-base font-semibold">
            Alerts
          </h2>
          <p className="m-0 mb-3 text-[13.5px] text-muted">
            How Hangar tells you a session needs you. A session shows under "Needs you" right away; alerts only go out if it is still waiting after the delay, so you are not nagged while you are answering.
          </p>
          <label className="flex cursor-pointer items-center gap-2.5 py-2 text-[13.5px]">
            <input type="checkbox" role="switch" checked={prefs.desktopAlerts} onChange={(e) => save.mutate({ desktopAlerts: e.target.checked })} className="size-4 accent-accent" />
            Desktop alert (banner and sound) when a session needs me
          </label>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2">
            <label className="flex min-w-64 cursor-pointer items-center gap-2.5 text-[13.5px]">
              <input type="checkbox" role="switch" checked={prefs.alertSound} onChange={(e) => save.mutate({ alertSound: e.target.checked })} className="size-4 accent-accent" />
              Play a sound with alerts
            </label>
            <select
              aria-label="Alert sound"
              value={prefs.alertSoundName}
              disabled={!prefs.alertSound}
              onChange={(e) => save.mutate({ alertSoundName: e.target.value as AlertSoundName })}
              className="min-h-9 rounded-lg border border-border bg-bg px-2.5 text-[13px] text-text disabled:opacity-50"
            >
              {ALERT_SOUNDS.map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </select>
            <span className="text-[13px] text-muted">macOS sound; other systems use their default</span>
          </div>
          <NumberField id="alertDelaySeconds" label="Wait before the first alert" unit="seconds" min={0} max={3600} value={prefs.alertDelaySeconds} onSave={(v) => save.mutate({ alertDelaySeconds: v })} />
          <NumberField id="alertReminders" label="Then remind me up to" unit="times (0 = never)" min={0} max={20} value={prefs.alertReminders} onSave={(v) => save.mutate({ alertReminders: v })} />
          <NumberField
            id="alertReminderGapMinutes"
            label="Minutes between reminders"
            unit="minutes"
            min={1}
            max={1440}
            value={prefs.alertReminderGapMinutes}
            disabled={prefs.alertReminders === 0}
            onSave={(v) => save.mutate({ alertReminderGapMinutes: v })}
          />
          <NumberField id="alertCooldownSeconds" label="Never alert the same session more than once every" unit="seconds" min={0} max={3600} value={prefs.alertCooldownSeconds} onSave={(v) => save.mutate({ alertCooldownSeconds: v })} />
          {save.isError && (
            <p role="alert" className="m-0 mt-2 text-xs text-error">
              {save.error.message}
            </p>
          )}
        </section>
      )}
      <p className="m-0 text-xs text-dim">Stored in the Hangar folder in your home directory (~/.hangar/config.json). You can edit that file by hand too; restart Hangar to pick up hand edits.</p>
    </div>
  )
}

/** A whole-number setting that saves when you leave the field or press Enter. */
function NumberField({ id, label, unit, min, max, value, disabled, onSave }: { id: NumberKey; label: string; unit: string; min: number; max: number; value: number; disabled?: boolean; onSave: (v: number) => void }) {
  const [text, setText] = useState(String(value))
  useEffect(() => setText(String(value)), [value])
  const n = Number(text)
  const valid = text.trim() !== '' && Number.isInteger(n) && n >= min && n <= max

  const commit = () => {
    if (valid && n !== value) onSave(n)
    else if (!valid) setText(String(value))
  }

  return (
    <div className={`flex flex-wrap items-center gap-x-3 gap-y-1 py-2 ${disabled ? 'opacity-50' : ''}`}>
      <label htmlFor={id} className="min-w-64 text-[13.5px]">
        {label}
      </label>
      <input
        id={id}
        type="number"
        inputMode="numeric"
        min={min}
        max={max}
        value={text}
        disabled={disabled}
        aria-invalid={!valid}
        onChange={(e) => setText(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
        className={`min-h-9 w-24 rounded-lg border bg-bg px-2.5 text-right font-mono text-[13px] text-text ${valid ? 'border-border' : 'border-error'}`}
      />
      <span className="text-[13px] text-muted">{unit}</span>
    </div>
  )
}
