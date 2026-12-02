import { z } from 'zod'

export * from './agents'
export * from './approvals'
export * from './dashboard'
export * from './hooks'
export * from './insights'
export * from './library'
export * from './know'
export * from './lint'
export * from './liveStatus'
export * from './mcp'
export * from './memory'
export * from './redact'
export * from './secrets'
export * from './session'
export * from './sessionApi'
export * from './settings'
export * from './util'

/**
 * Hangar's own config (~/.hangar/config.json). Unknown fields are preserved
 * (passthrough) so newer/older versions don't destroy each other's data.
 */
export const RepoSchema = z
  .object({
    id: z.string(),
    path: z.string(),
    name: z.string(),
    addedAt: z.string(),
  })
  .passthrough()
export type Repo = z.infer<typeof RepoSchema>

/** macOS system sounds a desktop alert can play. Other systems use their own default sound. */
export const ALERT_SOUNDS = ['Basso', 'Blow', 'Bottle', 'Frog', 'Funk', 'Glass', 'Hero', 'Morse', 'Ping', 'Pop', 'Purr', 'Sosumi', 'Submarine', 'Tink'] as const
export type AlertSoundName = (typeof ALERT_SOUNDS)[number]

export const HangarConfigSchema = z
  .object({
    version: z.literal(1).default(1),
    repos: z.array(RepoSchema).default([]),
    prefs: z
      .object({
        desktopAlerts: z.boolean().default(false),
        dailyBudgetUSD: z.number().positive().nullable().default(null),
        /** Alerts go out only after a session has been waiting this long (seconds). */
        alertDelaySeconds: z.number().int().min(0).max(3600).default(30),
        /** Extra alerts after the first while it is still waiting. 0 = none. */
        alertReminders: z.number().int().min(0).max(20).default(1),
        /** Minutes between those reminders. */
        alertReminderGapMinutes: z.number().int().min(1).max(1440).default(10),
        /** Play a sound with alerts. */
        alertSound: z.boolean().default(true),
        alertSoundName: z.enum(ALERT_SOUNDS).default('Glass'),
        /** Never send two first alerts for the same session closer together than this (seconds). */
        alertCooldownSeconds: z.number().int().min(0).max(3600).default(30),
      })
      .passthrough()
      .default({ desktopAlerts: false, dailyBudgetUSD: null, alertDelaySeconds: 30, alertReminders: 1, alertReminderGapMinutes: 10, alertSound: true, alertSoundName: 'Glass', alertCooldownSeconds: 30 }),
  })
  .passthrough()
export type HangarConfig = z.infer<typeof HangarConfigSchema>

/** User preferences stored in ~/.hangar/config.json. */
export type Prefs = HangarConfig['prefs']
export const PrefsPatchSchema = z
  .object({
    desktopAlerts: z.boolean().optional(),
    dailyBudgetUSD: z.number().positive().max(1_000_000).nullable().optional(),
    alertDelaySeconds: z.number().int().min(0).max(3600).optional(),
    alertReminders: z.number().int().min(0).max(20).optional(),
    alertReminderGapMinutes: z.number().int().min(1).max(1440).optional(),
    alertSound: z.boolean().optional(),
    alertSoundName: z.enum(ALERT_SOUNDS).optional(),
    alertCooldownSeconds: z.number().int().min(0).max(3600).optional(),
  })
  .strict()

/** A repo as returned by the API: `exists` is false if the folder has gone missing. */
export type RepoView = Repo & { exists: boolean }

export const AddRepoBodySchema = z.object({ path: z.string().trim().min(1) })
export type AddRepoBody = z.infer<typeof AddRepoBodySchema>

export interface DirEntry {
  name: string
  /** Has a `.git` entry or a `.claude` folder, so it is likely a repo worth adding. */
  isRepo: boolean
}

/** One level of the folder browser: the folders directly inside `path`. */
export interface DirListing {
  path: string
  /** Absent at the filesystem root. */
  parent?: string
  entries: DirEntry[]
}

export interface HealthResponse {
  ok: true
  version: string
  claudeHomeFound: boolean
}

export interface ApiError {
  error: string
}
