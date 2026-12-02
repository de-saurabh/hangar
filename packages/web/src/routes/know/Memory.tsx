import { useQuery } from '@tanstack/react-query'
import type { MemoryNote, MemoryProject, RepoView } from '@hangar/shared'
import { api } from '../../api'
import { RepoAvatar } from '../../components/RepoAvatar'
import { EmptyLine, Section } from '../../components/Section'
import { Tag } from '../../components/Tag'
import { formatTokens } from '../../format'
import { timeAgo } from '../../time'
import { InstructionsSection } from '../config/Instructions'
import { Findings } from './Findings'

const TYPE_HINT: Record<string, string> = {
  user: 'about you',
  feedback: 'how you like to work',
  project: 'about the project',
  reference: 'where to find things',
}

/** Two kinds of memory: what Claude wrote down itself, and the CLAUDE.md files you wrote for it. */
export function KnowMemory({ repo }: { repo: RepoView | undefined }) {
  const { data, isPending, error } = useQuery({ queryKey: ['know-memory'], queryFn: api.knowMemory })
  const notes = data?.projects.reduce((n, p) => n + p.notes.length, 0) ?? 0
  const problems = data?.projects.reduce((n, p) => n + p.findings.filter((f) => f.severity === 'warning').length, 0) ?? 0

  return (
    <div className="flex flex-col gap-6">
      <Section title="What Claude wrote down" count={notes}>
        <p className="m-0 mb-3 text-[13px] text-muted">
          Claude Code keeps its own notes per project (a <code className="font-mono">MEMORY.md</code> index plus one note each) and reads them at the start of a session. Check they are still true.
          {data && notes > 0 && (problems > 0 ? ` ${problems} thing${problems === 1 ? '' : 's'} worth checking.` : ' Nothing looks wrong.')}
        </p>
        {isPending && <EmptyLine>Loading…</EmptyLine>}
        {error && <p role="alert" className="m-0 text-sm text-error">Couldn't read memory: {error.message}</p>}
        {data && data.projects.length === 0 && <EmptyLine>No memory notes found in ~/.claude/projects yet.</EmptyLine>}
        <div className="flex flex-col gap-4">
          {data?.projects.map((p) => (
            <ProjectMemory key={p.dir} p={p} />
          ))}
        </div>
      </Section>
      {repo && <InstructionsSection repoId={repo.id} />}
    </div>
  )
}

function ProjectMemory({ p }: { p: MemoryProject }) {
  return (
    <article className="flex flex-col gap-3 rounded-[10px] border border-border bg-surface p-4">
      <header className="flex flex-wrap items-center gap-2">
        <RepoAvatar name={p.label} size="sm" />
        <h3 className="m-0 text-[15px] font-semibold">{p.label}</h3>
        {p.cwdExists === false && <Tag tone="warn">folder not found</Tag>}
        <span className="text-xs text-dim">
          {p.notes.length} note{p.notes.length === 1 ? '' : 's'}
        </span>
        {p.cwd && <span className="basis-full break-all font-mono text-xs text-dim">{p.cwd}</span>}
      </header>
      <Findings
        items={p.findings.map((f, i) => ({ key: `${f.rule}-${f.file}-${i}`, severity: f.severity, where: f.file, message: f.message, suggestion: f.suggestion }))}
        empty="Nothing to check here."
      />
      <div className="flex flex-col">
        {p.notes.map((n) => (
          <Note key={n.file} n={n} />
        ))}
        {p.index && (
          <details className="border-t border-border py-2">
            <summary className="cursor-pointer text-[13.5px] text-muted">MEMORY.md, the index Claude reads first ({p.index.lines} lines)</summary>
            <pre className="m-0 mt-2 max-h-64 overflow-auto whitespace-pre-wrap break-words rounded-md border border-border bg-bg p-3 font-mono text-xs">{p.index.text}</pre>
          </details>
        )}
      </div>
    </article>
  )
}

function Note({ n }: { n: MemoryNote }) {
  return (
    <details className="border-t border-border py-2 first:border-t-0">
      <summary className="flex cursor-pointer flex-wrap items-center gap-x-2.5 gap-y-1">
        <span className="font-mono text-[13.5px] font-semibold">{n.name ?? n.file}</span>
        {n.type && <Tag>{TYPE_HINT[n.type] ? `${n.type}: ${TYPE_HINT[n.type]}` : n.type}</Tag>}
        {!n.indexed && <Tag tone="warn">not in index</Tag>}
        <span className="ml-auto text-xs text-dim">
          ~{formatTokens(n.tokens)} tokens{n.modifiedAt ? ` · ${timeAgo(n.modifiedAt)}` : ''}
        </span>
        {n.description && <span className="basis-full text-[13px] text-soft">{n.description}</span>}
      </summary>
      <pre className="m-0 mt-2 max-h-72 overflow-auto whitespace-pre-wrap break-words rounded-md border border-border bg-bg p-3 font-mono text-xs">{n.text}</pre>
    </details>
  )
}
