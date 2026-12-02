import { readFrontMatter } from './library'
import type { Directive, LintFinding } from './lint'
import { estimateTokens } from './memory'
import type { PermissionKind, RuleEntry } from './settings'

/**
 * "Know your Claude": what Claude remembers (auto-memory), the rules you have
 * set, and the checks that review them. Pure and conservative: every check is
 * a heuristic worded as "may", and a quiet result beats a noisy one.
 */

// ---- auto-memory ---------------------------------------------------------

export interface MemoryNote {
  /** File name inside the memory folder, e.g. `code-location.md`. */
  file: string
  name?: string
  description?: string
  /** `user`, `feedback`, `project` or `reference` as recorded in the note's metadata. */
  type?: string
  modifiedAt?: string
  bytes: number
  tokens: number
  /** Listed in the project's MEMORY.md index. */
  indexed: boolean
  /** Redacted and truncated. */
  text: string
}

export type MemoryRule = 'dangling-index' | 'orphan-note' | 'no-frontmatter' | 'stale-path' | 'long-index' | 'project-gone' | 'duplicate' | 'conflict'

export interface MemoryFinding {
  rule: MemoryRule
  severity: 'warning' | 'info'
  /** Memory file the finding is about (`MEMORY.md` or a note's file name). */
  file: string
  message: string
  suggestion?: string
}

/** One project's auto-memory: `<claudeHome>/projects/<dir>/memory/`. */
export interface MemoryProject {
  /** Encoded project directory name (lossy: used as an id, never decoded). */
  dir: string
  /** Folder name of the project's working directory when known, else the directory name. */
  label: string
  cwd?: string
  repoId?: string
  /** False when the project's folder no longer exists. Undefined when the folder is unknown. */
  cwdExists?: boolean
  index?: { text: string; lines: number }
  notes: MemoryNote[]
  findings: MemoryFinding[]
}

export interface KnowMemoryResponse {
  projects: MemoryProject[]
}

/** Past this many lines the MEMORY.md index is worth a look; every line is read at the start of each session. */
export const LONG_INDEX_LINES = 150

/** Files an index (`- [Title](file.md) - hook`) links to. */
export function indexLinks(index: string): string[] {
  const out: string[] = []
  for (const m of index.matchAll(/\[[^\]]*\]\(([^)\s]+)\)/g)) {
    const target = m[1]!
    if (!/^[a-z]+:\/\//i.test(target) && !target.startsWith('#')) out.push(target.replace(/^\.\//, ''))
  }
  return out
}

/** Note facts from its front matter; `type` lives under `metadata:`. */
export function readNoteMeta(text: string): { name?: string; description?: string; type?: string; modifiedAt?: string } {
  const fm = readFrontMatter(text)
  const block = /^﻿?---\r?\n([\s\S]*?)\r?\n---/.exec(text)?.[1] ?? ''
  const nested = (key: string) => new RegExp(`^[ \\t]+${key}:[ \\t]*(.+?)[ \\t]*$`, 'm').exec(block)?.[1]
  const type = nested('type') ?? fm.type
  const modifiedAt = nested('modified')
  return { ...(fm.name ? { name: fm.name } : {}), ...(fm.description ? { description: fm.description } : {}), ...(type ? { type } : {}), ...(modifiedAt ? { modifiedAt } : {}) }
}

