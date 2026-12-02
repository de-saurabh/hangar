import { existsSync } from 'node:fs'
import { readdir, readFile, stat } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join } from 'node:path'
import {
  checkMemory,
  estimateTokens,
  indexLinks,
  isInside,
  lastSegment,
  lintMemory,
  readNoteMeta,
  redactText,
  truncate,
  type LintFile,
  type MemoryFinding,
  type MemoryNote,
  type MemoryProject,
  type Repo,
} from '@hangar/shared'

/** A memory file bigger than this is skipped rather than read whole. */
const MAX_BYTES = 200_000
/** Longest note text sent to the UI. */
const MAX_TEXT = 20_000

const expandHome = (p: string) => (p === '~' || p.startsWith('~/') ? join(homedir(), p.slice(1)) : p)

/**
 * Claude Code's auto-memory: `<claudeHome>/projects/<project>/memory/` holds a
 * `MEMORY.md` index and one `.md` note per memory. Not a documented interface,
 * so anything unexpected is skipped and a project with no memory is left out.
 * `cwds` maps encoded project directory names to working directories (the
 * names are lossy, so they are never decoded).
 */
export async function read(claudeHome: string, cwds: Map<string, string>, repos: Repo[]): Promise<MemoryProject[]> {
  const root = join(claudeHome, 'projects')
  let dirs
  try {
    dirs = await readdir(root, { withFileTypes: true })
  } catch {
    return []
  }
  const out: MemoryProject[] = []
  for (const d of dirs) {
    if (!d.isDirectory()) continue
    const memDir = join(root, d.name, 'memory')
    let names: string[]
    try {
      names = (await readdir(memDir)).filter((n) => n.endsWith('.md')).sort()
    } catch {
      continue // no memory folder for this project
    }
    if (names.length === 0) continue

    let indexText: string | undefined
    const raw: { file: string; text: string; bytes: number; mtime: string }[] = []
    for (const name of names) {
      try {
        const path = join(memDir, name)
        const info = await stat(path)
        if (info.size > MAX_BYTES) continue
        const text = await readFile(path, 'utf8')
        if (name === 'MEMORY.md') indexText = text
        else raw.push({ file: name, text, bytes: info.size, mtime: info.mtime.toISOString() })
      } catch {
        // unreadable: skip this file, the rest still show
      }
    }

    const cwd = cwds.get(d.name)
    const cwdExists = cwd ? ((await stat(cwd).catch(() => undefined))?.isDirectory() ?? false) : undefined
    const linked = new Set(indexText ? indexLinks(indexText) : [])
    const notes: MemoryNote[] = raw.map((n) => {
      const meta = readNoteMeta(n.text)
      return {
        file: n.file,
        ...(meta.name ? { name: meta.name } : {}),
        ...(meta.description ? { description: meta.description } : {}),
        ...(meta.type ? { type: meta.type } : {}),
        modifiedAt: meta.modifiedAt ?? n.mtime,
        bytes: n.bytes,
        tokens: estimateTokens(n.text),
        indexed: linked.has(n.file),
        text: truncate(redactText(n.text), MAX_TEXT),
      }
    })

    // Duplicate or contradicting instructions across notes: reuse the CLAUDE.md checker.
    const lintFiles: LintFile[] = raw.map((n) => ({ kind: 'project', label: n.file, baseDir: cwd ?? homedir(), text: n.text }))
    const fromLint: MemoryFinding[] = lintMemory({ files: lintFiles, exists: () => true })
      .filter((f) => f.rule === 'duplicate' || f.rule === 'conflict')
      .map((f) => ({ rule: f.rule as 'duplicate' | 'conflict', severity: f.severity, file: f.file, message: f.message, ...(f.suggestion ? { suggestion: f.suggestion } : {}) }))

    const repo = cwd ? repos.filter((r) => isInside(cwd, r.path)).sort((a, b) => b.path.length - a.path.length)[0] : undefined
    out.push({
      dir: d.name,
      label: cwd ? lastSegment(cwd) : d.name,
      ...(cwd ? { cwd } : {}),
      ...(repo ? { repoId: repo.id } : {}),
      ...(cwdExists !== undefined ? { cwdExists } : {}),
      ...(indexText !== undefined ? { index: { text: truncate(redactText(indexText), MAX_TEXT), lines: indexText.split(/\r?\n/).length } } : {}),
      notes,
      findings: [...checkMemory({ indexText, notes: raw.map((n) => ({ file: n.file, text: n.text })), pathExists: (p) => existsSync(expandHome(p)), cwdExists }), ...fromLint],
    })
  }
  return out.sort((a, b) => a.label.localeCompare(b.label))
}
