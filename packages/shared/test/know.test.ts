import { describe, expect, it } from 'vitest'
import { checkMemory, extractDirectives, indexLinks, mentionedPaths, readNoteMeta, reviewPermissions, type RuleEntry } from '../src/index'

const note = (extra = '') => `---\nname: code-location\ndescription: where code lives\nmetadata:\n  node_type: memory\n  type: user\n  modified: 2026-11-18T11:36:49.284Z\n---\n\n${extra}`

describe('memory notes', () => {
  it('reads name, description, and the type and date nested under metadata', () => {
    expect(readNoteMeta(note('body'))).toEqual({ name: 'code-location', description: 'where code lives', type: 'user', modifiedAt: '2026-11-18T11:36:49.284Z' })
    expect(readNoteMeta('no front matter')).toEqual({})
  })

  it('finds index links and ignores URLs and anchors', () => {
    expect(indexLinks('- [A](a.md) — x\n- [B](./b.md)\n- [Web](https://x.dev/y.md)\n- [Top](#top)')).toEqual(['a.md', 'b.md'])
  })

  it('finds home and user paths only', () => {
    expect(mentionedPaths('Code is in `~/Documents/repo`, also /Users/me/code/x, see https://a.dev/b/c and /api/hook and 3/4')).toEqual(['~/Documents/repo', '/Users/me/code/x'])
  })
})

describe('checkMemory', () => {
  const base = { cwdExists: true, pathExists: () => true }

  it('is quiet for a healthy folder', () => {
    expect(checkMemory({ ...base, indexText: '- [A](a.md) — hook', notes: [{ file: 'a.md', text: note('fine') }] })).toEqual([])
  })

  it('flags an index entry with no file, and a note the index does not list', () => {
    const f = checkMemory({ ...base, indexText: '- [Gone](gone.md) — x', notes: [{ file: 'lonely.md', text: note() }] })
    expect(f.map((x) => [x.rule, x.file])).toEqual([['dangling-index', 'MEMORY.md'], ['orphan-note', 'lonely.md']])
  })

  it('flags missing front matter and stale paths, warnings first (by file)', () => {
    const exists = (p: string) => p !== '~/Documents/repo'
    const f = checkMemory({ ...base, pathExists: exists, indexText: '- [A](a.md)\n- [B](b.md)', notes: [{ file: 'a.md', text: note('Projects live in ~/Documents/repo') }, { file: 'b.md', text: 'just text' }] })
    expect(f.map((x) => `${x.severity}:${x.rule}:${x.file}`)).toEqual(['warning:stale-path:a.md', 'warning:no-frontmatter:b.md'])
    expect(f.find((x) => x.rule === 'stale-path')?.message).toContain('~/Documents/repo')
  })

  it('notes when the project folder is gone, and when the index is long', () => {
    const long = Array.from({ length: 200 }, (_, i) => `- [N${i}](n${i}.md)`).join('\n')
    const f = checkMemory({ ...base, cwdExists: false, indexText: long, notes: [] })
    expect(f.map((x) => x.rule)).toContain('project-gone')
    expect(f.map((x) => x.rule)).toContain('long-index')
  })

  it('does not call notes orphans when there is no index at all', () => {
    expect(checkMemory({ ...base, indexText: undefined, notes: [{ file: 'a.md', text: note() }] })).toEqual([])
  })
})

const perms = (allow: string[], deny: string[] = [], sources: Record<string, string[]> = {}): Record<'allow' | 'deny' | 'ask', RuleEntry[]> => ({
  allow: allow.map((rule) => ({ rule, sources: sources[rule] ?? ['user'] })),
  deny: deny.map((rule) => ({ rule, sources: sources[rule] ?? ['user'] })),
  ask: [],
})

describe('reviewPermissions', () => {
  it('flags a rule that is both allowed and denied', () => {
    expect(reviewPermissions(perms(['Bash(rm:*)'], ['Bash(rm:*)'])).map((f) => f.rule)).toEqual(['allow-deny'])
  })

  it('flags allowing every shell command', () => {
    expect(reviewPermissions(perms(['Bash']))[0]).toMatchObject({ rule: 'broad', severity: 'warning' })
    expect(reviewPermissions(perms(['Bash(*)']))[0]?.rule).toBe('broad')
  })

  it('flags a rule already covered by a wider one, and only then', () => {
    const f = reviewPermissions(perms(['Bash(npm:*)', 'Bash(npm test:*)', 'Bash(git status)', 'Edit(src/**)']))
    expect(f.map((x) => [x.rule, x.ruleText])).toEqual([['redundant', 'Bash(npm test:*)']])
    expect(f[0]?.message).toContain('Bash(npm:*)')
  })

  it('notes a rule set in several files', () => {
    const f = reviewPermissions(perms(['Bash(npm test:*)'], [], { 'Bash(npm test:*)': ['project', 'user'] }))
    expect(f).toMatchObject([{ rule: 'several-scopes', message: expect.stringContaining('project and user') }])
  })

  it('is quiet for sensible rules', () => {
    expect(reviewPermissions(perms(['Bash(npm test:*)', 'Edit(src/**)'], ['Read(.env*)']))).toEqual([])
  })
})

describe('extractDirectives', () => {
  it('lists always/never lines outside code fences', () => {
    const d = extractDirectives([{ kind: 'project', label: 'CLAUDE.md', baseDir: '/r', text: '# Rules\n- Always use tabs\n- Never commit .env files\nplain line\n```\nalways inside code\n```\n' }])
    expect(d.map((x) => [x.line, x.polarity, x.text])).toEqual([[2, 'do', 'Always use tabs'], [3, 'dont', 'Never commit .env files']])
  })
})