/** `~/...` and `/Users/...`, `/home/...` paths a note mentions. Other slashes (URLs, routes, ratios) are ignored. */
export function mentionedPaths(text: string): string[] {
  const out = new Set<string>()
  for (const m of text.matchAll(/(?:^|[\s`'"(])((?:~|\/Users\/[\w.-]+|\/home\/[\w.-]+)\/[\w.@/-]*[\w@-])/g)) out.add(m[1]!)
  return [...out]
}

export interface MemoryCheckInput {
  indexText: string | undefined
  /** Notes in the folder (everything but MEMORY.md). */
  notes: { file: string; text: string }[]
  /** Does this absolute (or `~/`) path exist? Supplied by the server. */
  pathExists: (p: string) => boolean
  /** False if the project folder is gone; undefined when unknown. */
  cwdExists: boolean | undefined
}

/** Checks for one project's memory folder. Findings are sorted warnings first. */
export function checkMemory(input: MemoryCheckInput): MemoryFinding[] {
  const out: MemoryFinding[] = []
  const files = new Set(input.notes.map((n) => n.file))
  const linked = new Set(input.indexText ? indexLinks(input.indexText) : [])

  if (input.cwdExists === false) {
    out.push({ rule: 'project-gone', severity: 'info', file: 'MEMORY.md', message: "The folder this memory belongs to doesn't exist anymore.", suggestion: 'If the project is gone for good, this memory is just clutter.' })
  }
  for (const target of linked) {
    if (!files.has(target)) out.push({ rule: 'dangling-index', severity: 'warning', file: 'MEMORY.md', message: `Lists \`${target}\`, but that file doesn't exist.`, suggestion: 'Remove the line from MEMORY.md or restore the note.' })
  }
  if (input.indexText !== undefined) {
    const lines = input.indexText.split(/\r?\n/).length
    if (lines > LONG_INDEX_LINES) out.push({ rule: 'long-index', severity: 'info', file: 'MEMORY.md', message: `${lines} lines. Every line is read at the start of each session.`, suggestion: 'Merge or drop notes you no longer need.' })
  }
  for (const n of input.notes) {
    if (input.indexText !== undefined && !linked.has(n.file)) out.push({ rule: 'orphan-note', severity: 'info', file: n.file, message: "Not listed in MEMORY.md, so Claude may never find it.", suggestion: 'Add a line for it to MEMORY.md, or delete the note.' })
    const meta = readNoteMeta(n.text)
    if (!meta.name || !meta.description) out.push({ rule: 'no-frontmatter', severity: 'warning', file: n.file, message: `Missing ${!meta.name && !meta.description ? 'name and description' : !meta.name ? 'a name' : 'a description'} in its front matter.`, suggestion: 'Without a description Claude cannot tell when this note is relevant.' })
    for (const p of mentionedPaths(n.text)) {
      if (!input.pathExists(p)) out.push({ rule: 'stale-path', severity: 'warning', file: n.file, message: `Mentions \`${p}\`, which doesn't exist.`, suggestion: 'The note may be out of date; update or remove it.' })
    }
  }
  return out.sort((a, b) => (a.severity === b.severity ? a.file.localeCompare(b.file) : a.severity === 'warning' ? -1 : 1))
}

/** Estimated tokens of a note's text, for display. */
export const noteTokens = (text: string): number => estimateTokens(text)

// ---- rules ---------------------------------------------------------------

export type RuleFindingKind = 'allow-deny' | 'redundant' | 'broad' | 'several-scopes'

export interface RuleFinding {
  rule: RuleFindingKind
  severity: 'warning' | 'info'
  /** The permission rule the finding is about. */
  ruleText: string
  kind: PermissionKind
  message: string
  suggestion?: string
}

export interface KnowRulesResponse {
  permissions: Record<PermissionKind, RuleEntry[]>
  /** "Always / never" lines found in CLAUDE.md files. */
  directives: Directive[]
  /** Checks on the permission rules. */
  findings: RuleFinding[]
  /** Conflicts and duplicates among the instruction lines (from the CLAUDE.md checker). */
  instructionFindings: LintFinding[]
}

/** `Bash(npm test:*)` -> { tool: 'Bash', spec: 'npm test:*' }; `Bash` -> { tool: 'Bash' }. */
function parseRule(rule: string): { tool: string; spec?: string } {
  const m = /^([^(]+)\((.*)\)$/s.exec(rule.trim())
  return m ? { tool: m[1]!.trim(), spec: m[2]!.trim() } : { tool: rule.trim() }
}

/** Does the broader rule `wide` already allow everything `narrow` allows? Conservative: only prefix wildcards and bare tools. */
function covers(wide: string, narrow: string): boolean {
  if (wide === narrow) return false
  const w = parseRule(wide)
  const n = parseRule(narrow)
  if (w.tool !== n.tool) return false
  if (w.spec === undefined || w.spec === '*') return n.spec !== undefined || w.spec === '*'
  if (n.spec === undefined || !w.spec.endsWith(':*')) return false
  return n.spec.startsWith(w.spec.slice(0, -2))
}

const BROAD = new Set(['Bash', 'Bash(*)', 'Bash(:*)', '*'])

export function reviewPermissions(perms: Record<PermissionKind, RuleEntry[]>): RuleFinding[] {
  const out: RuleFinding[] = []
  const denied = new Set(perms.deny.map((r) => r.rule))
  const allowed = perms.allow.map((r) => r.rule)
  for (const e of perms.allow) {
    if (denied.has(e.rule)) out.push({ rule: 'allow-deny', severity: 'warning', ruleText: e.rule, kind: 'allow', message: 'Listed under both allow and deny. Deny wins, so the allow does nothing.', suggestion: 'Remove whichever you do not mean.' })
    if (BROAD.has(e.rule)) out.push({ rule: 'broad', severity: 'warning', ruleText: e.rule, kind: 'allow', message: 'Lets Claude run any shell command without asking.', suggestion: 'Narrow it to the commands you actually use, like `Bash(npm test:*)`.' })
    const wider = allowed.find((a) => covers(a, e.rule))
    if (wider) out.push({ rule: 'redundant', severity: 'info', ruleText: e.rule, kind: 'allow', message: `Already allowed by \`${wider}\`.`, suggestion: 'You can drop the narrower rule.' })
  }
  for (const kind of ['allow', 'deny', 'ask'] as const) {
    for (const e of perms[kind]) {
      if (e.sources.length > 1) out.push({ rule: 'several-scopes', severity: 'info', ruleText: e.rule, kind, message: `Set in ${e.sources.join(' and ')}. One place is enough.`, suggestion: 'Keep it in the broadest file that should have it.' })
    }
  }
  return out.sort((a, b) => (a.severity === b.severity ? a.ruleText.localeCompare(b.ruleText) : a.severity === 'warning' ? -1 : 1))
}
